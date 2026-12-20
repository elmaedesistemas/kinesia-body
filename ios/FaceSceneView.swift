//
//  FaceSceneView.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The 3D face in SceneKit: it does the chosen movement with each side as far as the test measured, and opens
//  the layers under the skin (muscles, nerves, bones), which move with it. Turn it with one finger, zoom with two,
//  tap a piece to know what it is.
//

import SceneKit
import SwiftUI
import UIKit

enum FaceViewAngle: CaseIterable, Identifiable {
    case front, right, left
    var id: Self { self }

    var label: LocalizedStringKey {
        switch self {
        case .front: "Front"
        case .right: "Right"
        case .left: "Left"
        }
    }

    /// From where the camera looks: the person's right is on the -x side.
    fileprivate var direction: SIMD3<Float> {
        switch self {
        case .front: [0, 0, 1]
        case .right: [-0.94, 0, 0.34]
        case .left: [0.94, 0, 0.34]
        }
    }
}

/// A new id frames the whole face again, even from the same side.
struct FaceLook: Equatable {
    var side: FaceViewAngle = .front
    var id = UUID()
}

/// The movement to do and how far each side goes, 0 to 1. A new id does it again.
struct FacePlay: Equatable {
    var movement: String
    var left: Double
    var right: Double
    var id = UUID()
}

/// A piece of the face: "zygomaticusMajor" on the "left", or the "mandible".
struct FacePick: Hashable {
    let id: String
    let side: String?
}

struct FaceSceneView: UIViewRepresentable {
    let groups: [FaceGroup]
    let layer: FaceLayer
    let selected: FacePick?
    /// The selected piece alone in its layer, the bones as glass around it, so a deep one can be seen whole.
    var isolated = false
    /// The pieces that do the movement, painted by how far their side went.
    let working: Set<String>
    /// Whether there is a result to paint them with; without one they are only marked.
    let measured: Bool
    let play: FacePlay
    let look: FaceLook
    var insets = BodyInsets()
    let onPick: (FacePick?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(groups: groups) }

    func makeUIView(context: Context) -> SCNView {
        let view = BodySceneView.StageView(frame: .zero)
        view.onResize = { [weak coordinator = context.coordinator] in coordinator?.resized() }
        view.scene = context.coordinator.scene
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        view.pointOfView = context.coordinator.camera
        view.allowsCameraControl = true
        view.defaultCameraController.interactionMode = .orbitTurntable
        view.defaultCameraController.target = Coordinator.center
        view.defaultCameraController.minimumVerticalAngle = -60
        view.defaultCameraController.maximumVerticalAngle = 60
        view.cameraControlConfiguration.autoSwitchToFreeCamera = false
        view.cameraControlConfiguration.allowsTranslation = true
        view.cameraControlConfiguration.rotationSensitivity = 0.9
        view.accessibilityLabel = String(localized: "3D face. You can also choose the pieces in the list.")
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
        coordinator.paint(layer: layer, selected: selected, isolated: isolated, working: working, measured: measured, play: play)
        if coordinator.lastSelected != selected {
            coordinator.lastSelected = selected
            // To the piece chosen, or back to the whole face when it is let go.
            if let selected { coordinator.approach(selected) } else if coordinator.isClose { coordinator.turn(to: look.side, animated: true) }
        }
        if coordinator.lastPlay != play {
            coordinator.lastPlay = play
            coordinator.perform(play)
        }
        if coordinator.lastLook != look {
            let first = coordinator.lastLook == nil
            coordinator.lastLook = look
            // The first look waits for the view's size (StageView calls back): it decides how far the camera stands.
            if !first { coordinator.turn(to: look.side, animated: true) }
        }
    }

    final class Coordinator: NSObject {
        /// The middle of the head and neck, in cm.
        static let center = SCNVector3(0, 0.5, 1)
        private static let fieldOfView: Float = 28
        /// From the base of the neck to the top of the head, and ear to ear, plus a little air.
        private static let frameHeight: Float = 30
        private static let frameWidth: Float = 27

