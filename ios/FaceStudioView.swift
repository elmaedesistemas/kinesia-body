//
//  FaceStudioView.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The physio's 3D face, full screen: the head does each movement of the symmetry tests with each side as far
//  as it went, and opens its muscles, nerves and bones. The results, the pieces and the earlier tests live in a
//  panel that slides over the face, as in the pain map.
//

import KinesiaMotion
import SwiftUI

struct FaceStudioView: View {
    let patientID: UUID
    let patientName: String
    @Environment(\.dismiss) private var dismiss

    @State private var groups: [FaceGroup]?
    @State private var modelFailed = false
    @State private var tests: [FaceTest] = []
    @State private var testsFailed = false
    @State private var testID: UUID?
    @State private var movement = "face.smile"
    @State private var play = FacePlay(movement: "face.smile", left: 1, right: 1)
    @State private var layer: FaceLayer = .skin
    @State private var look = FaceLook()
    @State private var pick: FacePick? {
        didSet { if pick?.id != oldValue?.id { isolated = false } }
    }
    /// The chosen piece seen alone: the deep ones (the pterygoids, the eye's and the tongue's muscles) are hidden otherwise.
    @State private var isolated = false
    @State private var detent: PanelDetent = .compact

    private var test: FaceTest? { tests.first { $0.id == testID } }
    private var result: FaceResult? { test?.result(movement) }
    private var sides: (left: Double, right: Double) { result?.sides ?? (1, 1) }
    private var measured: [String] { Self.movements.filter { id in tests.contains { $0.result(id) != nil } } }
    private var info: FacePieceInfo? { pick.flatMap { FaceAnatomy.info($0.id) } }

    /// Every facial movement, in the order of the session.
    private static let movements = FaceExercise.allCases.map(\.movement.id)

    var body: some View {
        GeometryReader { geo in
            let heights = panelHeights(geo)
            ZStack(alignment: .top) {
                stageBackground
                faceStage(insets: BodyInsets(top: geo.safeAreaInsets.top + 64, compact: heights.compact, medium: heights.medium))
                LinearGradient(colors: [Color.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: geo.safeAreaInsets.top + 110)
                    .allowsHitTesting(false)
                topBar
                    .padding(.top, geo.safeAreaInsets.top + 6)
                sideControls
                    .padding(.top, geo.safeAreaInsets.top + 64)
                    .padding(.trailing, 14)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                SlidingPanel(detent: $detent, heights: heights, bottomInset: geo.safeAreaInsets.bottom) {
                    panelHeader
                } content: {
                    panelContent
                }
                .frame(maxHeight: .infinity, alignment: .bottom)
            }
            .ignoresSafeArea()
        }
        .preferredColorScheme(.dark)
        .task { await load() }
    }

    // MARK: - Stage

    private var stageBackground: some View {
        RadialGradient(colors: [Color(red: 0.08, green: 0.25, blue: 0.23), Color(red: 0.04, green: 0.13, blue: 0.12),
                                Color(red: 0.024, green: 0.075, blue: 0.071)],
                       center: UnitPoint(x: 0.5, y: 0.4), startRadius: 10, endRadius: 600)
    }

    @ViewBuilder
    private func faceStage(insets: BodyInsets) -> some View {
        if let groups, !groups.isEmpty {
            FaceSceneView(groups: groups, layer: layer, selected: pick, isolated: isolated, working: Set(FaceAnatomy.working(movement, in: layer)),
                          measured: result?.symmetry != nil, play: play, look: look, insets: insets) { picked in
                withAnimation(.snappy) {
                    pick = picked
                    if picked != nil, detent == .compact { detent = .medium }
                }
            }
        } else {
            VStack(spacing: 10) {
                if groups == nil && !modelFailed { ProgressView().tint(.white) }
                Text(groups == nil && !modelFailed ? "Loading the face…" : "We couldn't open the 3D face.")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.55))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            Button { dismiss() } label: {
                Image(systemName: "chevron.left")
                    .font(.headline)
                    .frame(width: 40, height: 40)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .accessibilityLabel("Back")
            VStack(alignment: .leading, spacing: 1) {
                Text("Face")
                    .font(.system(.headline, design: .rounded, weight: .bold))
                Text(verbatim: patientName)
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.7))
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            Button { replay() } label: {
                Label("Again", systemImage: "arrow.clockwise")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 16)
                    .frame(height: 40)
                    .background(.white.opacity(0.15), in: Capsule())
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
    }

    private var sideControls: some View {
        VStack(alignment: .trailing, spacing: 10) {
            Menu {
                ForEach(FaceLayer.allCases) { option in
                    Button { open(option) } label: {
                        if option == layer { Label(layerLabel(option), systemImage: "checkmark") } else { Text(layerLabel(option)) }
                    }
                }
            } label: {
                floatingLabel(layerLabel(layer), icon: "square.3.layers.3d")
            }
            .accessibilityLabel("Layer")
            Menu {
                ForEach(FaceViewAngle.allCases) { side in
                    Button { look = FaceLook(side: side) } label: {
                        if side == look.side { Label(side.label, systemImage: "checkmark") } else { Text(side.label) }
                    }
                }
            } label: {
                floatingLabel(look.side.label, icon: "rotate.3d")
            }
            .accessibilityLabel("View")
            Button { look = FaceLook(side: look.side) } label: {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.footnote.weight(.semibold))
                    .frame(width: 38, height: 38)
                    .background(.black.opacity(0.4), in: Circle())
            }
            .accessibilityLabel("See the whole face")
        }
        .foregroundStyle(.white)
    }

