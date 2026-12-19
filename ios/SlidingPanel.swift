//
//  SlidingPanel.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  What the 3D screens (pain map, face) share: the panel that slides over the model at three heights, and chips
//  that wrap onto new lines.
//

import SwiftUI

/// The panel's three heights: a line at the bottom (the body takes the screen), half for an open piece,
/// and almost all of it for the marks and the earlier maps.
enum PanelDetent: CaseIterable { case compact, medium, large }

struct PanelHeights {
    let compact: CGFloat
    let medium: CGFloat
    let large: CGFloat

    func height(_ detent: PanelDetent) -> CGFloat {
        switch detent {
        case .compact: compact
        case .medium: medium
        case .large: large
        }
    }
}

/// The panel over the body. It always has its full height and slides down out of sight, instead of growing:
/// moving it is cheap, and its content doesn't lay out again while the finger drags. The drag is measured on
/// the screen, not on the panel that moves under the finger, so it follows without trembling.
struct SlidingPanel<Header: View, Content: View>: View {
    @Binding var detent: PanelDetent
    let heights: PanelHeights
    let bottomInset: CGFloat
    @ViewBuilder let header: Header
    @ViewBuilder let content: Content
    @State private var drag: CGFloat = 0

    private static var spring: Animation { .spring(response: 0.38, dampingFraction: 0.86) }
    private var shape: UnevenRoundedRectangle { UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28) }

    var body: some View {
        let wanted = heights.height(detent) - drag
        // Past the ends it gives a little, like the system's sheets.
        let shown = wanted > heights.large ? heights.large + (wanted - heights.large) * 0.2
            : wanted < heights.compact ? heights.compact - (heights.compact - wanted) * 0.2 : wanted
        VStack(spacing: 0) {
            VStack(spacing: 10) {
                Capsule().fill(.white.opacity(0.3)).frame(width: 38, height: 5).padding(.top, 8)
                header
            }
            .padding(.bottom, 4)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 3, coordinateSpace: .global)
                    .onChanged { drag = $0.translation.height }
                    .onEnded { value in
                        let end = heights.height(detent) - value.predictedEndTranslation.height
                        let landing = PanelDetent.allCases.min {
                            abs(heights.height($0) - end) < abs(heights.height($1) - end)
                        } ?? .compact
                        withAnimation(Self.spring) {
                            detent = landing
                            drag = 0
                        }
                    }
            )
            .onTapGesture {
                withAnimation(Self.spring) { detent = detent == .compact ? .medium : .compact }
            }
            ScrollView {
                content
                    .padding(.horizontal, 20)
                    .padding(.top, 14)
                    // What is below the screen's edge at half height can still be scrolled into sight.
                    .padding(.bottom, bottomInset + 24 + heights.large - heights.height(detent))
            }
            .scrollIndicators(.hidden)
            .scrollDisabled(detent == .compact)
        }
        .frame(height: heights.large + 40, alignment: .top)
        .frame(maxWidth: .infinity)
        .foregroundStyle(.white)
        .background(Color(red: 0.035, green: 0.1, blue: 0.1).opacity(0.96), in: shape)
        .overlay(alignment: .top) { shape.stroke(.white.opacity(0.08), lineWidth: 1) }
        .compositingGroup()
        .shadow(color: .black.opacity(0.35), radius: 18, y: -4)
        .offset(y: heights.large - shown + 40)
    }
}

/// Chips that wrap onto new lines.
struct FlowChips<T: Hashable>: View {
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

struct WrapLayout: Layout {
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
