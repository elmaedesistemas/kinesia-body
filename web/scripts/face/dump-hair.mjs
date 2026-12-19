//
// dump-hair.mjs
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 19/12/26.
//
// Dumps the brows and lashes the web builds on the ICT head (lib/facePieces), with how they move in
// each movement and side, for build-face.py.
//

import { createJiti } from "jiti";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const [web, out] = process.argv.slice(2);
const jiti = createJiti(import.meta.url);
const { readFaceRig } = await jiti.import(`${web}/src/lib/faceRig.ts`);
const { buildFacePieces } = await jiti.import(`${web}/src/lib/facePieces.ts`);
const { FACE_MOVEMENTS } = await jiti.import(`${web}/src/lib/face.ts`);
const raw = gunzipSync(readFileSync(`${web}/public/anatomy/head.bin`));
const rig = readFaceRig(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const { hair } = buildFacePieces(rig);
const head = new Float32Array(rig.rest.length);
const posed = new Float32Array(hair.rest.length);
const moves = [];
for (const m of FACE_MOVEMENTS) for (const side of ["left", "right"]) {
  rig.pose(m.id, { left: side === "left" ? 1 : 0, right: side === "right" ? 1 : 0 }, head);
  hair.follow(head, posed);
  const index = [], by = [];
  for (let i = 0; i < posed.length / 3; i++) {
    const d = [0, 1, 2].map((k) => posed[i * 3 + k] - hair.rest[i * 3 + k]);
    if (Math.hypot(...d) < 0.004) continue;
    index.push(i); by.push(...d.map((v) => +v.toFixed(4)));
  }
  moves.push({ id: m.id, side, index, by });
}
writeFileSync(out, JSON.stringify({ rest: Array.from(hair.rest, (v) => +v.toFixed(4)), faces: hair.faces, moves }));
console.log({ points: hair.rest.length / 3, triangles: hair.faces.length / 3, moves: moves.map((m) => m.index.length) });
