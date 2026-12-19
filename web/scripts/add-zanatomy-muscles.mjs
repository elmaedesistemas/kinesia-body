// add-zanatomy-muscles.mjs
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 19/12/26.
//
// Adds to public/anatomy/body.glb the muscles BodyParts3D lacks (latissimus dorsi, rectus abdominis, obliques,
// transversus, quadratus lumborum, multifidus, intercostals, diaphragm), taken from Z-Anatomy and already placed
// on Kinesia's skeleton by scripts/zanatomy-muscles.py. Same packing as the rest of the body: int16 positions
// with a translation and a scale per node, meshopt compression. Only needed to rebuild the model:
//
//   node scripts/add-zanatomy-muscles.mjs public/anatomy/body.glb zmuscles.json public/anatomy/body.glb
//
// Z-Anatomy, CC BY-SA 4.0 (https://github.com/Z-Anatomy/The-blend), based on BodyParts3D, CC BY 4.0.
// The pieces added here, and the body that contains them, are shared under CC BY-SA 4.0.

import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

const [src, piecesPath, out] = process.argv.slice(2);
if (!src || !piecesPath || !out) throw new Error("usage: add-zanatomy-muscles.mjs <body.glb> <pieces.json> <out.glb>");
await MeshoptEncoder.ready;

const glb = readFileSync(src);
const jsonLength = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8"));
const binStart = 20 + jsonLength + 8;
let bin = Buffer.from(glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLength)));

/** Buffer 0 holds the compressed bytes; buffer 1 is the fallback, which only has a length. */
const fallback = json.buffers.findIndex((b) => b.extensions?.EXT_meshopt_compression);
if (fallback < 0) throw new Error("expected a meshopt fallback buffer");
const pad4 = (n) => (n + 3) & ~3;

const appendCompressed = (bytes) => {
  const offset = pad4(bin.length);
  bin = Buffer.concat([bin, Buffer.alloc(offset - bin.length), Buffer.from(bytes)]);
  return offset;
};

const appendView = (encoded, byteLength, stride, count, mode, target) => {
  const byteOffset = pad4(json.buffers[fallback].byteLength);
  json.buffers[fallback].byteLength = byteOffset + pad4(byteLength);
  const compressedOffset = appendCompressed(encoded);
  json.bufferViews.push({
    buffer: fallback, byteOffset, byteLength, target,
    ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}),
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: compressedOffset, byteLength: encoded.length, mode, byteStride: stride, count } },
  });
  return json.bufferViews.length - 1;
};

const pieces = JSON.parse(readFileSync(piecesPath, "utf8"));
const names = new Set(json.nodes.map((n) => n.name));
const scene = json.scenes[json.scene ?? 0];

for (const [name, { positions, indices }] of Object.entries(pieces)) {
  if (names.has(name)) throw new Error(`${name} is already in the body`);
  const count = positions.length / 3;
  if (count > 65535) throw new Error(`${name}: too many vertices for 16-bit indices`);

  // Quantize around the middle of the piece, as the rest of the body is.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a], positions[i * 3 + a]); hi[a] = Math.max(hi[a], positions[i * 3 + a]);
  }
  const t = lo.map((l, a) => (l + hi[a]) / 2);
  const scale = Math.max(...hi.map((h, a) => (h - lo[a]) / 2)) || 1;
  const quantized = new Int16Array(count * 4);
  const qmin = [32767, 32767, 32767], qmax = [-32767, -32767, -32767];
  for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) {
    const q = Math.max(-32767, Math.min(32767, Math.round(((positions[i * 3 + a] - t[a]) / scale) * 32767)));
    quantized[i * 4 + a] = q;
    qmin[a] = Math.min(qmin[a], q); qmax[a] = Math.max(qmax[a], q);
  }
  const positionView = appendView(
    MeshoptEncoder.encodeGltfBuffer(new Uint8Array(quantized.buffer), count, 8, "ATTRIBUTES"),
    count * 8, 8, count, "ATTRIBUTES", 34962,
  );

  const index16 = Uint16Array.from(indices);
  const indexView = appendView(
    MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index16.buffer), index16.length, 2, "TRIANGLES"),
    index16.length * 2, 2, index16.length, "TRIANGLES", 34963,
  );

  json.accessors.push({ bufferView: positionView, componentType: 5122, normalized: true, count, type: "VEC3", min: qmin, max: qmax });
  const position = json.accessors.length - 1;
  json.accessors.push({ bufferView: indexView, componentType: 5123, count: index16.length, type: "SCALAR" });
  const index = json.accessors.length - 1;
  json.meshes.push({ name, primitives: [{ attributes: { POSITION: position }, indices: index, mode: 4 }] });
  json.nodes.push({ name, translation: t, scale: [scale, scale, scale], mesh: json.meshes.length - 1 });
  scene.nodes.push(json.nodes.length - 1);
  console.log("added", name, count, "vertices");
}

json.buffers[0].byteLength = bin.length;
const credit = "Muscles BodyParts3D lacks: Z-Anatomy, CC BY-SA 4.0, aligned and simplified; the body is shared under CC BY-SA 4.0.";
if (!json.asset.copyright?.includes("Z-Anatomy")) json.asset.copyright = `${json.asset.copyright ?? ""} ${credit}`.trim();

const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
const jsonChunk = Buffer.concat([jsonBytes, Buffer.alloc(pad4(jsonBytes.length) - jsonBytes.length, 0x20)]);
const binChunk = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)]);
const header = Buffer.alloc(12);
header.write("glTF", 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.write(type, 4); return Buffer.concat([h, body]); };
writeFileSync(out, Buffer.concat([header, chunk("JSON", jsonChunk), chunk("BIN\0", binChunk)]));
console.log("wrote", out, glb.length, "→", 12 + 16 + jsonChunk.length + binChunk.length, "bytes");
