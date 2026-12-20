//
//  BodySceneView.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The 3D body in SceneKit: turn it with one finger, zoom with two, tap a piece to know what it is. The same
//  studio as the web's BodyViewer (grey clay, lights that travel with the camera, pain marks that show
//  through the body), drawn natively.
//

import SceneKit
import SwiftUI
import UIKit

struct BodyPoint: Equatable {
    let node: String
    let x: Double
    let y: Double
    let z: Double
}

enum BodyViewAngle: CaseIterable, Identifiable {
    case front, back, right, left
    var id: Self { self }

    var label: LocalizedStringKey {
        switch self {
        case .front: "Front"
        case .back: "Back view"
        case .right: "Right"
        case .left: "Left"
        }
    }

    /// From where the camera looks: the patient's right is on the -x side.
    fileprivate var direction: SIMD3<Float> {
        switch self {
        case .front: [0, 0, 1]
        case .back: [0, 0, -1]
        case .right: [-1, 0, 0]
        case .left: [1, 0, 0]
        }
    }
}

/// Layers of muscles taken off from the outside in, to reach the deep ones; or the fascia and bursae over them.
/// Same as the web's `PEELS`.
enum BodyPeel: CaseIterable, Identifiable {
    case fascia, all, middle, deep
    var id: Self { self }

    var label: LocalizedStringKey {
        switch self {
        case .fascia: "With fascia"
        case .all: "All muscles"
        case .middle: "Without superficial"
        case .deep: "Deep only"
        }
    }

    /// Muscles at this depth or shallower are taken off (fascia and bursae are 0).
    var depth: Int {
        switch self {
        case .fascia: -1
        case .all: 0
        case .middle: 1
        case .deep: 2
        }
    }
}

/// A new id shows the whole body again, even from the same side. No side: from where the camera is now.
struct BodyLook: Equatable {
    var side: BodyViewAngle? = .front
    var id = UUID()
}

/// What covers the body on screen, in points: the buttons at the top and the panel at the bottom, small (when
/// the whole body is shown) and medium (when a piece is open). The camera frames the body in what is left.
struct BodyInsets: Equatable {
    var top: CGFloat = 0
    var compact: CGFloat = 0
    var medium: CGFloat = 0
}

/// A piece chosen from the list: the camera goes to it.
struct BodyFocus: Equatable {
    let node: String
    var id = UUID()
}

struct BodySceneView: UIViewRepresentable {
    let pieces: [BodyPiece]
    let layer: BodyLayer
    let hidden: Set<String>
    let selected: String?
    let marks: [PainMark]
    let look: BodyLook
    let focus: BodyFocus?
    var insets = BodyInsets()
    /// Muscle layers taken off from the outside in (`BodyPeel.depth`).
    var peel = 0
    /// A muscle shown alone: the other muscles turn into a faint outline and the skin goes.
    var isolated: String?
    /// Pieces between the camera and a piece chosen by name: hidden, so a deep muscle is seen.
    var onUncover: (Set<String>) -> Void = { _ in }
    let onPick: (BodyPoint?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(pieces: pieces) }