    private func floatingLabel(_ text: LocalizedStringKey, icon: String) -> some View {
        Label(text, systemImage: icon)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 12)
            .frame(height: 38)
            .background(.black.opacity(0.4), in: Capsule())
    }

    private func layerLabel(_ layer: FaceLayer) -> LocalizedStringKey {
        switch layer {
        case .skin: "Skin"
        case .muscle: "Muscles"
        case .nerve: "Nerves"
        case .bone: "Bones"
        }
    }

    // MARK: - Panel

    private func panelHeights(_ geo: GeometryProxy) -> PanelHeights {
        let full = geo.size.height + geo.safeAreaInsets.top + geo.safeAreaInsets.bottom
        return PanelHeights(compact: 92 + geo.safeAreaInsets.bottom,
                            medium: min(full * 0.5, 460),
                            large: full - geo.safeAreaInsets.top - 60)
    }

    /// Always in sight: the piece open, or the movement and how it went.
    private var panelHeader: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                if let info {
                    Text(info.name).font(.headline).lineLimit(1)
                    if let side = pick?.side { Text(sideName(side)).font(.caption).foregroundStyle(.white.opacity(0.6)) }
                } else {
                    Text(movementName(movement)).font(.headline).lineLimit(1)
                    resultLine.font(.caption).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            if pick != nil {
                Button {
                    withAnimation(.snappy) { pick = nil }
                } label: {
                    Image(systemName: "xmark")
                        .font(.subheadline.weight(.semibold))
                        .frame(width: 42, height: 42)
                        .background(.white.opacity(0.12), in: Circle())
                }
                .accessibilityLabel("Close")
            } else {
                Menu {
                    ForEach(Self.movements, id: \.self) { id in
                        Button { choose(id) } label: {
                            if id == movement { Label(movementName(id), systemImage: "checkmark") } else { Text(movementName(id)) }
                        }
                    }
                } label: {
                    Image(systemName: "list.bullet")
                        .font(.subheadline.weight(.semibold))
                        .frame(width: 42, height: 42)
                        .background(.white.opacity(0.12), in: Circle())
                }
                .accessibilityLabel("Choose a movement")
            }
        }
        .padding(.horizontal, 20)
    }

    private var resultLine: Text {
        if let result, let symmetry = result.symmetry {
            if let weaker = result.weaker {
                return Text("\(Int(symmetry.rounded()))% symmetry · less on the \(sideName(weaker).lowercased())")
            }
            return Text("\(Int(symmetry.rounded()))% symmetry")
        }
        if result != nil { return Text("No movement in this test") }
        return Text("No result: the face does it evenly")
    }

    private var panelContent: some View {
        VStack(alignment: .leading, spacing: 26) {
            if let info { pieceCard(info) }
            resultSection
            comparison
            if layer == .muscle || layer == .nerve { workingSection }
            if let test, !measured.isEmpty { testSection(test) }
            if let test { FaceFindingsPhysioView(findings: FaceFindings(movements: test.movements)) }
            otherMovements
            if !tests.isEmpty { datesSection }
            if testsFailed {
                Text("We couldn't load the tests. Check the connection.")
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("It is not the patient's face: it is a generic one that repeats the proportion measured between the two sides. The side that moved more is drawn complete. It is a tracking index, not a validated clinical scale, and it doesn't locate the nerve lesion.")
                Text("Head from ICT-FaceKit, © 2020 USC Institute for Creative Technologies, MIT licence. Muscles, nerves and bones modified from Z-Anatomy, CC BY-SA 4.0, and BodyParts3D, © The Database Center for Life Science, CC BY 4.0.")
            }
            .font(.caption2)
            .foregroundStyle(.white.opacity(0.4))
        }
    }

    // MARK: Result

    @ViewBuilder
    private var resultSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let result, let symmetry = result.symmetry {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("\(Int(symmetry.rounded()))%")
                        .font(.system(size: 64, weight: .light).monospacedDigit())
                    Text("symmetry").font(.subheadline).foregroundStyle(.white.opacity(0.65))
                }
                VStack(spacing: 10) {
                    sideBar("right")
                    sideBar("left")
                }
                Group {
                    if let weaker = result.weaker {
                        let other = weaker == "left" ? "right" : "left"
                        Text("The \(sideName(weaker).lowercased()) side lacked \(100 - Int(symmetry.rounded()))% of what the \(sideName(other).lowercased()) side did.")
                    } else {
                        Text("Both sides moved almost the same.")
                    }
                }
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.75))
                DisclosureGroup {
                    Text("The phone's camera measures how far each side moved from the face at rest. The symmetry is what the side that moved less did compared with the other, averaged over the attempts made without the hand's help. The reference side is the one that moved more; it doesn't mean it is healthy. To correct a result, repeat the test.")
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.7))
                        .padding(.top, 6)
                } label: {
                    Text("Where does this number come from?")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color(red: 0.498, green: 0.914, blue: 0.855))
                }
                .tint(Color(red: 0.498, green: 0.914, blue: 0.855))
            } else if result != nil {
                Text("No movement: in this test neither side moved. It is a result, not an error.")
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.75))
            } else {
                Group {
                    if measured.contains(movement) {
                        Text("This test has no result for this movement. The face does it evenly, as a guide.")
                    } else if !tests.isEmpty {
                        Text("It is an exercise: the symmetry test doesn't measure it. The face does it evenly, as a guide.")
                    } else {
                        Text("No symmetry tests yet. The face does it evenly, as a guide.")
                    }
                }
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.75))
            }
        }
    }

    private func sideBar(_ side: String) -> some View {
        let share = side == "left" ? sides.left : sides.right
        let other = side == "left" ? sides.right : sides.left
        let reference = share == 1 && other < 1
        let c = FaceSceneView.Coordinator.shareColor(share)
        return HStack(spacing: 12) {
            Text(sideName(side)).font(.subheadline).foregroundStyle(.white.opacity(0.75)).frame(width: 82, alignment: .leading)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.1))
                    Capsule().fill(Color(red: c.r, green: c.g, blue: c.b)).frame(width: geo.size.width * share)
                }
            }
            .frame(height: 10)
            Group {
                if reference { Text("Reference") } else { Text("\(Int((share * 100).rounded()))%") }
            }
            .font(.subheadline.weight(.semibold).monospacedDigit())
            .frame(width: 86, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
    }

    /// The first test against the last one, for this movement.
    @ViewBuilder
    private var comparison: some View {
        let with = tests.filter { $0.result(movement) != nil }
        if let first = with.first, let last = with.last, first.id != last.id {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 10) {
                    compareTile("First test", first)
                    compareTile("Last test", last)
                }
                changeLine(first.result(movement)?.symmetry, last.result(movement)?.symmetry)
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.7))
            }
        }
    }

    private func compareTile(_ label: LocalizedStringKey, _ t: FaceTest) -> some View {
        let r = t.result(movement)
        return Button { goTo(t.id) } label: {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Text(label)
                    Text(verbatim: "· " + t.measuredAt.formatted(.dateTime.day().month(.abbreviated)))
                }
                .font(.caption)
                .foregroundStyle(.white.opacity(0.8))
                Group {
                    if let s = r?.symmetry { Text("\(Int(s.rounded()))%") } else { Text(verbatim: "—") }
                }
                .font(.system(size: 28, weight: .light).monospacedDigit())
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(testID == t.id ? Color(red: 0.247, green: 0.749, blue: 0.682).opacity(0.45) : Color.white.opacity(0.07),
                        in: RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(testID == t.id ? .isSelected : [])
    }

    private func changeLine(_ first: Double?, _ last: Double?) -> Text {
        guard let first, let last else { return Text("In one of the two tests neither side moved.") }
        let points = Int(last.rounded()) - Int(first.rounded())
        switch FaceTestChange(first: first, latest: last) {
        case .better: return Text("+\(points) points: better.")
        case .worse: return Text("\(points) points: worse.")
        default: return Text("\(points > 0 ? "+" : "")\(points) points: no clear change.")
        }
    }

    // MARK: Pieces

    private var workingSection: some View {
        let working = FaceAnatomy.working(movement, in: layer)
        return VStack(alignment: .leading, spacing: 12) {
            if layer == .nerve { nerveKey }
            if !working.isEmpty {
                Text(layer == .muscle ? "Muscles that do this movement" : "Branches that carry the order")
                    .font(.subheadline.weight(.semibold))
                chips(working.compactMap(FaceAnatomy.info)) { item in
                    Button { show(item.id, in: layer) } label: { chipLabel(item.name, on: pick?.id == item.id) }
                }
            }
            Menu {
                ForEach(FaceAnatomy.pieces(in: layer), id: \.id) { item in
                    Button(item.name) { show(item.id, in: layer) }
                }
            } label: {
                Label("Find it by name", systemImage: "magnifyingglass")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color(red: 0.498, green: 0.914, blue: 0.855))
            }
            if pick == nil {
                Text("Tap a piece to know what it is and what it does.")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.6))
            }
        }
    }

    /// What each color is: the five branches of the facial nerve, its trunk and the trigeminal.
    private var nerveKey: some View {
        let ids = ["facialTrunk", "temporal", "zygomatic", "buccal", "marginal", "cervical", "trigeminal"]
        return VStack(alignment: .leading, spacing: 10) {
            Text("Facial nerve and its branches").font(.subheadline.weight(.semibold))
            chips(ids.compactMap(FaceAnatomy.info)) { item in
                let c = FaceSceneView.Coordinator.nerveColor(item.id)
                Button { show(item.id, in: .nerve) } label: {
                    HStack(spacing: 7) {
                        Circle().fill(Color(red: c.r, green: c.g, blue: c.b)).frame(width: 10, height: 10)
                        Text(verbatim: item.name)
                    }
                    .font(.footnote.weight(.semibold))
                    .padding(.horizontal, 12)
                    .frame(height: 34)
                    .background(pick?.id == item.id ? Color.white.opacity(0.25) : Color.white.opacity(0.08), in: Capsule())
                    .foregroundStyle(.white)
                }
            }
        }
    }

    private func pieceCard(_ info: FacePieceInfo) -> some View {
        let moves = info.layer == .nerve ? FaceAnatomy.moved(by: info.id).compactMap(FaceAnatomy.info) : []
        let alsoIn = FaceAnatomy.movements(using: info.id).filter { $0 != movement }
        return VStack(alignment: .leading, spacing: 12) {
            Text(info.action).font(.subheadline).foregroundStyle(.white.opacity(0.8))
            if let weak = info.weak {
                Text("\(Text("If it fails:").bold()) \(weak)")
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.8))
            }
            if let nerve = info.nerve, let branch = FaceAnatomy.info(nerve) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Moved by").font(.caption).foregroundStyle(.white.opacity(0.6))
                    Button { show(nerve, in: .nerve) } label: { chipLabel(branch.name, on: false) }
                }
            }
            if !moves.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Moves").font(.caption).foregroundStyle(.white.opacity(0.6))
                    chips(moves) { item in
                        Button { show(item.id, in: .muscle) } label: { chipLabel(item.name, on: false) }
                    }
                }
            }
            if info.layer != .skin {
                Button { withAnimation(.snappy) { isolated.toggle() } } label: {
                    Label(isolated ? "Show the whole face" : "Isolate", systemImage: "scope")
                        .font(.subheadline.weight(.semibold))
                }
                .foregroundStyle(.white.opacity(0.8))
            }
            if !alsoIn.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Also works in").font(.caption).foregroundStyle(.white.opacity(0.6))
                    chips(alsoIn.map { MovementChip(id: $0) }) { item in
                        Button { choose(item.id, keepPick: true) } label: { chipLabel(movementName(item.id), on: false) }
                    }
                }
            }
        }
    }

    private struct MovementChip: Identifiable { let id: String }

    private func chips<Item: Identifiable, Chip: View>(_ items: [Item], @ViewBuilder chip: @escaping (Item) -> Chip) -> some View {
        WrapLayout(spacing: 8) {
            ForEach(items) { chip($0) }
        }
    }

    private func chipLabel(_ text: String, on: Bool) -> some View { chipLabel(Text(verbatim: text), on: on) }

    private func chipLabel(_ text: LocalizedStringKey, on: Bool) -> some View { chipLabel(Text(text), on: on) }

    private func chipLabel(_ text: Text, on: Bool) -> some View {
        text
            .font(.footnote.weight(.semibold))
            .padding(.horizontal, 14)
            .frame(height: 34)
            .background(on ? Color.white.opacity(0.9) : Color.white.opacity(0.08), in: Capsule())
            .foregroundStyle(on ? Color.black : Color.white)
    }

    // MARK: Tests

    private func testSection(_ test: FaceTest) -> some View {
        let date = test.measuredAt.formatted(date: .abbreviated, time: .omitted)
        return VStack(alignment: .leading, spacing: 4) {
            Group {
                if test.measuredBy != nil { Text("Test of \(date), in clinic") } else { Text("Test of \(date)") }
            }
            .font(.subheadline.weight(.semibold))
            .padding(.bottom, 4)
            ForEach(measured, id: \.self) { id in
                let r = test.result(id)
                Button { choose(id) } label: {
                    HStack(spacing: 10) {
                        Text(movementName(id))
                            .font(.subheadline.weight(id == movement ? .semibold : .regular))
                            .foregroundStyle(id == movement ? .white : .white.opacity(0.75))
                        Spacer(minLength: 8)
                        if let weaker = r?.weaker {
                            Text("less on the \(sideName(weaker).lowercased())").font(.caption).foregroundStyle(.white.opacity(0.55))
                        }
                        Group {
                            if let s = r?.symmetry {
                                Text("\(Int(s.rounded()))%").font(.title3.weight(.light).monospacedDigit()).foregroundStyle(symmetryColor(s))
                            } else if r != nil {
                                Text("no movement").font(.caption).foregroundStyle(.white.opacity(0.6))
                            } else {
                                Text(verbatim: "—").foregroundStyle(.white.opacity(0.6))
                            }
                        }
                        .frame(minWidth: 52, alignment: .trailing)
                    }
                    .padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Divider().overlay(.white.opacity(0.1))
            }
        }
    }

    @ViewBuilder
    private var otherMovements: some View {
        let others = Self.movements.filter { !measured.contains($0) }
        if !others.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                Group {
                    if measured.isEmpty { Text("Movements") } else { Text("Other exercises") }
                }
                .font(.subheadline.weight(.semibold))
                chips(others.map { MovementChip(id: $0) }) { item in
                    Button { choose(item.id) } label: { chipLabel(movementName(item.id), on: item.id == movement) }
                }
            }
        }
    }

    private var datesSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Symmetry tests").font(.subheadline.weight(.semibold))
            ScrollViewReader { proxy in
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(tests) { t in
                            Button { goTo(t.id) } label: {
                                VStack(spacing: 3) {
                                    Circle()
                                        .fill(t.averageSymmetry.map(symmetryColor) ?? .white.opacity(0.4))
                                        .frame(width: 8, height: 8)
                                    Text(verbatim: t.measuredAt.formatted(.dateTime.day().month(.abbreviated)))
                                        .font(.caption.weight(.semibold))
                                }
                                .padding(.horizontal, 12)
                                .frame(height: 46)
                                .background(t.id == testID ? Color.white.opacity(0.9) : Color.white.opacity(0.08), in: Capsule())
                                .foregroundStyle(t.id == testID ? Color.black : Color.white)
                            }
                            .id(t.id)
                        }
                    }
                }
                .scrollIndicators(.hidden)
                .onAppear { proxy.scrollTo(testID, anchor: .trailing) }
            }
        }
    }

    // MARK: - Actions

    private func load() async {
        async let model = Task.detached(priority: .userInitiated) { try FaceModel.load() }.value
        do {
            tests = try await FaceTestRepository.tests(of: patientID)
        } catch {
            print("Couldn't load the face tests:", error)
            testsFailed = true
        }
        testID = tests.last?.id
        // It opens on the movement that needs more work.
        if let last = tests.last {
            let worth: (String) -> Double = { id in
                guard let r = last.result(id) else { return 101 }
                return r.symmetry ?? -1
            }
            if let worst = measured.min(by: { worth($0) < worth($1) }) { movement = worst }
        }
        do {
            groups = try await model
        } catch {
            print("Couldn't open the 3D face:", error)
            modelFailed = true
        }
        replay()
    }

    private func replay() {
        play = FacePlay(movement: movement, left: sides.left, right: sides.right)
    }

    private func choose(_ id: String, keepPick: Bool = false) {
        movement = id
        if !keepPick { pick = nil }
        replay()
    }

    private func goTo(_ id: UUID) {
        testID = id
        replay()
    }

    private func open(_ next: FaceLayer) {
        layer = next
        pick = nil
    }

    private func show(_ id: String, in next: FaceLayer) {
        withAnimation(.snappy) {
            layer = next
            pick = FacePick(id: id, side: nil)
            if detent == .compact { detent = .medium }
        }
    }

    // MARK: - Words and colors

    private func movementName(_ id: String) -> LocalizedStringKey {
        FaceExercise.allCases.first { $0.movement.id == id }?.name ?? LocalizedStringKey(id)
    }

    private func sideName(_ side: String) -> String {
        side == "left" ? String(localized: "Left", bundle: .app) : String(localized: "Right", bundle: .app)
    }

    /// Pale when both sides move alike, deep coral when one hardly does.
    private func symmetryColor(_ symmetry: Double) -> Color {
        PainColor.color(Int(((100 - symmetry) / 10).rounded()))
    }
}
