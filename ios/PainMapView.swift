//
//  PainMapView.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The pain map, native: the 3D body in the dark studio, and under it what was touched, how much it hurts
//  and the day's marks. Earlier maps open read-only from the line of dates. The same tool as the web's
//  PainMapEditor; the app no longer opens the web for it.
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
    @State private var point: BodyPoint?
    @State private var focus: BodyFocus?
    @State private var intensity = 5
    @State private var quality: PainQuality?
    @State private var isSaving = false
    @State private var message: Message?
    @State private var asksToLeave = false
    @State private var deleting: PainMap?
    @State private var searching = false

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
        ZStack {
            stageBackground.ignoresSafeArea()
            VStack(spacing: 0) {
                topBar
                ZStack(alignment: .topTrailing) {
                    bodyStage
                    controls.padding(12)
                }
                .frame(maxHeight: .infinity)
                .layoutPriority(1)
                panel
                    .frame(height: 330)
            }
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

    // MARK: - Pieces

    private var stageBackground: some View {
        RadialGradient(colors: [Color(red: 0.08, green: 0.25, blue: 0.23), Color(red: 0.04, green: 0.13, blue: 0.12),
                                Color(red: 0.024, green: 0.075, blue: 0.071)],
                       center: UnitPoint(x: 0.6, y: 0.32), startRadius: 10, endRadius: 520)
    }

    /// The same dark header as the patient's file: round back button, title and who it is for.
    private var topBar: some View {
        HeroHeader {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Button {
                        if dirty { asksToLeave = true } else { dismiss() }
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.headline)
                            .foregroundStyle(.white)
                            .frame(width: 40, height: 40)
                            .background(.white.opacity(0.15), in: Circle())
                    }
                    .accessibilityLabel("Back")
                    Spacer()
                    saveButton
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text("Pain map")
                        .font(.system(.title, design: .rounded, weight: .bold))
                        .foregroundStyle(.white)
                    Text(verbatim: patientName)
                        .font(.subheadline)
                        .foregroundStyle(.white.opacity(0.7))
                        .lineLimit(1)
                }
            }
            .padding(.horizontal, 20)
        }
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

    @ViewBuilder
    private var bodyStage: some View {
        if let pieces, !pieces.isEmpty {
            BodySceneView(pieces: pieces, layer: layer, hidden: hidden, selected: point?.node, marks: shown,
                          look: look, focus: focus, onUncover: { hidden.formUnion($0) }) { picked in
                withAnimation(.snappy) { point = picked }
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

    /// Over the body: what is seen and from where.
    private var controls: some View {
        VStack(alignment: .trailing, spacing: 8) {
            pills(BodyLayer.allCases, selected: layer, label: { layerLabel($0) }) { next in
                layer = next
                point = nil
            }
            pills(BodyViewAngle.allCases, selected: look.side, label: { $0.label }) { side in
                look = BodyLook(side: side)
            }
            if !hidden.isEmpty {
                Button { hidden = [] } label: {
                    Label("Bring back \(hidden.count)", systemImage: "arrow.counterclockwise")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 12)
                        .frame(height: 32)
                        .background(.black.opacity(0.35), in: Capsule())
                }
                .foregroundStyle(.white)
            }
        }
    }

    private func pills<T: Hashable>(_ options: [T], selected: T, label: @escaping (T) -> LocalizedStringKey,
                                    onChange: @escaping (T) -> Void) -> some View {
        HStack(spacing: 2) {
            ForEach(options, id: \.self) { option in
                Button { onChange(option) } label: {
                    Text(label(option))
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .frame(height: 30)
                        .background(option == selected ? Color.white.opacity(0.9) : Color.clear, in: Capsule())
                        .foregroundStyle(option == selected ? Color.black : Color.white.opacity(0.8))
                }
                .accessibilityAddTraits(option == selected ? .isSelected : [])
            }
        }
        .padding(3)
        .background(.black.opacity(0.35), in: Capsule())
    }

    private func layerLabel(_ layer: BodyLayer) -> LocalizedStringKey {
        switch layer {
        case .skin: "Skin"
        case .muscle: "Muscles"
        case .bone: "Bones"
        }
    }

    // MARK: - Panel under the body

    private var panel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if !saved.isEmpty { dateLine }
                if let info, let point { pieceCard(info, point) } else { intro }
                marksList
                Button { searching = true } label: {
                    Label("Find it by name", systemImage: "magnifyingglass")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 44)
                        .background(.white.opacity(0.08), in: Capsule())
                }
                .foregroundStyle(.white)
                Text("Modified model from BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy, CC BY-SA 4.0.")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.4))
            }
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 30)
        }
        .scrollIndicators(.hidden)
        .foregroundStyle(.white)
        .background(Color(red: 0.03, green: 0.09, blue: 0.09).opacity(0.92), in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
        .ignoresSafeArea(edges: .bottom)
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let opened {
                Text("This is how it hurt on \(opened.createdAt.formatted(date: .abbreviated, time: .omitted))")
                    .font(.title2.weight(.semibold))
                Text("This map is read-only. Go back to Today to mark.")
            } else {
                Text("Point to where it hurts").font(.title2.weight(.semibold))
                Text("Drag to turn the body, pinch to zoom and tap a muscle to know what it is.")
                Text("To reach a deep muscle, tap the one on top and choose See beneath, or find it by name.")
            }
        }
        .font(.subheadline)
        .foregroundStyle(.white.opacity(0.7))
    }

    private func pieceCard(_ info: BodyPieceInfo, _ point: BodyPoint) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 4) {
                if let side = info.side {
                    Text(side.prefix(1).uppercased() + side.dropFirst()).font(.footnote).foregroundStyle(.white.opacity(0.55))
                }
                Text(info.name).font(.title.weight(.semibold))
                if let action = info.action {
                    Text(action).font(.subheadline).foregroundStyle(.white.opacity(0.7))
                }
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
                if BodyAnatomy.layer(of: point.node) != .skin {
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
        if let own = BodyAnatomy.layer(of: node) { layer = own }
        hidden.remove(node)
        focus = BodyFocus(node: node)
    }

    private func addMark() {
        guard let point else { return }
        marks.append(PainMark(node: point.node, x: point.x, y: point.y, z: point.z, intensity: intensity, quality: quality))
        self.point = nil
        quality = nil
        edited()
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

/// Chips that wrap onto new lines.
private struct FlowChips<T: Hashable>: View {
    let options: [T]
    let selected: T?
    let label: KeyPath<T, LocalizedStringKey>
    let onTap: (T) -> Void

    init(_ options: [T], selected: T?, label: KeyPath<T, LocalizedStringKey>, onTap: @escaping (T) -> Void) {
        self.options = options
        self.selected = selected
        self.label = label
        self.onTap = onTap
    }

    var body: some View {
        WrapLayout(spacing: 8) {
            ForEach(options, id: \.self) { option in
                Button { onTap(option) } label: {
                    Text(option[keyPath: label])
                        .font(.footnote.weight(.semibold))
                        .padding(.horizontal, 14)
                        .frame(height: 34)
                        .background(option == selected ? Color.white.opacity(0.9) : Color.white.opacity(0.08), in: Capsule())
                        .foregroundStyle(option == selected ? Color.black : Color.white)
                }
                .accessibilityAddTraits(option == selected ? .isSelected : [])
            }
        }
    }
}

private struct WrapLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0,
                      height: rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for index in row.items {
                let size = subviews[index].sizeThatFits(.unspecified)
                subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = [Row()]
        for index in subviews.indices {
            let size = subviews[index].sizeThatFits(.unspecified)
            if !rows[rows.count - 1].items.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
                rows.append(Row())
            }
            var row = rows[rows.count - 1]
            row.width += (row.items.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.items.append(index)
            rows[rows.count - 1] = row
        }
        return rows
    }
}

/// Every piece of the shown layer, by name.
private struct PieceSearchSheet: View {
    let layer: BodyLayer
    let onPick: (String) -> Void
    @State private var query = ""
    @Environment(\.dismiss) private var dismiss

    private var results: [(node: String, name: String)] {
        let all = BodyAnatomy.pieces(in: layer)
        let q = query.trimmingCharacters(in: .whitespaces)
        return q.isEmpty ? all : all.filter { $0.name.localizedStandardContains(q) }
    }

    var body: some View {
        NavigationStack {
            List(results, id: \.node) { piece in
                Button(piece.name) { onPick(piece.node) }
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: Text("Search by name"))
            .navigationTitle("Choose a place")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
        }
    }
}