    func makeUIView(context: Context) -> SCNView {
        let view = StageView(frame: .zero)
        view.onResize = { [weak coordinator = context.coordinator] in coordinator?.resized() }
        view.scene = context.coordinator.scene
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        view.pointOfView = context.coordinator.camera
        view.allowsCameraControl = true
        view.defaultCameraController.interactionMode = .orbitTurntable
        view.defaultCameraController.target = Coordinator.center
        view.defaultCameraController.minimumVerticalAngle = -80
        view.defaultCameraController.maximumVerticalAngle = 80
        view.cameraControlConfiguration.autoSwitchToFreeCamera = false
        view.cameraControlConfiguration.allowsTranslation = true
        view.cameraControlConfiguration.rotationSensitivity = 0.9
        view.accessibilityLabel = String(localized: "3D body. You can also choose the place in the list.")
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tapped(_:)))
        view.addGestureRecognizer(tap)
        context.coordinator.view = view
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        let coordinator = context.coordinator
        coordinator.onPick = onPick
        if coordinator.insets != insets {
            coordinator.insets = insets
            coordinator.resized()
        }
        coordinator.paint(layer: layer, hidden: hidden, selected: selected, marks: marks, peel: peel, isolated: isolated)
        coordinator.place(marks)
        if coordinator.lastLook != look {
            let first = coordinator.lastLook == nil
            coordinator.lastLook = look
            // The first look waits for the view's size (StageView calls back): it decides how far the camera stands.
            if !first { coordinator.turn(to: look.side, animated: true) }
        }
        if let focus, coordinator.lastFocus != focus {
            coordinator.lastFocus = focus
            // A frame later: a layer that just changed must be drawn before the line can find what covers the piece.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
                guard let (point, covering) = coordinator.focus(on: focus.node) else { return }
                if !covering.isEmpty { onUncover(covering) }
                onPick(point)
            }
        }
    }

    /// Tells when its size changes, so the whole body is framed for the space it really has.
    final class StageView: SCNView {
        var onResize: (() -> Void)?
        private var lastSize: CGSize = .zero

        override func layoutSubviews() {
            super.layoutSubviews()
            guard bounds.size != lastSize, bounds.width > 1, bounds.height > 1 else { return }
            lastSize = bounds.size
            onResize?()
        }
    }

    final class Coordinator: NSObject {
        static let center = SCNVector3(0, 0.79, 0.09)
        private static let fieldOfView: Float = 28
        /// The body is 1.72 m tall and 0.66 m wide with the arms, plus a little air.
        private static let frameHeight: Float = 1.72 * 1.1
        private static let frameWidth: Float = 0.66 * 1.2
        /// The camera went close to a piece: a new size doesn't pull it back.
        private var isClose = false

        let scene = SCNScene()
        let camera = SCNNode()
        weak var view: SCNView?
        var onPick: ((BodyPoint?) -> Void)?
        var insets = BodyInsets()
        var lastLook: BodyLook?
        var lastFocus: BodyFocus?

        private let pieces: [String: BodyPiece]
        private var nodes: [String: SCNNode] = [:]
        private var solid: [String: SCNMaterial] = [:]
        private let ghost = Coordinator.xray()
        /// The other muscles around an isolated one: fainter than the skin's x-ray, so the chosen one stands out.
        private let faint = Coordinator.xray(strength: 0.45)
        private let markGroup = SCNNode()
        private var lastPaint: (BodyLayer, Set<String>, String?, [PainMark], Int, String?)?
        private var lastMarks: [PainMark]?

        private static let touchable = 2
        private static let untouchable = 1

        init(pieces list: [BodyPiece]) {
            pieces = Dictionary(list.map { ($0.node, $0) }, uniquingKeysWith: { a, _ in a })
            super.init()
            setUpCamera()
            let body = SCNNode()
            for piece in list {
                let material = SCNMaterial()
                material.lightingModel = .physicallyBased
                material.roughness.contents = 0.62
                material.metalness.contents = 0.0
                material.isDoubleSided = true
                material.diffuse.contents = Self.baseColor(piece.node)
                let geometry = piece.geometry.copy() as! SCNGeometry
                geometry.materials = [material]
                let node = SCNNode(geometry: geometry)
                node.name = piece.node
                body.addChildNode(node)
                nodes[piece.node] = node
                solid[piece.node] = material
            }
            scene.rootNode.addChildNode(body)
            scene.rootNode.addChildNode(markGroup)
        }

        private func setUpCamera() {
            let lens = SCNCamera()
            lens.fieldOfView = 28
            lens.zNear = 0.05
            lens.zFar = 20
            lens.wantsHDR = false
            camera.camera = lens
            camera.position = SCNVector3(0, 0.79, 3.84)
            scene.rootNode.addChildNode(camera)

            let ambient = SCNNode()
            ambient.light = SCNLight()
            ambient.light?.type = .ambient
            ambient.light?.color = UIColor(red: 0.87, green: 0.91, blue: 0.92, alpha: 1)
            ambient.light?.intensity = 260
            scene.rootNode.addChildNode(ambient)

            // The lights travel with the camera: one main light from above, and two behind that draw the silhouette.
            func lamp(_ color: UIColor, _ power: CGFloat, _ position: SIMD3<Float>) {
                let node = SCNNode()
                node.light = SCNLight()
                node.light?.type = .directional
                node.light?.color = color
                node.light?.intensity = power * 380
                node.simdPosition = position
                let toward = simd_normalize(SIMD3<Float>(0, 0, -4) - position)
                node.simdOrientation = simd_quatf(from: [0, 0, -1], to: toward)
                camera.addChildNode(node)
            }
            lamp(UIColor(red: 1, green: 0.96, blue: 0.93, alpha: 1), 2.5, [-2.6, 2.6, -0.6])
            lamp(UIColor(red: 0.62, green: 0.77, blue: 0.84, alpha: 1), 2.6, [3.4, 1.2, -7])
            lamp(UIColor(red: 0.56, green: 0.84, blue: 0.80, alpha: 1), 1.5, [-3.6, 0.2, -7])
        }

        // MARK: Camera

        func resized() {
            if !isClose { turn(to: lastLook?.side ?? .front, animated: false) }
        }

        /// The whole body, as large as the free space allows: from a side, or from where the camera is now.
        func turn(to side: BodyViewAngle?, animated: Bool) {
            guard let view, view.bounds.width > 1, view.bounds.height > 1 else { return }
            isClose = false
            let height = Float(view.bounds.height)
            let free = max(0.3, (height - Float(insets.top + insets.compact)) / height)
            let aspect = Float(view.bounds.width) / height
            let half = tan(Self.fieldOfView / 2 * .pi / 180)
            // Whichever is tighter: the height of the body in the free space, or its width on a narrow screen.
            let distance = max(Self.frameHeight / 2 / (half * free), Self.frameWidth / 2 / (half * aspect))
            let middle = SIMD3<Float>(Self.center.x, Self.center.y, Self.center.z)
            let previous = SIMD3<Float>(view.defaultCameraController.target.x, view.defaultCameraController.target.y,
                                        view.defaultCameraController.target.z)
            var direction = side?.direction ?? (camera.simdPosition - previous)
            direction.y = side == nil ? min(max(direction.y, -0.3), 0.3) : 0
            if simd_length(direction) < 0.001 { direction = [0, 0, 1] }
            let target = middle + [0, lift(distance: distance, bottom: insets.compact), 0]
            glide(target: target, to: target + simd_normalize(direction) * distance, animated: animated)
        }

        /// How far above a point the camera must look, so the point sits in the middle of the free space and not
        /// under the panel.
        private func lift(distance: Float, bottom: CGFloat) -> Float {
            guard let view, view.bounds.height > 1 else { return 0 }
            let height = view.bounds.height
            let offset = Float((insets.top - bottom) / 2 / (height / 2))
            // A free space lower than the middle of the view (tall top bar): the camera looks above the point.
            return offset * tan(Self.fieldOfView / 2 * .pi / 180) * distance
        }

        /// A piece just tapped: if the panel that opens would cover it, the body rises a little.
        private func reveal(_ point: SIMD3<Float>) {
            guard let view, view.bounds.height > 1 else { return }
            let height = view.bounds.height
            let projected = view.projectPoint(SCNVector3(point.x, point.y, point.z))
            let free = (insets.top + 40)...(height - insets.medium - 40)
            guard !free.contains(CGFloat(projected.y)) else { return }
            let wanted = insets.top + (height - insets.top - insets.medium) / 2
            let distance = simd_distance(camera.simdPosition, point)
            let shift = Float((CGFloat(projected.y) - wanted) / (height / 2)) * tan(Self.fieldOfView / 2 * .pi / 180) * distance
            let target = SIMD3<Float>(view.defaultCameraController.target.x, view.defaultCameraController.target.y,
                                      view.defaultCameraController.target.z) - [0, shift, 0]
            glide(target: target, to: camera.simdPosition - [0, shift, 0], animated: true)
        }

        /// Goes to a piece and gives back the point of its surface the camera sees, and what covers it from there.
        /// The camera goes to a piece: seen from the side it sits on, close enough to tell it apart, far enough to see
        /// where on the body it is, and above the panel. Gives back from where it looks.
        @discardableResult
        func approach(_ node: String) -> (position: SIMD3<Float>, direction: SIMD3<Float>, middle: SIMD3<Float>)? {
            guard let piece = pieces[node] else { return nil }
            let middle = SIMD3<Float>(piece.center.x, piece.center.y, piece.center.z)
            var direction = SIMD3<Float>(middle.x * 1.2, 0, middle.z - Self.center.z)
            if simd_length(direction) < 0.0001 { direction = [0, 0, 1] }
            direction = simd_normalize(direction)
            let distance = max(1.4, piece.size * 3)
            let target = middle + [0, lift(distance: distance, bottom: insets.medium), 0]
            let position = target + direction * distance
            isClose = true
            glide(target: target, to: position, animated: true)
            return (position, direction, middle)
        }

        func focus(on asked: String) -> (BodyPoint, Set<String>)? {
            let node = BodyAnatomy.resolve(asked)
            guard let piece = pieces[node], let (position, direction, middle) = approach(node) else { return nil }
            var best = middle
            var least = Float.greatestFiniteMagnitude
            for v in piece.vertices {
                let toPoint = v - position
                let along = simd_dot(toPoint, -direction)
                let offRay = simd_length_squared(toPoint - (-direction) * along)
                let score = offRay * 4 + simd_length_squared(toPoint) * 0.05
                if score < least { least = score; best = v }
            }
            // A deep muscle (vastus intermedius under rectus femoris) is covered from every side: what lies
            // between the camera and it is taken out of the way.
            let from = SCNVector3(position.x, position.y, position.z)
            let to = SCNVector3(middle.x, middle.y, middle.z)
            // Nearest first: everything the line crosses before it reaches the piece is in the way.
            let hits = scene.rootNode.hitTestWithSegment(from: from, to: to, options: [
                SCNHitTestOption.searchMode.rawValue: SCNHitTestSearchMode.all.rawValue,
                SCNHitTestOption.ignoreHiddenNodes.rawValue: true,
            ])
            var covering: Set<String> = []
            for hit in hits {
                guard let name = hit.node.name else { continue }
                if name == node { break }
                if BodyAnatomy.layer(of: name) != .skin { covering.insert(name) }
            }
            return (BodyPoint(node: node, x: Double(best.x), y: Double(best.y), z: Double(best.z)), covering)
        }

        private func glide(target: SIMD3<Float>, to position: SIMD3<Float>, animated: Bool) {
            view?.defaultCameraController.target = SCNVector3(target.x, target.y, target.z)
            // A pinch may have narrowed the lens: each new look starts from the same one.
            camera.camera?.fieldOfView = CGFloat(Self.fieldOfView)
            SCNTransaction.begin()
            SCNTransaction.animationDuration = animated ? 0.9 : 0
            SCNTransaction.animationTimingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            camera.simdPosition = position
            // By hand: simdLook(at:) loses the body when the camera turns exactly around (the Back view).
            let front = simd_normalize(target - position)
            let right = simd_normalize(simd_cross(front, [0, 1, 0]))
            camera.simdOrientation = simd_quatf(simd_float3x3(columns: (right, simd_cross(right, front), -front)))
            SCNTransaction.commit()
        }

        // MARK: Look

        func paint(layer: BodyLayer, hidden: Set<String>, selected: String?, marks: [PainMark], peel: Int, isolated: String?) {
            if let last = lastPaint, last.0 == layer, last.1 == hidden, last.2 == selected, last.3 == marks,
               last.4 == peel, last.5 == isolated { return }
            lastPaint = (layer, hidden, selected, marks, peel, isolated)
            // Marks and choices saved before 20/12/26 name pieces by older keys.
            let selected = selected.map(BodyAnatomy.resolve)
            var pain: [String: Int] = [:]
            for mark in marks {
                let piece = BodyAnatomy.resolve(mark.node)
                pain[piece] = max(pain[piece] ?? 0, mark.intensity)
            }
            let alone = isolated.map(BodyAnatomy.resolve).flatMap { nodes[$0] == nil ? nil : $0 }
            for (name, node) in nodes {
                guard let own = BodyAnatomy.layer(of: name), let material = solid[name] else { continue }
                // Glass: seen, never touched. `ghost` for the skin over the bones, `faint` for an outline.
                let glass: SCNMaterial?
                if let alone {
                    // The chosen piece stays solid, the others of its layer turn into an outline; the bones stay,
                    // except around a nerve, where they would hide it.
                    let kind = BodyAnatomy.layer(of: alone)
                    if name == alone {
                        node.isHidden = false; glass = nil
                    } else if own == kind {
                        node.isHidden = kind == .muscle && BodyAnatomy.depth(of: name) == 0; glass = faint
                    } else if own == .bone {
                        node.isHidden = false; glass = kind == .nerve ? faint : nil
                    } else {
                        node.isHidden = true; glass = nil
                    }
                } else if own == layer {
                    // Peeled muscle layers go (fascia and bursae unless asked for), except the piece chosen.
                    let peeled = own == .muscle && BodyAnatomy.depth(of: name) <= peel && name != selected
                    node.isHidden = hidden.contains(name) || peeled
                    glass = nil
                } else if own == .bone {
                    // Muscles and joints sit on the skeleton; nerves are seen through it (the brain inside the skull).
                    node.isHidden = layer == .skin || ((layer == .muscle || layer == .joint) && hidden.contains(name))
                    glass = layer == .nerve ? faint : nil
                } else {
                    node.isHidden = !(layer == .bone && own == .skin)
                    glass = node.isHidden ? nil : ghost
                }
                node.geometry?.materials = [glass ?? material]
                node.categoryBitMask = !node.isHidden && glass == nil ? Self.touchable : Self.untouchable
                node.renderingOrder = glass != nil ? 5 : 0
                if glass != nil { continue }
                var color = Self.rgb(Self.baseColor(name))
                // Skin zones are large: there only the point is colored, not the whole abdomen.
                if let intensity = pain[name], own != .skin { color = Self.mix(color, PainColor.rgb(intensity), 0.7) }
                if name == selected { color = Self.mix(color, Self.selectedRGB, 0.6) }
                material.diffuse.contents = UIColor(red: color.r, green: color.g, blue: color.b, alpha: 1)
                material.emission.contents = name == selected
                    ? UIColor(red: Self.selectedRGB.r * 0.12, green: Self.selectedRGB.g * 0.12, blue: Self.selectedRGB.b * 0.12, alpha: 1)
                    : UIColor.black
            }
        }

        func place(_ marks: [PainMark]) {
            guard lastMarks != marks else { return }
            lastMarks = marks
            markGroup.childNodes.forEach { $0.removeFromParentNode() }
            for mark in marks {
                let c = PainColor.rgb(mark.intensity)
                // Twice: solid where it is in sight, faint through the body so a mark behind is never missed.
                for through in [false, true] {
                    let sphere = SCNSphere(radius: CGFloat(0.012 + Double(mark.intensity) * 0.0014))
                    sphere.segmentCount = 20
                    let material = SCNMaterial()
                    material.lightingModel = .constant
                    material.diffuse.contents = UIColor(red: c.r, green: c.g, blue: c.b, alpha: 1)
                    material.transparency = through ? 0.28 : 0.85
                    material.readsFromDepthBuffer = !through
                    material.writesToDepthBuffer = false
                    sphere.materials = [material]
                    let dot = SCNNode(geometry: sphere)
                    dot.position = SCNVector3(Float(mark.x), Float(mark.y), Float(mark.z))
                    dot.categoryBitMask = 4
                    dot.renderingOrder = through ? 10 : 11
                    markGroup.addChildNode(dot)
                }
            }
        }

        // MARK: Taps

        @objc func tapped(_ gesture: UITapGestureRecognizer) {
            guard let view else { return }
            let at = gesture.location(in: view)
            let options: [SCNHitTestOption: Any] = [
                .searchMode: SCNHitTestSearchMode.closest.rawValue,
                .categoryBitMask: Self.touchable,
                .ignoreHiddenNodes: true,
            ]
            // A fingertip is wider than the gaps between muscles: if it falls in one, take what is right beside it.
            let offsets: [CGPoint] = [.zero, CGPoint(x: -8, y: 0), CGPoint(x: 8, y: 0), CGPoint(x: 0, y: -8),
                                      CGPoint(x: 0, y: 8), CGPoint(x: -14, y: 0), CGPoint(x: 14, y: 0)]
            for offset in offsets {
                let point = CGPoint(x: at.x + offset.x, y: at.y + offset.y)
                if let hit = view.hitTest(point, options: options).first, let name = hit.node.name {
                    let w = hit.worldCoordinates
                    onPick?(BodyPoint(node: name, x: Double(w.x), y: Double(w.y), z: Double(w.z)))
                    // The camera goes to what was tapped, so it is clear what the panel talks about.
                    if approach(name) == nil { reveal(SIMD3(w.x, w.y, w.z)) }
                    return
                }
            }
            onPick?(nil)
        }

        // MARK: Colors

        private typealias RGB = (r: Double, g: Double, b: Double)
        private static let selectedRGB: RGB = (0.498, 0.914, 0.855) // #7fe9da

        /// Grey clay; ligaments in a pale shade of the app's teal and nerves in gold, as on the web. Neighbouring
        /// muscles are slightly lighter or darker, so their edges can be told apart.
        private static func baseColor(_ node: String) -> UIColor {
            let parts = node.split(separator: ":").map(String.init)
            guard parts.count >= 2 else { return .gray }
            let layer = parts[0], key = parts[1]
            // Tendons, fascia and bursae are paler than the muscle around them.
            if layer == "muscle" && (key == "iliotibialTract" || key.lowercased().contains("tendon") || BodyAnatomy.depth(of: node) == 0) {
                return UIColor(red: 0.769, green: 0.753, blue: 0.722, alpha: 1)
            }
            switch layer {
            case "bone": return UIColor(red: 0.812, green: 0.792, blue: 0.753, alpha: 1)
            case "joint": return UIColor(red: 0.561, green: 0.780, blue: 0.741, alpha: 1) // #8fc7bd
            case "nerve": return UIColor(red: 0.847, green: 0.769, blue: 0.514, alpha: 1) // #d8c483
            case "muscle":
                let hash = key.unicodeScalars.reduce(7) { ($0 * 31 + Int($1.value)) % 997 }
                var h: CGFloat = 0, s: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
                UIColor(red: 0.639, green: 0.631, blue: 0.616, alpha: 1).getHue(&h, saturation: &s, brightness: &b, alpha: &a)
                return UIColor(hue: h, saturation: s, brightness: min(1, max(0, b + CGFloat((hash % 11) - 5) * 0.009)), alpha: 1)
            default: return UIColor(red: 0.659, green: 0.651, blue: 0.635, alpha: 1)
            }
        }

        private static func rgb(_ color: UIColor) -> RGB {
            var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
            color.getRed(&r, green: &g, blue: &b, alpha: &a)
            return (Double(r), Double(g), Double(b))
        }

        private static func mix(_ a: RGB, _ b: (r: Double, g: Double, b: Double), _ t: Double) -> RGB {
            (a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t)
        }

        /// The skin seen as glass while the bones are shown (or the muscles around an isolated one): only its edges glow.
        private static func xray(strength: Float = 1) -> SCNMaterial {
            let material = SCNMaterial()
            material.lightingModel = .constant
            material.diffuse.contents = UIColor(red: 0.62, green: 0.72, blue: 0.76, alpha: 1)
            material.blendMode = .add
            material.writesToDepthBuffer = false
            material.isDoubleSided = true
            material.shaderModifiers = [
                .fragment: """
                float rim = 1.0 - abs(dot(normalize(_surface.normal), normalize(_surface.view)));
                float alpha = (0.05 + 0.42 * pow(rim, 2.4)) * \(strength);
                _output.color = float4(0.62 * alpha, 0.72 * alpha, 0.76 * alpha, alpha);
                """,
            ]
            return material
        }
    }
}