        let scene = SCNScene()
        let camera = SCNNode()
        weak var view: SCNView?
        var onPick: ((FacePick?) -> Void)?
        var insets = BodyInsets()
        var lastLook: FaceLook?
        var lastPlay: FacePlay?
        var lastSelected: FacePick?
        /// The camera went close to a piece: a new size doesn't pull it back.
        private(set) var isClose = false

        private struct Drawn {
            let group: FaceGroup
            let node: SCNNode
            let material: SCNMaterial
            /// Nerves only: the same nerve drawn faintly over everything, so a branch under a muscle is still seen.
            var through: SCNMaterial? = nil
        }
        private var drawn: [Drawn] = []
        private var head: SCNNode?
        private var headMaterials: [String: SCNMaterial] = [:]
        private let ghost = Coordinator.xray()
        private let gone = Coordinator.invisible()
        private var prepared: String?
        private var lastPaint: (FaceLayer, FacePick?, Bool, Set<String>, Bool, Double, Double)?

        private static let touchable = 2
        private static let untouchable = 1
        /// The order of the head's parts: the skin last, so the glass of the other layers is drawn over the rest.
        private static let headParts = ["eyes", "teeth", "gums", "inner", "skin"]

        init(groups: [FaceGroup]) {
            super.init()
            setUpCamera()
            let face = SCNNode()
            for group in groups {
                if group.id == "head" {
                    let node = makeHead(group)
                    face.addChildNode(node)
                    head = node
                    continue
                }
                let material = SCNMaterial()
                material.lightingModel = .physicallyBased
                material.roughness.contents = group.layer == .nerve ? 0.38 : group.layer == .bone ? 0.7 : 0.55
                material.metalness.contents = 0.0
                material.isDoubleSided = true
                material.diffuse.contents = Self.color(Self.base(group))
                let geometry = SCNGeometry(sources: [.floats(group.points, semantic: .vertex), .floats(group.normals(), semantic: .normal)],
                                           elements: [.triangles(group.triangles[...])])
                geometry.materials = [material]
                let node = SCNNode(geometry: geometry)
                node.name = group.node
                face.addChildNode(node)
                var through: SCNMaterial?
                if group.layer == .nerve {
                    let faint = SCNMaterial()
                    faint.lightingModel = .constant
                    faint.transparency = 0.38
                    faint.readsFromDepthBuffer = false
                    faint.writesToDepthBuffer = false
                    let copy = SCNNode(geometry: SCNGeometry(sources: geometry.sources, elements: geometry.elements))
                    copy.geometry?.materials = [faint]
                    copy.renderingOrder = 20
                    copy.categoryBitMask = Self.untouchable
                    node.addChildNode(copy)
                    through = faint
                }
                drawn.append(Drawn(group: group, node: node, material: material, through: through))
            }
            scene.rootNode.addChildNode(face)
        }

        /// The head is one piece with five parts, so it moves as one: eyes, teeth, gums, mouth and skin.
        private func makeHead(_ group: FaceGroup) -> SCNNode {
            var elements: [SCNGeometryElement] = []
            var materials: [SCNMaterial] = []
            for part in Self.headParts {
                guard let (start, count) = group.parts[part] else { continue }
                elements.append(.triangles(group.triangles[(start * 3)..<((start + count) * 3)]))
                let material = SCNMaterial()
                material.lightingModel = .physicallyBased
                material.metalness.contents = 0.0
                material.roughness.contents = part == "teeth" ? 0.35 : part == "eyes" ? 0.2 : 0.55
                material.diffuse.contents = UIColor(red: Self.headColor(part).r, green: Self.headColor(part).g, blue: Self.headColor(part).b, alpha: 1)
                headMaterials[part] = material
                materials.append(material)
            }
            let geometry = SCNGeometry(sources: [.floats(group.points, semantic: .vertex), .floats(group.normals(), semantic: .normal),
                                                 Self.eyeColors(group)], elements: elements)
            geometry.materials = materials
            let node = SCNNode(geometry: geometry)
            node.name = group.node
            drawn.append(Drawn(group: group, node: node, material: materials.last ?? SCNMaterial()))
            return node
        }

