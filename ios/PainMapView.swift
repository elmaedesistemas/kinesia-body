//
//  PainMapView.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The pain map, native: the 3D body takes the whole screen; the controls float over it and the rest lives in
//  a panel that slides up (a line, half, almost all): the piece touched, how much it hurts, the day's marks and
//  the earlier maps, read-only. The same tool as the web's PainMapEditor; the app no longer opens the web for it.
//

import SwiftUI

struct PainMapView: View {
    let patientID: UUID
    let patientName: String
    let physioID: UUID
    @Environment(\.dismiss) private var dismiss

    @State private var pieces: [BodyPiece]?
    @State private var saved: [PainMap] = []
    @State private var loadFailed = false
    @State private var marks: [PainMark] = []
    @State private var dirty = false
    @State private var openedID: UUID?
    @State private var layer: BodyLayer = .muscle
    @State private var look = BodyLook()
    @State private var hidden: Set<String> = []
    @State private var peel: BodyPeel = .all
    @State private var isolated: String?
    @State private var point: BodyPoint?
    @State private var focus: BodyFocus?
    @State private var intensity = 5
    @State private var quality: PainQuality?
    @State private var isSaving = false
    @State private var message: Message?
    @State private var asksToLeave = false
    @State private var deleting: PainMap?
    @State private var searching = false
    @State private var detent: PanelDetent = .compact

    private enum Message: Equatable {
        case saved, deleted, failed
    }

    private var opened: PainMap? { saved.first { $0.id == openedID } }
    private var shown: [PainMark] { opened?.marks ?? marks }
    /// The map to compare with: the one before the opened one, or the last one for today.
    private var before: PainMap? {
        guard let opened, let index = saved.firstIndex(where: { $0.id == opened.id }) else { return saved.first }
        return saved.indices.contains(index + 1) ? saved[index + 1] : nil
    }
    private var info: BodyPieceInfo? { point.flatMap { BodyAnatomy.info($0.node) } }

