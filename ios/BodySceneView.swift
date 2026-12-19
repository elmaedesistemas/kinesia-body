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
        case .back: "Back"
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

/// A new id turns the body again, even to the same side.
struct BodyLook: Equatable {
    var side: BodyViewAngle = .front
    var id = UUID()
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
    /// Pieces between the camera and a piece chosen by name: hidden, so a deep muscle is seen.
    var onUncover: (Set<String>) -> Void = { _ in }
    let onPick: (BodyPoint?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(pieces: pieces) }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView(frame: .zero)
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
        coordinator.paint(layer: layer, hidden: hidden, selected: selected, marks: marks)
        coordinator.place(marks)
        if coordinator.lastLook != look {
            let first = coordinator.lastLook == nil
            coordinator.lastLook = look
            // The first look waits for the view's size: it decides how far the camera stands.
            DispatchQueue.main.async { coordinator.turn(to: look.side, animated: !first) }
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

    final class Coordinator: NSObject {
        static let center = SCNVector3(0, 0.79, 0.09)
        private static let distance: Float = 3.75

        let scene = SCNScene()
        let camera = SCNNode()
        weak var view: SCNView?
        var onPick: ((BodyPoint?) -> Void)?
        var lastLook: BodyLook?
        var lastFocus: BodyFocus?

        private let pieces: [String: BodyPiece]
        private var nodes: [String: SCNNode] = [:]
        private var solid: [String: SCNMaterial] = [:]
        private let ghost = Coordinator.xray()
        private let markGroup = SCNNode()
        private var lastPaint: (BodyLayer, Set<String>, String?, [PainMark])?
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

        func turn(to side: BodyViewAngle, animated: Bool) {
            guard let view else { return }
            let size = view.bounds.size
            let aspect = size.height > 0 ? Float(size.width / size.height) : 0.6
            // A narrow screen needs more distance for the arms to fit.
            let fit = max(1, 0.5 / aspect)
            let target = SIMD3<Float>(Self.center.x, Self.center.y, Self.center.z)
            glide(target: target, to: target + side.direction * Self.distance * fit, animated: animated)
        }

        /// Goes to a piece and gives back the point of its surface the camera sees, and what covers it from there.
        func focus(on node: String) -> (BodyPoint, Set<String>)? {
            guard let piece = pieces[node] else { return nil }
            let middle = SIMD3<Float>(piece.center.x, piece.center.y, piece.center.z)
            // Seen from the side it sits on: front, back or out.
            var direction = SIMD3<Float>(middle.x * 1.2, 0, middle.z - Self.center.z)
            if simd_length(direction) < 0.0001 { direction = [0, 0, 1] }
            direction = simd_normalize(direction)
            let position = middle + direction * max(1, piece.size * 3)
            glide(target: middle, to: position, animated: true)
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
            camera.camera?.fieldOfView = 28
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

        func paint(layer: BodyLayer, hidden: Set<String>, selected: String?, marks: [PainMark]) {
            if let last = lastPaint, last.0 == layer, last.1 == hidden, last.2 == selected, last.3 == marks { return }
            lastPaint = (layer, hidden, selected, marks)
            var pain: [String: Int] = [:]
            for mark in marks { pain[mark.node] = max(pain[mark.node] ?? 0, mark.intensity) }
            for (name, node) in nodes {
                guard let own = BodyAnatomy.layer(of: name), let material = solid[name] else { continue }
                let xray = layer == .bone && own == .skin
                node.isHidden = !(xray || (!hidden.contains(name) && (own == layer || (layer == .muscle && own == .bone))))
                node.geometry?.materials = [xray ? ghost : material]
                node.categoryBitMask = !node.isHidden && !xray ? Self.touchable : Self.untouchable
                node.renderingOrder = xray ? 5 : 0
                if xray { continue }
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
                    return
                }
            }
            onPick?(nil)
        }

        // MARK: Colors

        private typealias RGB = (r: Double, g: Double, b: Double)
        private static let selectedRGB: RGB = (0.498, 0.914, 0.855) // #7fe9da

        /// Grey clay. Neighbouring muscles are slightly lighter or darker, so their edges can be told apart.
        private static func baseColor(_ node: String) -> UIColor {
            let parts = node.split(separator: ":").map(String.init)
            guard parts.count >= 2 else { return .gray }
            let layer = parts[0], key = parts[1]
            if key == "iliotibialTract" || key == "achillesTendon" { return UIColor(red: 0.769, green: 0.753, blue: 0.722, alpha: 1) }
            switch layer {
            case "bone": return UIColor(red: 0.812, green: 0.792, blue: 0.753, alpha: 1)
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

        /// The skin seen as glass while the bones are shown: only its edges glow.
        private static func xray() -> SCNMaterial {
            let material = SCNMaterial()
            material.lightingModel = .constant
            material.diffuse.contents = UIColor(red: 0.62, green: 0.72, blue: 0.76, alpha: 1)
            material.blendMode = .add
            material.writesToDepthBuffer = false
            material.isDoubleSided = true
            material.shaderModifiers = [
                .fragment: """
                float rim = 1.0 - abs(dot(normalize(_surface.normal), normalize(_surface.view)));
                float alpha = 0.05 + 0.42 * pow(rim, 2.4);
                _output.color = float4(0.62 * alpha, 0.72 * alpha, 0.76 * alpha, alpha);
                """,
            ]
            return material
        }
    }
}