        private func setUpCamera() {
            let lens = SCNCamera()
            lens.fieldOfView = CGFloat(Self.fieldOfView)
            lens.zNear = 1
            lens.zFar = 600
            lens.wantsHDR = false
            camera.camera = lens
            camera.position = SCNVector3(0, 0.5, 70)
            scene.rootNode.addChildNode(camera)

            let ambient = SCNNode()
            ambient.light = SCNLight()
            ambient.light?.type = .ambient
            ambient.light?.color = UIColor(red: 0.87, green: 0.91, blue: 0.92, alpha: 1)
            ambient.light?.intensity = 280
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
            lamp(UIColor(red: 1, green: 0.96, blue: 0.93, alpha: 1), 2.4, [-2.6, 2.6, -0.6])
            lamp(UIColor(red: 0.62, green: 0.77, blue: 0.84, alpha: 1), 2.4, [3.4, 1.2, -7])
            lamp(UIColor(red: 0.56, green: 0.84, blue: 0.80, alpha: 1), 1.4, [-3.6, 0.2, -7])
        }

        // MARK: Camera

        func resized() { if !isClose { turn(to: lastLook?.side ?? .front, animated: false) } }

        /// The whole face, as large as the free space allows.
        func turn(to side: FaceViewAngle, animated: Bool) {
            guard let view, view.bounds.width > 1, view.bounds.height > 1 else { return }
            isClose = false
            let height = Float(view.bounds.height)
            let free = max(0.3, (height - Float(insets.top + insets.compact)) / height)
            let aspect = Float(view.bounds.width) / height
            let half = tan(Self.fieldOfView / 2 * .pi / 180)
            let distance = max(Self.frameHeight / 2 / (half * free), Self.frameWidth / 2 / (half * aspect))
            // A free space lower than the middle of the view (tall top bar): the camera looks above the face.
            let offset = Float((insets.top - insets.compact) / 2 / (view.bounds.height / 2)) * half * distance
            let target = SIMD3<Float>(Self.center.x, Self.center.y, Self.center.z) + [0, offset, 0]
            glide(target: target, to: target + simd_normalize(side.direction) * distance, animated: animated)
        }

        /// Goes to a piece (both sides when no side is chosen): seen from where it sits, close, and above the panel.
        func approach(_ pick: FacePick) {
            guard let view, view.bounds.height > 1 else { return }
            let parts = drawn.filter { $0.group.id == pick.id && (pick.side == nil || $0.group.side == pick.side) }
            var low = SIMD3<Float>(repeating: .greatestFiniteMagnitude), high = -low
            for part in parts { for p in part.group.points { low = simd_min(low, p); high = simd_max(high, p) } }
            guard low.x <= high.x else { return }
            let middle = (low + high) / 2
            let size = simd_length(high - low)
            // Out to the side for what lies on the cheek or the temple, from the front for what is in the middle.
            var direction = SIMD3<Float>(middle.x / 6, 0.08, 1)
            if middle.z < 0 { direction.z = 0.35 }
            direction = simd_normalize(direction)
            let half = tan(Self.fieldOfView / 2 * .pi / 180)
            let distance = min(70, max(24, size * 2.2))
            let offset = Float((insets.top - insets.medium) / 2 / (view.bounds.height / 2)) * half * distance
            let target = middle + [0, offset, 0]
            isClose = true
            glide(target: target, to: target + direction * distance, animated: true)
        }

        private func glide(target: SIMD3<Float>, to position: SIMD3<Float>, animated: Bool) {
            view?.defaultCameraController.target = SCNVector3(target.x, target.y, target.z)
            camera.camera?.fieldOfView = CGFloat(Self.fieldOfView)
            SCNTransaction.begin()
            SCNTransaction.animationDuration = animated ? 0.9 : 0
            SCNTransaction.animationTimingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            camera.simdPosition = position
            let front = simd_normalize(target - position)
            let right = simd_normalize(simd_cross(front, [0, 1, 0]))
            camera.simdOrientation = simd_quatf(simd_float3x3(columns: (right, simd_cross(right, front), -front)))
            SCNTransaction.commit()
        }