    var body: some View {
        GeometryReader { geo in
            let heights = panelHeights(geo)
            ZStack(alignment: .top) {
                stageBackground
                bodyStage(insets: BodyInsets(top: geo.safeAreaInsets.top + 64, compact: heights.compact, medium: heights.medium))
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
        .confirmationDialog("You have unsaved changes.", isPresented: $asksToLeave, titleVisibility: .visible) {
            Button("Leave without saving", role: .destructive) { dismiss() }
            Button("Keep editing", role: .cancel) {}
        }
        .confirmationDialog("Delete this map?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { map in
            Button("Delete", role: .destructive) { Task { await remove(map) } }
        } message: { _ in
            Text("It can't be undone.")
        }
        .sheet(isPresented: $searching) {
            PieceSearchSheet(layer: layer) { node in
                searching = false
                show(node)
            }
        }
    }

    // MARK: - Stage

    private var stageBackground: some View {
        RadialGradient(colors: [Color(red: 0.08, green: 0.25, blue: 0.23), Color(red: 0.04, green: 0.13, blue: 0.12),
                                Color(red: 0.024, green: 0.075, blue: 0.071)],
                       center: UnitPoint(x: 0.5, y: 0.4), startRadius: 10, endRadius: 600)
    }

    @ViewBuilder
    private func bodyStage(insets: BodyInsets) -> some View {
        if let pieces, !pieces.isEmpty {
            BodySceneView(pieces: pieces, layer: layer, hidden: hidden, selected: point?.node, marks: shown,
                          look: look, focus: focus, insets: insets, peel: peel.depth, isolated: isolated,
                          onUncover: { if isolated == nil { hidden.formUnion($0) } }) { picked in
                withAnimation(.snappy) {
                    point = picked
                    // An open piece needs the panel; nothing open gives the body back its room.
                    if picked != nil, detent == .compact { detent = .medium }
                    if picked == nil, detent == .medium { detent = .compact }
                }
            }
        } else {
            VStack(spacing: 10) {
                if pieces == nil && !loadFailed { ProgressView().tint(.white) }
                Text(pieces == nil && !loadFailed ? "Loading the body…" : "We couldn't open the 3D body.")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.55))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    /// Floating over the body, as small as it can be: back, who it is for, and save.
    private var topBar: some View {
        HStack(spacing: 12) {
            Button {
                if dirty { asksToLeave = true } else { dismiss() }
            } label: {
                Image(systemName: "chevron.left")
                    .font(.headline)
                    .frame(width: 40, height: 40)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .accessibilityLabel("Back")
            VStack(alignment: .leading, spacing: 1) {
                Text("Pain map")
                    .font(.system(.headline, design: .rounded, weight: .bold))
                Text(verbatim: patientName)
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.7))
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            saveButton
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
    }

    @ViewBuilder
    private var saveButton: some View {
        if opened == nil {
            Button { Task { await save() } } label: {
                Group {
                    if isSaving { ProgressView().tint(.black) } else { Text("Save") }
                }
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 18)
                .frame(height: 40)
                .background(dirty ? Color(red: 0.498, green: 0.914, blue: 0.855) : Color.white.opacity(0.15), in: Capsule())
                .foregroundStyle(dirty ? Color.black : Color.white.opacity(0.6))
            }
            .disabled(!dirty || isSaving)
        }
    }

    /// On the right edge, out of the body's way: what is seen, from where, and the whole body again.
    private var sideControls: some View {
        VStack(alignment: .trailing, spacing: 10) {
            Menu {
                ForEach(BodyLayer.allCases) { option in
                    Button {
                        layer = option
                        point = nil
                        isolated = nil
                    } label: {
                        if option == layer { Label(layerLabel(option), systemImage: "checkmark") } else { Text(layerLabel(option)) }
                    }
                }
            } label: {
                floatingLabel(layerLabel(layer), icon: "square.3.layers.3d")
            }
            .accessibilityLabel("Layer")
            if layer == .muscle && isolated == nil {
                Menu {
                    ForEach(BodyPeel.allCases) { option in
                        Button { peel = option } label: {
                            if option == peel { Label(option.label, systemImage: "checkmark") } else { Text(option.label) }
                        }
                    }
                } label: {
                    floatingLabel(peel.label, icon: "square.stack.3d.down.right")
                }
                .accessibilityLabel("Muscles shown")
            }
            if isolated != nil {
                Button { isolated = nil } label: {
                    floatingLabel("Show the whole body", icon: "scope")
                }
            }
            Menu {
                ForEach(BodyViewAngle.allCases) { side in
                    Button { look = BodyLook(side: side) } label: {
                        if side == look.side { Label(side.label, systemImage: "checkmark") } else { Text(side.label) }
                    }
                }
            } label: {
                floatingLabel(look.side?.label ?? "View", icon: "rotate.3d")
            }
            .accessibilityLabel("View")
            Button { look = BodyLook(side: nil) } label: {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.footnote.weight(.semibold))
                    .frame(width: 38, height: 38)
                    .background(.black.opacity(0.4), in: Circle())
            }
            .accessibilityLabel("See the whole body")
            if !hidden.isEmpty {
                Button { hidden = [] } label: {
                    floatingLabel("Bring back \(hidden.count)", icon: "arrow.counterclockwise")
                }
            }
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

    private func layerLabel(_ layer: BodyLayer) -> LocalizedStringKey {
        switch layer {
        case .skin: "Skin"
        case .muscle: "Muscles"
        case .joint: "Joints"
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

    /// Always in sight, even with the panel down: where things stand and the search.
    private var panelHeader: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                if let info {
                    Text(info.name).font(.headline).lineLimit(1)
                    if let side = info.side { Text(side.prefix(1).uppercased() + side.dropFirst()).font(.caption).foregroundStyle(.white.opacity(0.6)) }
                } else if let opened {
                    Text("This is how it hurt on \(opened.createdAt.formatted(date: .abbreviated, time: .omitted))").font(.headline).lineLimit(1)
                    Text("\(opened.marks.count) pain points · read-only").font(.caption).foregroundStyle(.white.opacity(0.6))
                } else {
                    Text("Point to where it hurts").font(.headline)
                    Text("\(marks.count) pain points today").font(.caption).foregroundStyle(.white.opacity(0.6))
                }
            }
            Spacer(minLength: 0)
            Button { searching = true } label: {
                Image(systemName: "magnifyingglass")
                    .font(.subheadline.weight(.semibold))
                    .frame(width: 42, height: 42)
                    .background(.white.opacity(0.12), in: Circle())
            }
            .accessibilityLabel("Find it by name")
        }
        .padding(.horizontal, 20)
    }

    private var panelContent: some View {
        VStack(alignment: .leading, spacing: 24) {
            if let info, let point { pieceCard(info, point) } else { help }
            VStack(alignment: .leading, spacing: 8) {
                Text(opened == nil ? "Today's pain points" : "Pain points").font(.subheadline.weight(.semibold))
                marksList
            }
            if !saved.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Earlier maps").font(.subheadline.weight(.semibold))
                    dateLine
                }
            }
            Text("Modified model from BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy, CC BY-SA 4.0.")
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.4))
        }
    }

    private var help: some View {
        VStack(alignment: .leading, spacing: 6) {
            if opened != nil {
                Text("This map is read-only. Go back to Today to mark.")
            } else {
                Text("Drag to turn the body, pinch to zoom and tap a muscle to know what it is.")
                Text("To reach a deep muscle, tap the one on top and choose See beneath, or find it by name.")
            }
        }
        .font(.subheadline)
        .foregroundStyle(.white.opacity(0.7))
    }

    private func pieceCard(_ info: BodyPieceInfo, _ point: BodyPoint) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            if let action = info.action {
                Text(action).font(.subheadline).foregroundStyle(.white.opacity(0.7))
            }
            if opened == nil {
                VStack(alignment: .leading, spacing: 10) {
                    Text("How much does it hurt?").font(.subheadline.weight(.semibold))
                    PainScale(value: $intensity)
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text("What is the pain like?").font(.subheadline.weight(.semibold))
                    FlowChips(PainQuality.allCases, selected: quality, label: \.label) { q in
                        quality = quality == q ? nil : q
                    }
                }
            }
            HStack(spacing: 16) {
                if opened == nil {
                    Button(action: addMark) {
                        Text("Mark pain here")
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 18)
                            .frame(height: 44)
                            .background(Color(red: 0.498, green: 0.914, blue: 0.855), in: Capsule())
                            .foregroundStyle(.black)
                    }
                    .disabled(marks.count >= PainMapRepository.maxMarks)
                }
                if let kind = BodyAnatomy.layer(of: point.node), [BodyLayer.muscle, .nerve, .joint].contains(kind) {
                    let alone = isolated == point.node
                    Button {
                        isolated = alone ? nil : point.node
                        // The camera goes to it, so the whole muscle is in sight.
                        if !alone { focus = BodyFocus(node: point.node) }
                    } label: {
                        Label(alone ? "Show the whole body" : "Isolate", systemImage: "scope")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white.opacity(0.8))
                }
                if BodyAnatomy.layer(of: point.node) != .skin && isolated == nil {
                    Button {
                        hidden.insert(point.node)
                        self.point = nil
                    } label: {
                        Label("See beneath", systemImage: "eye.slash")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white.opacity(0.8))
                }
            }
        }
        .id(point.node)
    }

    private var marksList: some View {
        VStack(alignment: .leading, spacing: 0) {
            if shown.isEmpty {
                Text("No pain points.").font(.footnote).foregroundStyle(.white.opacity(0.5))
            } else {
                ForEach(Array(shown.enumerated()), id: \.offset) { index, mark in
                    markRow(index, mark)
                    Divider().overlay(.white.opacity(0.1))
                }
            }
            if let opened {
                Button(role: .destructive) { deleting = opened } label: {
                    Label("Delete this map", systemImage: "trash").font(.footnote.weight(.semibold))
                }
                .padding(.top, 12)
            }
            switch message {
            case .saved: note("Map saved.", color: Color(red: 0.498, green: 0.914, blue: 0.855))
            case .deleted: note("Map deleted.", color: Color(red: 0.498, green: 0.914, blue: 0.855))
            case .failed: note("We couldn't save the change. Check your connection and try again.", color: Color(red: 1, green: 0.61, blue: 0.53))
            case nil: EmptyView()
            }
        }
    }

    private func note(_ text: LocalizedStringKey, color: Color) -> some View {
        Text(text).font(.footnote).foregroundStyle(color).padding(.top, 10)
    }

    private func markRow(_ index: Int, _ mark: PainMark) -> some View {
        let name = BodyAnatomy.info(mark.node)?.fullName ?? mark.node
        let earlier = before?.intensity(at: mark.node)
        return HStack(spacing: 12) {
            Button { show(mark.node) } label: {
                HStack(spacing: 12) {
                    Text("\(mark.intensity)")
                        .font(.title2.weight(.light).monospacedDigit())
                        .foregroundStyle(PainColor.color(mark.intensity))
                        .frame(width: 30)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(name).font(.subheadline.weight(.medium)).multilineTextAlignment(.leading)
                        detail(mark, earlier: earlier)
                    }
                    Spacer(minLength: 0)
                }
            }
            if opened == nil {
                stepButton("minus", label: "Less pain", disabled: mark.intensity == 0) { change(index, by: -1) }
                stepButton("plus", label: "More pain", disabled: mark.intensity == 10) { change(index, by: 1) }
                stepButton("xmark", label: "Remove", disabled: false) {
                    marks.remove(at: index)
                    edited()
                }
            }
        }
        .padding(.vertical, 10)
    }

    @ViewBuilder
    private func detail(_ mark: PainMark, earlier: Int?) -> some View {
        let parts: [Text] = [
            mark.quality.map { Text($0.label) },
            before == nil ? nil : earlier == nil ? Text("new") : earlier != mark.intensity ? Text("before \(earlier!)") : nil,
        ].compactMap { $0 }
        if !parts.isEmpty {
            parts.dropFirst().reduce(parts[0]) { Text("\($0) · \($1)") }
                .font(.caption)
                .foregroundStyle(.white.opacity(0.55))
        }
    }

    private func stepButton(_ icon: String, label: LocalizedStringKey, disabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.footnote.weight(.semibold))
                .frame(width: 32, height: 32)
                .background(.white.opacity(0.08), in: Circle())
        }
        .disabled(disabled)
        .opacity(disabled ? 0.3 : 1)
        .accessibilityLabel(label)
    }

    private var dateLine: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(saved.reversed()) { map in
                    dateChip(Text(map.createdAt.formatted(.dateTime.day().month(.abbreviated))), worst: map.worst, isOn: openedID == map.id) {
                        openedID = map.id
                        point = nil
                        message = nil
                    }
                }
                dateChip(Text("Today"), worst: marks.map(\.intensity).max() ?? 0, isOn: openedID == nil) {
                    openedID = nil
                    point = nil
                    message = nil
                }
            }
        }
        .scrollIndicators(.hidden)
        .defaultScrollAnchor(.trailing)
    }

    private func dateChip(_ text: Text, worst: Int, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Circle().fill(PainColor.color(worst)).frame(width: 8, height: 8)
                text.font(.caption.weight(.semibold))
            }
            .padding(.horizontal, 12)
            .frame(height: 32)
            .background(isOn ? Color.white.opacity(0.9) : Color.white.opacity(0.08), in: Capsule())
            .foregroundStyle(isOn ? Color.black : Color.white)
        }
    }

    // MARK: - Actions

    private func load() async {
        async let model = Task.detached(priority: .userInitiated) { BodyModel.pieces }.value
        do {
            saved = try await PainMapRepository.maps(of: patientID, physioID: physioID)
            // Today's map starts from the last one: usually it is the same place hurting more or less.
            marks = saved.first?.marks ?? []
        } catch {
            print("Couldn't load the pain maps:", error)
        }
        let loaded = await model
        pieces = loaded
        loadFailed = loaded.isEmpty
    }

    private func show(_ node: String) {
        if let own = BodyAnatomy.layer(of: BodyAnatomy.resolve(node)) { layer = own }
        withAnimation(.snappy) { detent = .medium }
        hidden.remove(BodyAnatomy.resolve(node))
        focus = BodyFocus(node: node)
    }

    private func addMark() {
        guard let point else { return }
        marks.append(PainMark(node: point.node, x: point.x, y: point.y, z: point.z, intensity: intensity, quality: quality))
        self.point = nil
        quality = nil
        edited()
        // Back to the whole body, from where it was marked.
        look = BodyLook(side: nil)
        withAnimation(.snappy) { detent = .compact }
    }

    private func change(_ index: Int, by step: Int) {
        marks[index].intensity = min(10, max(0, marks[index].intensity + step))
        edited()
    }

    private func edited() {
        dirty = true
        message = nil
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            try await PainMapRepository.save(marks, patientID: patientID, physioID: physioID)
            saved = try await PainMapRepository.maps(of: patientID, physioID: physioID)
            dirty = false
            message = .saved
        } catch {
            print("Couldn't save the pain map:", error)
            message = .failed
        }
    }

    private func remove(_ map: PainMap) async {
        do {
            try await PainMapRepository.delete(map.id, physioID: physioID)
            saved.removeAll { $0.id == map.id }
            openedID = nil
            message = .deleted
        } catch {
            print("Couldn't delete the pain map:", error)
            message = .failed
        }
    }
}

