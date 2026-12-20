//
//  BodyModel.swift
//  Kinesia
//
//  Created by Deiby Mejia Ruiz on 19/12/26.
//
//  The 3D body of the pain map, drawn by the phone itself: Resources/Anatomy/body.kbody (exported from the
//  web's body.glb by kinesia-web/scripts/export-native-body.mjs) and what each piece is, in en and es
//  (anatomy.json, from kinesia-web/scripts/zanatomy). Since 20/12/26 the whole body but the skin is Z-Anatomy
//  (CC BY-SA 4.0): muscles, fascia, bones, ligaments, nerves and brain. Skin zones: BodyParts3D, © The Database
//  Center for Life Science, CC BY 4.0, modified. Marks saved before then name pieces by older keys: `resolve`.
//

import Foundation
import SceneKit

nonisolated enum BodyLayer: String, CaseIterable, Identifiable {
    case skin, muscle, joint, nerve, bone
    var id: Self { self }
}

/// What a piece is called, in the phone's language.
nonisolated struct BodyPieceInfo {
    let name: String
    let side: String?
    let action: String?

    var fullName: String { [name, side].compactMap { $0 }.joined(separator: ", ") }
}

nonisolated enum BodyAnatomy {
    private struct Entry: Decodable {
        struct Text: Decodable { let name: String; let side: String?; let action: String? }
        let en: Text
        let es: Text
        /// Muscles only: 0 fascia or bursa, 1 superficial, 2 middle, 3 deep.
        let depth: Int?
    }

    private struct File: Decodable {
        let pieces: [String: Entry]
        /// Old `<layer>:<key>` → the one that took its place, e.g. `muscle:biceps` → `muscle:longHeadOfBicepsBrachii`.
        let aliases: [String: String]
    }

    private static let file: File = {
        guard let url = Bundle.main.url(forResource: "anatomy", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let file = try? JSONDecoder().decode(File.self, from: data) else { return File(pieces: [:], aliases: [:]) }
        return file
    }()
    private static var entries: [String: Entry] { file.pieces }

    /// The piece a node names today: itself, or for a mark saved before 20/12/26 the piece that took its place.
    static func resolve(_ node: String) -> String {
        if entries[node] != nil { return node }
        let parts = node.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 3, let to = file.aliases["\(parts[0]):\(parts[1])"] else { return node }
        return "\(to):\(parts[2])"
    }

    private static var spanish: Bool { Locale.current.language.languageCode?.identifier == "es" }

    static func info(_ node: String) -> BodyPieceInfo? {
        guard let entry = entries[resolve(node)] else { return nil }
        let text = spanish ? entry.es : entry.en
        return BodyPieceInfo(name: text.name, side: text.side, action: text.action)
    }

    /// How deep a muscle lies, from the skin in: 1 superficial, 2 middle, 3 deep. 0 for fascia, bursae and anything
    /// that isn't a muscle.
    static func depth(of node: String) -> Int {
        let node = resolve(node)
        guard layer(of: node) == .muscle else { return 0 }
        return entries[node]?.depth ?? 1
    }

    static func layer(of node: String) -> BodyLayer? { BodyLayer(rawValue: String(node.split(separator: ":").first ?? "")) }

    /// Every piece, by name, for the list next to the body.
    static func pieces(in layer: BodyLayer) -> [(node: String, name: String)] {
        entries.keys
            .filter { Self.layer(of: $0) == layer }
            .compactMap { node in info(node).map { (node, $0.fullName) } }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }
}

/// One piece of the body, ready for SceneKit.
nonisolated struct BodyPiece {
    let node: String
    let layer: BodyLayer
    let geometry: SCNGeometry
    let center: SCNVector3
    let size: Float
    /// Its vertices in meters, to find the point of its surface the camera sees (`BodySceneView`).
    let vertices: [SIMD3<Float>]
}

nonisolated enum BodyModel {
    /// Read once and kept: 1,677 pieces, about 500,000 vertices.
    static let pieces: [BodyPiece] = load()

    private static func load() -> [BodyPiece] {
        guard let url = Bundle.main.url(forResource: "body", withExtension: "kbody"),
              let data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return [] }
        var reader = Reader(data: data)
        guard reader.string(4) == "KBD1" else { return [] }
        let count = Int(reader.u32())
        var pieces: [BodyPiece] = []
        pieces.reserveCapacity(count)
        for _ in 0..<count {
            let name = reader.string(Int(reader.u16()))
            let t = SIMD3<Float>(reader.f32(), reader.f32(), reader.f32())
            let scale = reader.f32()
            let vertexCount = Int(reader.u32())
            let indexCount = Int(reader.u32())
            var vertices = [SIMD3<Float>](repeating: .zero, count: vertexCount)
            for i in 0..<vertexCount {
                let q = SIMD3<Float>(Float(reader.i16()), Float(reader.i16()), Float(reader.i16())) / 32767
                vertices[i] = simd_max(q, SIMD3(repeating: -1)) * scale + t
            }
            var indices = [UInt16](repeating: 0, count: indexCount)
            for i in 0..<indexCount { indices[i] = reader.u16() }
            guard let layer = BodyAnatomy.layer(of: name) else { continue }
            pieces.append(piece(name, layer: layer, vertices: vertices, indices: indices))
        }
        return pieces
    }

    private static func piece(_ node: String, layer: BodyLayer, vertices: [SIMD3<Float>], indices: [UInt16]) -> BodyPiece {
        // Smooth normals, as three.js computes them for the web.
        var normals = [SIMD3<Float>](repeating: .zero, count: vertices.count)
        for f in stride(from: 0, to: indices.count - 2, by: 3) {
            let a = Int(indices[f]), b = Int(indices[f + 1]), c = Int(indices[f + 2])
            let n = simd_cross(vertices[b] - vertices[a], vertices[c] - vertices[a])
            normals[a] += n; normals[b] += n; normals[c] += n
        }
        for i in normals.indices {
            let length = simd_length(normals[i])
            normals[i] = length > 0 ? normals[i] / length : SIMD3(0, 1, 0)
        }
        let positionSource = SCNGeometrySource(vertices: vertices.map { SCNVector3($0.x, $0.y, $0.z) })
        let normalSource = SCNGeometrySource(normals: normals.map { SCNVector3($0.x, $0.y, $0.z) })
        let element = SCNGeometryElement(indices: indices, primitiveType: .triangles)
        let geometry = SCNGeometry(sources: [positionSource, normalSource], elements: [element])

        var low = SIMD3<Float>(repeating: .greatestFiniteMagnitude), high = -low
        for v in vertices { low = simd_min(low, v); high = simd_max(high, v) }
        let middle = (low + high) / 2
        return BodyPiece(node: node, layer: layer, geometry: geometry,
                         center: SCNVector3(middle.x, middle.y, middle.z), size: simd_length(high - low), vertices: vertices)
    }

    /// Little-endian reader for body.kbody.
    private struct Reader {
        let data: Data
        var offset = 0

        mutating func bytes(_ n: Int) -> Data {
            defer { offset += n }
            return data.subdata(in: data.startIndex + offset..<data.startIndex + offset + n)
        }

        mutating func string(_ n: Int) -> String { String(decoding: bytes(n), as: UTF8.self) }

        mutating func value<T: FixedWidthInteger>(_: T.Type) -> T {
            defer { offset += MemoryLayout<T>.size }
            return data.withUnsafeBytes { T(littleEndian: $0.loadUnaligned(fromByteOffset: offset, as: T.self)) }
        }

        mutating func u16() -> UInt16 { value(UInt16.self) }
        mutating func i16() -> Int16 { value(Int16.self) }
        mutating func u32() -> UInt32 { value(UInt32.self) }
        mutating func f32() -> Float { Float(bitPattern: value(UInt32.self)) }
    }
}
