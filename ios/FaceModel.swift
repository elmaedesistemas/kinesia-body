//
//  FaceModel.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The 3D face: reads face.kface (the ICT-FaceKit head and its movements, with Z-Anatomy's face muscles, nerves
//  and bones tied to the skin) and faceAnatomy.json (what each piece is and does, in English and Spanish).
//  Plain data and SceneKit geometry, no drawing.
//

import Foundation
import SceneKit

nonisolated enum FaceLayer: String, CaseIterable, Identifiable {
    case skin, muscle, nerve, bone
    var id: Self { self }
}

/// What a piece of the face is and does, in the phone's language.
nonisolated struct FacePieceInfo: Identifiable {
    let id: String
    let layer: FaceLayer
    let name: String
    let action: String
    /// What happens when it fails (branches of the facial nerve).
    let weak: String?
    /// The nerve, or branch of the facial nerve, that moves it (muscles).
    let nerve: String?
    /// A ligament, disc or the jaw joint's capsule, drawn with the bones.
    var joint = false
}

/// On the main actor: the texts follow the language chosen in Profile.
enum FaceAnatomy {
    private struct File: Decodable {
        struct Text: Decodable { let name: String; let action: String; let weak: String? }
        struct Piece: Decodable { let layer: String; let nerve: String?; let joint: Bool?; let en: Text; let es: Text }
        struct Movement: Decodable { let muscles: [String]; let nerves: [String] }
        let pieces: [String: Piece]
        let movements: [String: Movement]
    }