/// 0 to 10 as growing bars in the pain colors: drag or tap along them.
private struct PainScale: View {
    @Binding var value: Int

    var body: some View {
        HStack(alignment: .bottom, spacing: 14) {
            Text("\(value)")
                .font(.system(size: 52, weight: .light).monospacedDigit())
                .foregroundStyle(PainColor.color(value))
                .frame(width: 64, alignment: .leading)
                .contentTransition(.numericText())
            GeometryReader { geo in
                HStack(alignment: .bottom, spacing: 4) {
                    ForEach(0...10, id: \.self) { n in
                        Capsule()
                            .fill(n <= value ? PainColor.color(n) : .white.opacity(0.12))
                            .frame(height: geo.size.height * (0.28 + Double(n) * 0.072))
                    }
                }
                .frame(maxHeight: .infinity, alignment: .bottom)
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0).onChanged { drag in
                    let step = geo.size.width / 11
                    value = min(10, max(0, Int(drag.location.x / step)))
                })
            }
            .frame(height: 48)
        }
        .accessibilityElement()
        .accessibilityLabel("Pain from 0 to 10")
        .accessibilityValue("\(value)")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: value = min(10, value + 1)
            case .decrement: value = max(0, value - 1)
            default: break
            }
        }
    }
}

/// Every piece of the body by name, in the look of the 3D screens: a layer at a time, grouped by letter, with the
/// two sides of a muscle on one line.
private struct PieceSearchSheet: View {
    let onPick: (String) -> Void
    @State private var layer: BodyLayer
    @State private var query = ""
    @FocusState private var typing: Bool
    @Environment(\.dismiss) private var dismiss

