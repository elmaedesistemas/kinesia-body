//
// faceRig.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Reads the 3D head (scripts/build-head.mjs) and moves it. Each side of a movement goes from 0 (rest) to 1 (full),
// so a face can smile 100% on one side and 46% on the other, as the test measured. Plain numbers, no drawing.
//

import type { FaceMovementId } from "./face";

/** How much each side moves, 0 to 1. */
export type Sides = { left: number; right: number };
export type HeadPart = "skin" | "inner" | "gums" | "teeth" | "eyes";

type Header = {
  points: number; triangles: number; moved: number; unit: number;
  parts: Record<HeadPart, [start: number, count: number]>;
  moves: { id: FaceMovementId; side: keyof Sides; start: number; count: number }[];
  measured: Record<FaceMovementId, Record<keyof Sides, number>>;
};

export type FaceRig = {
  /** The head at rest, x y z, in cm. x > 0 is the person's left; they look at +z. */
  rest: Float32Array;
  triangles: Uint16Array;
  /** Where each part is inside `triangles`. */
  parts: Header["parts"];
  /** The point that tells each movement best, on each side. */
  measured: Header["measured"];
  /** Writes the head doing a movement into `out`. */
  pose: (movement: FaceMovementId, sides: Sides, out: Float32Array) => void;
};

export async function loadFaceRig(url: string): Promise<FaceRig> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  return readFaceRig(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

export function readFaceRig(file: ArrayBuffer): FaceRig {
  const length = new DataView(file).getUint32(0, true);
  const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length)));
  let at = 4 + length;
  const take = <T>(Type: new (buffer: ArrayBuffer, offset: number, length: number) => T, count: number): T => {
    const array = new Type(file, at, count);
    at += count * 2;
    return array;
  };
  const rest = Float32Array.from(take(Int16Array, header.points * 3), (v) => v / header.unit);
  const triangles = take(Uint16Array, header.triangles);
  const index = take(Uint16Array, header.moved);
  const by = take(Int16Array, header.moved * 3);
  return {
    rest, triangles, parts: header.parts, measured: header.measured,
    pose: (movement, sides, out) => {
      out.set(rest);
      for (const move of header.moves) {
        if (move.id !== movement) continue;
        const amount = sides[move.side] / header.unit;
        if (amount) for (let n = move.start; n < move.start + move.count; n++) for (let k = 0; k < 3; k++) out[index[n] * 3 + k] += by[n * 3 + k] * amount;
      }
    },
  };
}
