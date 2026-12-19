// export-native-body.mjs
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 19/12/26.
//
// Exports public/anatomy/body.glb (meshopt-compressed, quantized) to the plain binary the iOS and Android apps
// draw natively, without a glTF library. Run again whenever the GLB changes:
//
//   node scripts/export-native-body.mjs public/anatomy/body.glb <out.kbody>
//
// Format, little-endian: "KBD1", u32 pieces; per piece: u16 name length, name (UTF-8), f32 tx ty tz, f32 scale,
// u32 vertices, u32 indices, i16 positions[vertices × 3] (÷ 32767, then × scale + t = meters), u16 indices.
// Normals are computed on the phone. Same source as the web: BodyParts3D, CC BY 4.0 (see src/lib/anatomy.ts).

import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error("usage: export-native-body.mjs <body.glb> <out.kbody>");
await MeshoptDecoder.ready;

const glb = readFileSync(src);
const jsonLength = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8"));
const binStart = 20 + jsonLength + 8;
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLength));

/** Every buffer view, decompressed. */
const views = json.bufferViews.map((view) => {
  const ext = view.extensions?.EXT_meshopt_compression;
  if (!ext) return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const target = new Uint8Array(ext.count * ext.byteStride);
  const source = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
  MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride, source, ext.mode, ext.filter ?? "NONE");
  return Buffer.from(target.buffer);
});

function read(index, Type, components) {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  const stride = view.extensions?.EXT_meshopt_compression?.byteStride ?? view.byteStride ?? Type.BYTES_PER_ELEMENT * components;
  const data = views[accessor.bufferView];
  const outArray = new Type(accessor.count * components);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < components; c++) {
      const at = (accessor.byteOffset ?? 0) + i * stride + c * Type.BYTES_PER_ELEMENT;
      outArray[i * components + c] = Type === Int16Array ? data.readInt16LE(at) : Type === Uint16Array ? data.readUInt16LE(at) : data.readUInt32LE(at);
    }
  }
  return outArray;
}

const parts = [];
let pieces = 0;
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const f32 = (n) => { const b = Buffer.alloc(4); b.writeFloatLE(n); return b; };
for (const node of json.nodes) {
  if (node.mesh === undefined) continue;
  const primitive = json.meshes[node.mesh].primitives[0];
  const position = json.accessors[primitive.attributes.POSITION];
  if (position.componentType !== 5122 || !position.normalized) throw new Error(`${node.name}: positions are not normalized int16`);
  const indexType = json.accessors[primitive.indices].componentType;
  const positions = read(primitive.attributes.POSITION, Int16Array, 3);
  const raw = read(primitive.indices, indexType === 5125 ? Uint32Array : Uint16Array, 1);
  if (position.count > 65535) throw new Error(`${node.name}: too many vertices for u16 indices`);
  const indices = Uint16Array.from(raw);
  const scale = node.scale ?? [1, 1, 1];
  if (scale[0] !== scale[1] || scale[1] !== scale[2] || node.rotation) throw new Error(`${node.name}: only uniform scale and translation`);
  const t = node.translation ?? [0, 0, 0];
  const name = Buffer.from(node.name, "utf8");
  const nameLength = Buffer.alloc(2);
  nameLength.writeUInt16LE(name.length);
  parts.push(nameLength, name, f32(t[0]), f32(t[1]), f32(t[2]), f32(scale[0]), u32(position.count), u32(indices.length),
    Buffer.from(positions.buffer), Buffer.from(indices.buffer));
  pieces++;
}
const file = Buffer.concat([Buffer.from("KBD1"), u32(pieces), ...parts]);
writeFileSync(out, file);
console.log(`${pieces} pieces, ${(file.length / 1024 / 1024).toFixed(2)} MB → ${out}`);