    init(layer: BodyLayer, onPick: @escaping (String) -> Void) {
        _layer = State(initialValue: layer)
        self.onPick = onPick
    }

    private static let accent = Color(red: 0.498, green: 0.914, blue: 0.855)

    /// One name, with the node of each side it has (or one node when it has no side).
    private struct Entry: Identifiable {
        let name: String
        var left: String?
        var right: String?
        var single: String?
        var id: String { name }
    }

    private var entries: [Entry] {
        var byName: [String: Entry] = [:]
        for (node, _) in BodyAnatomy.pieces(in: layer) {
            guard let info = BodyAnatomy.info(node) else { continue }
            var entry = byName[info.name] ?? Entry(name: info.name)
            if node.hasSuffix(":left") { entry.left = node } else if node.hasSuffix(":right") { entry.right = node } else { entry.single = node }
            byName[info.name] = entry
        }
        let q = query.trimmingCharacters(in: .whitespaces)
        return byName.values
            .filter { q.isEmpty || $0.name.localizedStandardContains(q) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    private var sections: [(letter: String, entries: [Entry])] {
        let grouped = Dictionary(grouping: entries) { String($0.name.prefix(1)).folding(options: .diacriticInsensitive, locale: nil).uppercased() }
        return grouped.keys.sorted().map { ($0, grouped[$0] ?? []) }
    }

    var body: some View {
        let list = entries
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Choose a place").font(.system(.title2, design: .rounded, weight: .bold))
                    Text("\(list.count) results").font(.caption).foregroundStyle(.white.opacity(0.6))
                }
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.subheadline.weight(.semibold))
                        .frame(width: 38, height: 38)
                        .background(.white.opacity(0.12), in: Circle())
                }
                .accessibilityLabel("Close")
            }
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(.white.opacity(0.55))
                TextField("Search by name", text: $query)
                    .focused($typing)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.white.opacity(0.5))
                    }
                    .accessibilityLabel("Clear")
                }
            }
            .padding(.horizontal, 16)
            .frame(height: 48)
            .background(.white.opacity(0.08), in: Capsule())
            .overlay { Capsule().stroke(typing ? Self.accent.opacity(0.7) : .white.opacity(0.08), lineWidth: 1) }
            // Five layers don't fit across a phone: the row scrolls.
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(BodyLayer.allCases) { option in
                        Button {
                            withAnimation(.snappy) { layer = option }
                        } label: {
                            Text(layerLabel(option))
                                .font(.footnote.weight(.semibold))
                                .padding(.horizontal, 16)
                                .frame(height: 36)
                                .background(option == layer ? Color.white.opacity(0.92) : Color.white.opacity(0.08), in: Capsule())
                                .foregroundStyle(option == layer ? Color.black : Color.white)
                        }
                        .accessibilityAddTraits(option == layer ? .isSelected : [])
                    }
                }
            }
            if list.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").font(.title2).foregroundStyle(.white.opacity(0.4))
                    Text("Nothing with that name in this layer.").font(.subheadline).foregroundStyle(.white.opacity(0.6))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18, pinnedViews: [.sectionHeaders]) {
                        ForEach(sections, id: \.letter) { section in
                            Section {
                                VStack(spacing: 0) {
                                    ForEach(Array(section.entries.enumerated()), id: \.element.id) { index, entry in
                                        row(entry)
                                        if index < section.entries.count - 1 { Divider().overlay(.white.opacity(0.08)).padding(.leading, 16) }
                                    }
                                }
                                .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 20))
                            } header: {
                                Text(verbatim: section.letter)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(Self.accent)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 4)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(Color(red: 0.035, green: 0.1, blue: 0.1))
                            }
                        }
                    }
                    .padding(.bottom, 24)
                }
                .scrollIndicators(.hidden)
                .scrollDismissesKeyboard(.immediately)
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 22)
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.large])
        .presentationCornerRadius(28)
        .presentationBackground(Color(red: 0.035, green: 0.1, blue: 0.1))
        .preferredColorScheme(.dark)
    }

    /// A name, and its sides as buttons; a piece without sides is the whole row.
    @ViewBuilder
    private func row(_ entry: Entry) -> some View {
        if let single = entry.single, entry.left == nil, entry.right == nil {
            Button { onPick(single) } label: {
                HStack {
                    Text(verbatim: entry.name).font(.subheadline).multilineTextAlignment(.leading)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.white.opacity(0.4))
                }
                .padding(.horizontal, 16)
                .frame(minHeight: 52)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            HStack(spacing: 8) {
                Text(verbatim: entry.name).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
                if let right = entry.right { sideButton("Right", right) }
                if let left = entry.left { sideButton("Left", left) }
            }
            .padding(.leading, 16)
            .padding(.trailing, 10)
            .frame(minHeight: 52)
        }
    }

    private func sideButton(_ label: LocalizedStringKey, _ node: String) -> some View {
        Button { onPick(node) } label: {
            Text(label)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(Self.accent.opacity(0.16), in: Capsule())
                .foregroundStyle(Self.accent)
        }
        .buttonStyle(.plain)
    }

    private func layerLabel(_ layer: BodyLayer) -> LocalizedStringKey {
        switch layer {
        case .skin: "Skin"
        case .muscle: "Muscles"
        case .joint: "Joints"
        case .nerve: "Nerves"
        case .bone: "Bones"
        }
    }
}
