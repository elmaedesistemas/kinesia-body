//
// facePieces.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Models the hair of brows and lashes on the ICT head, tied to the skin so it moves with the face. Only the build of
// face.kface uses it (scripts/face/dump-hair.mjs): the web and the apps draw the hair from that file.
//

import { Triangle, Vector3 } from "three";
import type { FaceRig } from "./faceRig";

/** A shape tied to the skin. */
export type Tied = {
  /** At rest, x y z, in cm. */
  rest: Float32Array;
  faces: number[];
  /** Two numbers per point: across (cm) and along (0 to 1). For the fibers. */
  grain: Float32Array;
  /** Writes the shape for a pose of the head into `out`. */
  follow: (head: ArrayLike<number>, out: Float32Array) => void;
};

/** A spot of the skin: three points of the head and their weights. */
type Spot = { at: [number, number, number]; weights: [number, number, number]; position: Vector3; normal: Vector3 };
type Skin = { near: (p: Vector3) => Spot; front: (x: number, y: number) => Vector3; lids: (side: number) => number[] };

const CELL = 0.8;

/** Finds the closest skin to any point. Ears, nostrils and the inside of lips and lids don't count. */
function openSkin(rig: FaceRig): Skin {
  const { rest, triangles } = rig;
  const [start, count] = rig.parts.skin;
  const point = (i: number) => new Vector3(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
  const normals = new Map<number, Vector3>();
  const around = new Map<number, number[]>();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let f = start; f < start + count; f += 3) {
    const ids = [triangles[f], triangles[f + 1], triangles[f + 2]];
    a.fromArray(rest, ids[0] * 3);
    b.fromArray(rest, ids[1] * 3).sub(a);
    c.fromArray(rest, ids[2] * 3).sub(a);
    const n = b.clone().cross(c);
    for (const i of ids) {
      if (!normals.has(i)) {
        normals.set(i, new Vector3());
        around.set(i, []);
      }
      normals.get(i)!.add(n);
      around.get(i)!.push(f);
    }
  }
  const cells = new Map<string, number[]>();
  const good = new Set<number>();
  for (const [i, n] of normals) {
    n.normalize();
    const p = point(i);
    const ear = Math.abs(p.x) > 7.35 && p.y > -2.4 && p.y < 4.8 && p.z < 2.2 && p.z > -3;
    const outwards = p.clone().sub(new Vector3(0, Math.min(6, p.y), p.y < -7 ? -2 : 0));
    if (ear || n.dot(outwards.normalize()) < 0.12) continue;
    good.add(i);
    const key = p.toArray().map((v) => Math.floor(v / CELL)).join();
    cells.set(key, [...(cells.get(key) ?? []), i]);
  }

  const nearPoint = (p: Vector3): number => {
    const [x, y, z] = p.toArray().map((v) => Math.floor(v / CELL));
    let best = -1;
    let least = Infinity;
    for (let reach = 1; reach < 8 && best < 0; reach++)
      for (let dx = -reach; dx <= reach; dx++)
        for (let dy = -reach; dy <= reach; dy++)
          for (let dz = -reach; dz <= reach; dz++)
            for (const i of cells.get(`${x + dx},${y + dy},${z + dz}`) ?? []) {
              const d = (rest[i * 3] - p.x) ** 2 + (rest[i * 3 + 1] - p.y) ** 2 + (rest[i * 3 + 2] - p.z) ** 2;
              if (d < least) [best, least] = [i, d];
            }
    return best;
  };
  const triangle = new Triangle();
  const on = new Vector3();
  const part = new Vector3();
  const near = (p: Vector3): Spot => {
    const i = nearPoint(p);
    let spot: Spot = { at: [i, i, i], weights: [1, 0, 0], position: point(i), normal: normals.get(i)!.clone() };
    let least = Infinity;
    for (const f of around.get(i)!) {
      const at: Spot["at"] = [triangles[f], triangles[f + 1], triangles[f + 2]];
      if (!at.every((k) => good.has(k))) continue;
      triangle.set(point(at[0]), point(at[1]), point(at[2]));
      triangle.closestPointToPoint(p, on);
      const d = on.distanceToSquared(p);
      if (d >= least || !triangle.getBarycoord(on, part)) continue;
      least = d;
      const weights = part.toArray() as Spot["weights"];
      const normal = new Vector3();
      at.forEach((k, n) => normal.addScaledVector(normals.get(k)!, weights[n]));
      spot = { at, weights, position: on.clone(), normal: normal.normalize() };
    }
    return spot;
  };

  return {
    near,
    front: (x, y) => {
      let best = 0;
      let least = Infinity;
      for (const i of good) {
        if (rest[i * 3 + 2] < 3) continue;
        const d = (rest[i * 3] - x) ** 2 + (rest[i * 3 + 1] - y) ** 2;
        if (d < least) [best, least] = [i, d];
      }
      return new Vector3(x, y, rest[best * 3 + 2]);
    },
    lids: (side) => {
      // The edge of the lids: skin that is also the lining of the eye.
      const [from, many] = rig.parts.inner;
      const lining = new Set<string>();
      const key = (i: number) => `${rest[i * 3].toFixed(2)},${rest[i * 3 + 1].toFixed(2)},${rest[i * 3 + 2].toFixed(2)}`;
      for (let n = from; n < from + many; n++) if (rest[triangles[n] * 3 + 1] > 1.5) lining.add(key(triangles[n]));
      return [...normals.keys()].filter((i) => rest[i * 3] * side > 0 && lining.has(key(i)));
    },
  };
}

/** Collects points tied to the skin. */
class Builder {
  private rest: number[] = [];
  private faces: number[] = [];
  private grain: number[] = [];
  private at: number[] = [];
  private weights: number[] = [];