        // MARK: Movement

        /// One go of the movement, in seconds: there, hold, back, rest. Three times, then it stays done.
        private static let beat: [Double] = [0.75, 0.9, 0.65, 0.35]
        private static let times = 3

        func perform(_ play: FacePlay) {
            if prepared != play.movement { prepare(play.movement) }
            let cycle = Self.beat.reduce(0, +)
            let total = cycle * Double(Self.times) + Self.beat[0]
            var keyTimes: [NSNumber] = []
            var shape: [Double] = []
            var t = 0.0
            for _ in 0..<Self.times {
                for (k, step) in [0.0, 1, 1, 0].enumerated() {
                    keyTimes.append(NSNumber(value: t / total)); shape.append(step)
                    t += Self.beat[k]
                }
            }
            keyTimes.append(NSNumber(value: t / total)); shape.append(0)
            keyTimes.append(1); shape.append(1)
            for item in drawn {
                guard let morpher = item.node.morpher else { continue }
                for (index, amount) in [play.left, play.right].enumerated() {
                    let key = "morpher.weights[\(index)]"
                    let animation = CAKeyframeAnimation(keyPath: key)
                    animation.values = shape.map { NSNumber(value: $0 * amount) }
                    animation.keyTimes = keyTimes
                    animation.duration = total
                    animation.calculationMode = .linear
                    animation.timingFunctions = Array(repeating: CAMediaTimingFunction(name: .easeInEaseOut), count: shape.count - 1)
                    item.node.removeAnimation(forKey: key)
                    morpher.setWeight(CGFloat(amount), forTargetAt: index)
                    item.node.addAnimation(SCNAnimation(caAnimation: animation), forKey: key)
                }
            }
        }

        /// Each piece that moves in this movement gets its two sides as targets it can blend in.
        private func prepare(_ movement: String) {
            prepared = movement
            for item in drawn {
                let group = item.group
                let left = group.offsets(FaceMove(movement: movement, side: "left"))
                let right = group.offsets(FaceMove(movement: movement, side: "right"))
                guard left != nil || right != nil, let base = item.node.geometry else {
                    item.node.morpher = nil
                    continue
                }
                let still = [SIMD3<Float>](repeating: .zero, count: group.points.count)
                let morpher = SCNMorpher()
                morpher.calculationMode = .additive
                morpher.targets = [left ?? still, right ?? still].map { offsets in
                    SCNGeometry(sources: [.floats(offsets, semantic: .vertex), .floats(still, semantic: .normal)], elements: base.elements)
                }
                item.node.morpher = morpher
            }
        }

        // MARK: Look