    private static let file: File? = {
        guard let url = Bundle.main.url(forResource: "faceAnatomy", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(File.self, from: data)
    }()

    private static var spanish: Bool { AppLanguage.current.resolvedCode == "es" }

    static func info(_ id: String) -> FacePieceInfo? {
        guard let piece = file?.pieces[id], let layer = FaceLayer(rawValue: piece.layer) else { return nil }
        let text = spanish ? piece.es : piece.en
        return FacePieceInfo(id: id, layer: layer, name: text.name, action: text.action, weak: text.weak, nerve: piece.nerve,
                             joint: piece.joint ?? false)
    }

    /// A ligament, disc or the jaw joint's capsule.
    static func isJoint(_ id: String) -> Bool { file?.pieces[id]?.joint ?? false }

    static func layer(of id: String) -> FaceLayer? { file?.pieces[id].flatMap { FaceLayer(rawValue: $0.layer) } }

    /// Every piece of a layer, by name.
    static func pieces(in layer: FaceLayer) -> [FacePieceInfo] {
        (file?.pieces.keys.compactMap(info) ?? []).filter { $0.layer == layer }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    /// The muscles that do most of a movement, or the branches that carry its order.
    static func working(_ movement: String, in layer: FaceLayer) -> [String] {
        guard let m = file?.movements[movement] else { return [] }
        return layer == .muscle ? m.muscles : layer == .nerve ? m.nerves : []
    }

    /// The muscles a branch moves.
    static func moved(by nerve: String) -> [String] {
        (file?.pieces.filter { $0.value.nerve == nerve }.map(\.key) ?? []).sorted()
    }

    /// The movements a muscle or branch works in.
    static func movements(using id: String) -> [String] {
        (file?.movements.filter { $0.value.muscles.contains(id) || $0.value.nerves.contains(id) }.map(\.key) ?? []).sorted()
    }
}

/// One side of a movement: how each point of a piece moves when that side does all of it.
nonisolated struct FaceMove: Hashable {
    let movement: String
    let side: String
}

/// A piece of the face file, ready to draw: the head (with its parts), the brows, a muscle, a nerve or a bone.
nonisolated final class FaceGroup: @unchecked Sendable {
    let id: String
    let layer: FaceLayer
    let side: String?
    /// Points at rest, in cm. x > 0 is the person's left; they look at +z.
    let points: [SIMD3<Float>]
    let triangles: [UInt16]
    /// The head's parts (skin, inner, gums, teeth, eyes): first triangle and how many.
    let parts: [String: (start: Int, count: Int)]
    /// How the points move in each side of each movement: which points, and by how much (cm).
    let moves: [FaceMove: (index: [UInt16], by: [SIMD3<Float>])]

    /// The name of its node in the scene: "zygomaticusMajor:left", or "mandible".
    var node: String { side.map { "\(id):\($0)" } ?? id }

    init(id: String, layer: FaceLayer, side: String?, points: [SIMD3<Float>], triangles: [UInt16],
         parts: [String: (start: Int, count: Int)], moves: [FaceMove: (index: [UInt16], by: [SIMD3<Float>])]) {
        self.id = id
        self.layer = layer
        self.side = side
        self.points = points
        self.triangles = triangles
        self.parts = parts
        self.moves = moves
    }

    /// Smooth normals, from the triangles around each point.
    func normals(for positions: [SIMD3<Float>]? = nil) -> [SIMD3<Float>] {
        let p = positions ?? points
        var n = [SIMD3<Float>](repeating: .zero, count: p.count)
        var t = 0
        while t + 2 < triangles.count {
            let a = Int(triangles[t]), b = Int(triangles[t + 1]), c = Int(triangles[t + 2])
            let face = simd_cross(p[b] - p[a], p[c] - p[a])
            n[a] += face; n[b] += face; n[c] += face
            t += 3
        }
        return n.map { simd_length($0) > 0 ? simd_normalize($0) : [0, 0, 1] }
    }

    /// The whole offset of every point in one side of a movement (zero where it doesn't move).
    func offsets(_ move: FaceMove) -> [SIMD3<Float>]? {
        guard let (index, by) = moves[move] else { return nil }
        var all = [SIMD3<Float>](repeating: .zero, count: points.count)
        for (k, i) in index.enumerated() { all[Int(i)] = by[k] }
        return all
    }
}

nonisolated enum FaceModel {
    enum Failure: Error { case missing, damaged }

    private struct Header: Decodable {
        struct Move: Decodable { let movement: String; let side: String; let count: Int }
        struct Group: Decodable {
            let id: String
            let layer: String
            let side: String?
            let points: Int
            let triangles: Int
            let moves: [Move]
            let parts: [String: [Int]]?
        }
        let unit: Float
        let groups: [Group]
    }

    /// Reads the face from the app's bundle. Some 6 MB: call it away from the main thread.
    static func load() throws -> [FaceGroup] {
        guard let url = Bundle.main.url(forResource: "face", withExtension: "kface") else { throw Failure.missing }
        return try read(Data(contentsOf: url, options: .mappedIfSafe))
    }

    static func read(_ data: Data) throws -> [FaceGroup] {
        try data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) -> [FaceGroup] in
            guard raw.count > 8, raw.loadUnaligned(as: UInt32.self) == 0x3143_464B else { throw Failure.damaged } // "KFC1"
            let length = Int(UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: 4, as: UInt32.self)))
            guard 8 + length <= raw.count else { throw Failure.damaged }
            let header = try JSONDecoder().decode(Header.self, from: Data(raw[8..<(8 + length)]))
            var at = 8 + length
            func take<T: FixedWidthInteger>(_ count: Int, _ type: T.Type) throws -> [T] {
                let size = count * MemoryLayout<T>.size
                guard at + size <= raw.count else { throw Failure.damaged }
                let values = (0..<count).map { T(littleEndian: raw.loadUnaligned(fromByteOffset: at + $0 * MemoryLayout<T>.size, as: T.self)) }
                at += size
                at += (4 - at % 4) % 4
                return values
            }
            func vectors(_ count: Int) throws -> [SIMD3<Float>] {
                let flat = try take(count * 3, Int16.self)
                return (0..<count).map { SIMD3(Float(flat[$0 * 3]), Float(flat[$0 * 3 + 1]), Float(flat[$0 * 3 + 2])) / header.unit }
            }
            return try header.groups.map { g in
                let points = try vectors(g.points)
                let triangles = try take(g.triangles * 3, UInt16.self)
                var moves: [FaceMove: (index: [UInt16], by: [SIMD3<Float>])] = [:]
                for m in g.moves {
                    let index = try take(m.count, UInt16.self)
                    moves[FaceMove(movement: m.movement, side: m.side)] = (index, try vectors(m.count))
                }
                var parts: [String: (start: Int, count: Int)] = [:]
                for (name, range) in g.parts ?? [:] where range.count == 2 { parts[name] = (range[0], range[1]) }
                return FaceGroup(id: g.id, layer: FaceLayer(rawValue: g.layer) ?? .skin, side: g.side, points: points,
                                 triangles: triangles, parts: parts, moves: moves)
            }
        }
    }
}

extension SCNGeometrySource {
    /// Three floats per point.
    nonisolated static func floats(_ values: [SIMD3<Float>], semantic: SCNGeometrySource.Semantic) -> SCNGeometrySource {
        var flat = [Float]()
        flat.reserveCapacity(values.count * 3)
        for v in values { flat.append(v.x); flat.append(v.y); flat.append(v.z) }
        let data = flat.withUnsafeBufferPointer { Data(buffer: $0) }
        return SCNGeometrySource(data: data, semantic: semantic, vectorCount: values.count, usesFloatComponents: true,
                                 componentsPerVector: 3, bytesPerComponent: MemoryLayout<Float>.size, dataOffset: 0,
                                 dataStride: MemoryLayout<Float>.size * 3)
    }
}

extension SCNGeometryElement {
    /// Triangles from 16-bit indices.
    nonisolated static func triangles(_ indices: ArraySlice<UInt16>) -> SCNGeometryElement {
        let data = Array(indices).withUnsafeBufferPointer { Data(buffer: $0) }
        return SCNGeometryElement(data: data, primitiveType: .triangles, primitiveCount: indices.count / 3,
                                  bytesPerIndex: MemoryLayout<UInt16>.size)
    }
}