  add(p: Vector3, spot: Pick<Spot, "at" | "weights">, hold: number, across: number, along: number) {
    this.rest.push(p.x, p.y, p.z);
    this.grain.push(across, along);
    this.at.push(...spot.at);
    this.weights.push(...spot.weights.map((w) => w * hold));
  }

  /** Joins a grid of `rows` × `columns` points that starts at `from`. */
  grid(from: number, rows: number, columns: number) {
    for (let r = 0; r + 1 < rows; r++)
      for (let c = 0; c + 1 < columns; c++) {
        const i = from + r * columns + c;
        this.faces.push(i, i + 1, i + columns, i + 1, i + columns + 1, i + columns);
      }
  }

  get count() {
    return this.rest.length / 3;
  }

  finish(headRest: Float32Array): Tied {
    const rest = Float32Array.from(this.rest);
    const at = Uint32Array.from(this.at);
    const weights = Float32Array.from(this.weights);
    return {
      rest, faces: this.faces, grain: Float32Array.from(this.grain),
      follow: (head, out) => {
        for (let i = 0; i < rest.length; i += 3)
          for (let k = 0; k < 3; k++) {
            let move = 0;
            for (let n = 0; n < 3; n++) move += weights[i + n] * (head[at[i + n] * 3 + k] - headRest[at[i + n] * 3 + k]);
            out[i + k] = rest[i + k] + move;
          }
      },
    };
  }
}

/** Always the same "random" numbers, so the head looks the same every time. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
/** The brow, from the nose outwards: middle of the hair, half its height, and where the hair points (degrees from outwards). */
const BROW: { x: number; y: number; half: number; turn: number }[] = [
  { x: 1.25, y: 5.42, half: 0.34, turn: 78 }, { x: 2.3, y: 5.78, half: 0.4, turn: 42 }, { x: 3.6, y: 6.05, half: 0.34, turn: 12 },
  { x: 4.8, y: 5.85, half: 0.22, turn: -22 }, { x: 5.7, y: 5.2, half: 0.08, turn: -42 },
];

function buildHair(rig: FaceRig, skin: Skin): Tied {
  const b = new Builder();
  const roll = dice(4242);
  /** One hair: a ribbon that thins out, from `root`, bending. `swing`: how much more than its root the tip moves. */
  const hair = (root: Vector3, spot: Pick<Spot, "at" | "weights" | "normal">, way: Vector3, bend: Vector3, length: number, width: number, swing = 0) => {
    const from = b.count;
    const across = way.clone().cross(spot.normal).normalize();
    for (let r = 0; r <= 4; r++) {
      const s = r / 4;
      const p = root.clone().addScaledVector(way, length * s).addScaledVector(bend, length * s * s);
      const half = width * (1 - s * 0.85);
      b.add(p.clone().addScaledVector(across, -half), spot, 1 + swing * s, 0, s);
      b.add(p.clone().addScaledVector(across, half), spot, 1 + swing * s, 1, s);
    }
    b.grid(from, 5, 2);
  };
  for (const sign of [1, -1]) {
    for (let n = 0; n < 620; n++) {
      const t = roll() ** 0.92 * (BROW.length - 1.001);
      const i = Math.floor(t);
      const k = t - i;
      const mix = (key: "x" | "y" | "half" | "turn") => BROW[i][key] + (BROW[i + 1][key] - BROW[i][key]) * k;
      const off = roll() + roll() - 1;
      const spot = skin.near(skin.front(mix("x") * sign, mix("y") + off * mix("half")));
      // Upper hairs lie down and lower hairs go up: they meet in the middle.
      const turn = ((mix("turn") - off * 26 + (roll() - 0.5) * 16) * Math.PI) / 180;
      const way = new Vector3(Math.cos(turn) * sign, Math.sin(turn), 0);
      way.addScaledVector(spot.normal, -way.dot(spot.normal)).normalize().addScaledVector(spot.normal, 0.16);
      hair(spot.position, spot, way, spot.normal.clone().multiplyScalar(-0.12), 0.4 + roll() * 0.26, 0.0085);
    }
    // Lashes, from the edge of each lid.
    const edge = skin.lids(sign).sort((p, q) => rig.rest[p * 3] - rig.rest[q * 3]);
    if (!edge.length) continue;
    const xs = edge.map((i) => rig.rest[i * 3] * sign);
    const [inner, outer] = [Math.min(...xs), Math.max(...xs)];
    const corner = edge.reduce((sum, i) => sum + rig.rest[i * 3 + 1], 0) / edge.length;
    for (const i of edge) {
      const root = new Vector3().fromArray(rig.rest, i * 3);
      const k = (root.x * sign - inner) / (outer - inner);
      if (k < 0.12 || k > 0.99) continue;
      const upper = root.y > corner;
      for (let n = 0; n < (upper ? 4 : 2); n++) {
        const way = new Vector3((k - 0.45) * 0.9 * sign + (roll() - 0.5) * 0.25, upper ? -0.12 : -0.5, 1).normalize();
        const start = root.clone().add(new Vector3((roll() - 0.5) * 0.12, 0, 0.02));
        hair(start, { at: [i, i, i], weights: [1, 0, 0], normal: new Vector3(0, 1, 0) }, way, new Vector3(0, upper ? 0.75 : -0.2, 0), (upper ? 0.42 + k * 0.28 : 0.26) * (0.85 + roll() * 0.3), 0.01, upper ? 0.55 : 0);
      }
    }
  }
  return b.finish(rig.rest);
}

/** The brows and lashes, tied to the skin of the head. */
export function buildFaceHair(rig: FaceRig): Tied {
  return buildHair(rig, openSkin(rig));
}