        func paint(layer: FaceLayer, selected: FacePick?, isolated: Bool, working: Set<String>, measured: Bool, play: FacePlay) {
            if let last = lastPaint, last.0 == layer, last.1 == selected, last.2 == isolated, last.3 == working, last.4 == measured,
               last.5 == play.left, last.6 == play.right { return }
            lastPaint = (layer, selected, isolated, working, measured, play.left, play.right)
            let alone = isolated && layer != .skin ? selected : nil
            for item in drawn where item.group.id != "head" {
                let group = item.group
                let own = group.layer
                let shown: Bool
                switch layer {
                case .skin: shown = group.id == "hair"
                case .muscle: shown = own == .muscle || own == .bone
                case .nerve: shown = own == .nerve || own == .muscle || own == .bone
                case .bone: shown = own == .bone
                }
                // Alone, the other pieces of the layer go (both sides of the one chosen stay when no side was picked).
                let other = alone.map { own == layer && !($0.id == group.id && ($0.side == nil || $0.side == group.side)) } ?? false
                item.node.isHidden = !shown || other
                // In the nerves layer the muscles stay as a dim map, out of the way of the finger; around an isolated
                // piece the bones turn to glass, so one inside the skull or behind the jaw shows.
                let dim = (layer == .nerve && own == .muscle) || (alone != nil && own == .bone && layer != .bone)
                // Bones answer a tap under the muscles too, not under the nerves: there a tap between nerves would reach them.
                let touchable = own == layer || (own == .bone && layer == .muscle && alone == nil)
                item.node.categoryBitMask = shown && !dim && group.id != "hair" && touchable ? Self.touchable : Self.untouchable
                guard shown else { continue }
                var color = Self.base(group)
                if dim { color = Self.mix(color, (0.05, 0.1, 0.1), 0.55) }
                // Each branch keeps its own color, as in the list; those that don't work in the movement fade.
                if own == .nerve, !working.isEmpty, !working.contains(group.id) { color = Self.mix(color, (0.1, 0.16, 0.16), 0.55) }
                if working.contains(group.id) && own == layer && (measured || own != .nerve) {
                    let share = group.side == "left" ? play.left : group.side == "right" ? play.right : 1
                    color = measured ? Self.shareColor(share) : Self.mix(color, Self.full, 0.55)
                }
                let chosen = selected?.id == group.id && (selected?.side == nil || selected?.side == group.side)
                // Alone it keeps its own color: whitened, it would be lost behind the glass bone.
                if chosen && alone == nil { color = Self.mix(color, (1, 1, 1), 0.6) }
                // What wasn't chosen steps back, so the eye goes to the piece.
                else if selected != nil && own == layer { color = Self.mix(color, (0.06, 0.12, 0.12), 0.5) }
                item.material.diffuse.contents = Self.color(color)
                // The muscles of the nerves layer are see-through, so the branches under them show.
                item.material.transparency = dim ? 0.42 : 1
                item.material.writesToDepthBuffer = !dim
                item.node.renderingOrder = dim ? 6 : 0
                if own == .nerve {
                    // Nerves glow a little in their own color, so they read against the dark muscles.
                    let glow = chosen ? 0.5 : 0.22
                    item.material.emission.contents = Self.color((color.r * glow, color.g * glow, color.b * glow))
                    item.through?.diffuse.contents = Self.color(color)
                } else {
                    item.material.emission.contents = chosen ? UIColor(white: 0.14, alpha: 1) : UIColor.black
                }
            }
            guard let head, let geometry = head.geometry else { return }
            let skin = layer == .skin
            geometry.materials = Self.headParts.compactMap { part -> SCNMaterial? in
                guard let own = headMaterials[part] else { return nil }
                switch part {
                case "skin": return skin ? own : ghost
                case "inner", "gums": return skin ? own : gone
                case "teeth": return layer == .nerve || skin || layer == .muscle ? own : gone
                // Alone, the eyeballs go: the eye's own muscles reach into them.
                case "eyes": return alone == nil ? own : gone
                default: return own
                }
            }
            head.renderingOrder = skin ? 0 : 5
            head.categoryBitMask = Self.untouchable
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
            // Nerves are thin: a fingertip a little beside one still takes it.
            let offsets: [CGPoint] = [.zero, CGPoint(x: -8, y: 0), CGPoint(x: 8, y: 0), CGPoint(x: 0, y: -8), CGPoint(x: 0, y: 8),
                                      CGPoint(x: -16, y: 0), CGPoint(x: 16, y: 0), CGPoint(x: 0, y: -16), CGPoint(x: 0, y: 16)]
            for offset in offsets {
                let point = CGPoint(x: at.x + offset.x, y: at.y + offset.y)
                if let hit = view.hitTest(point, options: options).first, let name = hit.node.name {
                    let parts = name.split(separator: ":").map(String.init)
                    onPick?(FacePick(id: parts[0], side: parts.count > 1 ? parts[1] : nil))
                    return
                }
            }
            onPick?(nil)
        }

        // MARK: Colors

        typealias RGB = (r: Double, g: Double, b: Double)
        /// The side that did the whole movement.
        private static let full: RGB = (0.247, 0.749, 0.682) // #3fbfae

        /// Green when the side did (almost) all of it, coral when it fell short: the same colors as the web.
        static func shareColor(_ share: Double) -> RGB {
            share >= 0.9 ? full : PainColor.rgb(Int((3 + (1 - share) * 7).rounded()))
        }

