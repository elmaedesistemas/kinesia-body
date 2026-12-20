//
// faceModel.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 19/12/26.
//
// Reads face.kface, the 3D face the iOS and Android apps draw: the ICT-FaceKit head and its movements, the brows
// and lashes, and Z-Anatomy's face muscles, nerves and bones tied to the skin. Each piece carries how its points
// move in each side of each movement, so the whole face can do a movement with each side going as far as measured.
// Built by scripts/face/build-face.py; stored gzipped here.
//

import type { FaceMovementId } from "./face";
import type { FaceLayer } from "./faceAnatomy";

export type Sides = { left: number; right: number };
export type HeadPart = "skin" | "inner" | "gums" | "teeth" | "eyes";

type Header = {
  unit: number;
  groups: {
    id: string;
    layer: FaceLayer;
    side?: keyof Sides;
    points: number;
    triangles: number;
    moves: { movement: FaceMovementId; side: keyof Sides; count: number }[];
    parts?: Record<HeadPart, [start: number, count: number]>;
    measured?: Record<FaceMovementId, Record<keyof Sides, number>>;
  }[];
};

/** A piece of the face: the head (with its parts), the hair, or one side of a muscle or nerve, or a bone. */
export type FaceGroup = {
  id: string;
  layer: FaceLayer;
  side: keyof Sides | null;
  /** At rest, x y z, in cm. x > 0 is the person's left; they look at +z. */
  rest: Float32Array;
  triangles: Uint16Array;
  /** The head only: each part's first triangle and how many (three numbers of `triangles` each). */
  parts: Header["groups"][number]["parts"] | null;
  /** The head only: the point that tells each movement best, on each side. */
  measured: Header["groups"][number]["measured"] | null;
  /** Whether the piece moves at all. */
  moves: boolean;
  /** Writes the piece doing a movement into `out`. */
  pose: (movement: FaceMovementId, sides: Sides, out: Float32Array) => void;
};

const MAGIC = 0x3143464b; // "KFC1"

export async function loadFaceModel(url: string): Promise<FaceGroup[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const file = await response.arrayBuffer();
  // Stored gzipped; a server that already undid the gzip hands over the face itself.
  const bytes = new Uint8Array(file, 0, 2);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return readFaceModel(file);
  return readFaceModel(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

export function readFaceModel(file: ArrayBuffer): FaceGroup[] {
  const view = new DataView(file);
  if (file.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error("face.kface: not a face file");
  const length = view.getUint32(4, true);
  const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, length)));
  let at = 8 + length;
  // Every array starts on four bytes; the file's numbers are little-endian, as in every browser that runs WebGL.
  const take = <T>(Type: { new (buffer: ArrayBuffer, offset: number, length: number): T; BYTES_PER_ELEMENT: number }, count: number): T => {
    at += (4 - (at % 4)) % 4;
    if (at + count * Type.BYTES_PER_ELEMENT > file.byteLength) throw new Error("face.kface: cut short");
    const array = new Type(file, at, count);
    at += count * Type.BYTES_PER_ELEMENT;
    return array;
  };
  return header.groups.map((g) => {
    const rest = Float32Array.from(take(Int16Array, g.points * 3), (v) => v / header.unit);
    const triangles = take(Uint16Array, g.triangles * 3);
    const moves = g.moves.map((m) => ({ ...m, index: take(Uint16Array, m.count), by: take(Int16Array, m.count * 3) }));
    return {
      id: g.id, layer: g.layer, side: g.side ?? null, rest, triangles,
      parts: g.parts ?? null, measured: g.measured ?? null, moves: moves.length > 0,
      pose: (movement, sides, out) => {
        out.set(rest);
        for (const move of moves) {
          if (move.movement !== movement) continue;
          const amount = sides[move.side] / header.unit;
          if (!amount) continue;
          const { index, by } = move;
          for (let n = 0; n < index.length; n++) {
            const i = index[n] * 3;
            out[i] += by[n * 3] * amount;
            out[i + 1] += by[n * 3 + 1] * amount;
            out[i + 2] += by[n * 3 + 2] * amount;
          }
        }
      },
    };
  });
}