        private static func base(_ group: FaceGroup) -> RGB {
            switch group.layer {
            case .nerve: return nerveColor(group.id)
            // Ligaments, discs and the jaw joint's capsule in a pale shade of the app's teal, as on the body.
            case .bone: return FaceAnatomy.isJoint(group.id) ? (0.561, 0.780, 0.741) : (0.86, 0.82, 0.74)
            case .skin: return (0.2, 0.14, 0.1)
            case .muscle:
                // Neighbours slightly lighter or darker, so their edges can be told apart.
                let hash = group.id.unicodeScalars.reduce(7) { ($0 * 31 + Int($1.value)) % 997 }
                let shade = Double((hash % 7) - 3) * 0.025
                return (0.69 + shade, 0.29 + shade * 0.5, 0.26 + shade * 0.5)
            }
        }

        /// One color per branch of the facial nerve; the trigeminal, which only feels, in pale cream.
        static func nerveColor(_ id: String) -> RGB {
            switch id {
            case "facialTrunk": (0.96, 0.84, 0.43)
            case "temporal": (1.0, 0.70, 0.30)
            case "zygomatic": (1.0, 0.49, 0.71)
            case "buccal": (0.54, 0.71, 1.0)
            case "marginal": (0.76, 0.61, 1.0)
            case "cervical": (0.61, 0.89, 0.48)
            default: (0.91, 0.88, 0.78)
            }
        }

        private static func headColor(_ part: String) -> RGB {
            switch part {
            case "skin": (0.80, 0.63, 0.54)
            case "inner": (0.42, 0.16, 0.16)
            case "gums": (0.78, 0.42, 0.42)
            case "teeth": (0.93, 0.90, 0.84)
            default: (0.94, 0.94, 0.92)
            }
        }

        /// White everywhere but the eyes, where the iris and the pupil are painted around the point they look at.
        private static func eyeColors(_ group: FaceGroup) -> SCNGeometrySource {
            var colors = [SIMD3<Float>](repeating: [1, 1, 1], count: group.points.count)
            if let (start, count) = group.parts["eyes"] {
                let ids = Set(group.triangles[(start * 3)..<((start + count) * 3)].map(Int.init))
                for left in [true, false] {
                    let eye = ids.filter { (group.points[$0].x > 0) == left }
                    guard !eye.isEmpty else { continue }
                    let middle = eye.reduce(SIMD3<Float>.zero) { $0 + group.points[$1] } / Float(eye.count)
                    for i in eye {
                        let toward = simd_normalize(group.points[i] - middle).z
                        colors[i] = toward > 0.985 ? [0.05, 0.04, 0.04] : toward > 0.93 ? [0.33, 0.22, 0.14] : [1, 1, 1]
                    }
                }
            }
            return .floats(colors, semantic: .color)
        }

        private static func mix(_ a: RGB, _ b: RGB, _ t: Double) -> RGB {
            (a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t)
        }

        private static func color(_ c: RGB) -> UIColor { UIColor(red: c.r, green: c.g, blue: c.b, alpha: 1) }

        /// The skin seen as glass while the layers below are shown: only its edges glow.
        private static func xray() -> SCNMaterial {
            let material = SCNMaterial()
            material.lightingModel = .constant
            material.diffuse.contents = UIColor(red: 0.62, green: 0.72, blue: 0.76, alpha: 1)
            material.blendMode = .add
            material.writesToDepthBuffer = false
            material.isDoubleSided = false
            material.shaderModifiers = [
                .fragment: """
                float rim = 1.0 - abs(dot(normalize(_surface.normal), normalize(_surface.view)));
                float alpha = 0.04 + 0.4 * pow(rim, 2.4);
                _output.color = float4(0.62 * alpha, 0.72 * alpha, 0.76 * alpha, alpha);
                """,
            ]
            return material
        }

        /// For the parts of the head that are not drawn in a layer.
        private static func invisible() -> SCNMaterial {
            let material = SCNMaterial()
            material.colorBufferWriteMask = []
            material.writesToDepthBuffer = false
            material.readsFromDepthBuffer = false
            return material
        }
    }
}
