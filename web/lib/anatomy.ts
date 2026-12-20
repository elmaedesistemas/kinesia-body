//
// anatomy.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// What each piece of the 3D body is (public/anatomy/body.glb, the whole Z-Anatomy body built by
// scripts/zanatomy, since 20/12/26): its Spanish name, what it does and, for muscles, how deep it lies. The texts
// are in bodyAnatomy.json, written by scripts/zanatomy/make_anatomy.py, the same as the apps' anatomy.json.
// Pieces are called `<layer>:<key>:<side>`. Marks saved before 20/12/26 use older keys: `resolveNode` maps them.
//

import data from "./bodyAnatomy.json";

export type Layer = "skin" | "muscle" | "bone" | "joint" | "nerve";
export type PieceSide = "left" | "right" | "center";
export const LAYERS: { key: Layer; label: string }[] = [
  { key: "skin", label: "Piel" },
  { key: "muscle", label: "Músculos" },
  { key: "joint", label: "Articulaciones" },
  { key: "nerve", label: "Nervios" },
  { key: "bone", label: "Huesos" },
];

/** Asked for by the licences, wherever the model is shown. */
export const ANATOMY_CREDIT = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
export const ANATOMY_CREDIT_URL = "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html";
/** The whole body but the skin comes from Z-Anatomy: its share-alike licence covers the body and its viewer. */
export const ZANATOMY_CREDIT = "Z-Anatomy, CC BY-SA 4.0";
export const ZANATOMY_CREDIT_URL = "https://github.com/Z-Anatomy/Models-of-human-anatomy";

/** name, main action, depth (muscles: 0 fascia or bursa, 1 superficial, 2 middle, 3 deep). */
type Entry = [name: string, action: string | null, depth?: number];
const PIECES = data.pieces as unknown as Record<string, Entry>;
const ALIASES = data.aliases as Record<string, string>;
const has = (node: string) => Object.prototype.hasOwnProperty.call(PIECES, node);

/** Every piece of the body, for the list next to it. */
export const BODY_PIECES: string[] = Object.keys(PIECES);

/** The piece a node names today: itself, or for a mark saved before 20/12/26 the piece that took its place. */
export function resolveNode(node: string): string {
  if (has(node)) return node;
  const [layer, key, side] = node.split(":");
  const to = ALIASES[`${layer}:${key}`];
  return to ? `${to}:${side}` : node;
}

/** 1–3 for a muscle, 0 for fascia and bursae; anything else 0. */
export const muscleDepth = (node: string): number => PIECES[resolveNode(node)]?.[2] ?? 0;

/** Which muscles are seen, from the outside in. */
export type Peel = "fascia" | "all" | "middle" | "deep";
export const PEELS: { key: Peel; label: string }[] = [
  { key: "fascia", label: "Con fascias" },
  { key: "all", label: "Músculos" },
  { key: "middle", label: "Sin superficiales" },
  { key: "deep", label: "Solo profundos" },
];
/** Muscles at this depth or shallower are taken off (fascia and bursae are 0). */
export const peelDepth = (peel: Peel) => ({ fascia: -1, all: 0, middle: 1, deep: 2 })[peel];

const SIDES: Record<PieceSide, string | null> = { left: "izquierdo", right: "derecho", center: null };

export type PieceInfo = { layer: Layer; key: string; side: PieceSide; name: string; sideLabel: string | null; action: string | null };

/** null = not a piece of the body: also how the server checks what it is asked to save. Old keys are accepted. */
export function pieceInfo(node: string): PieceInfo | null {
  const resolved = resolveNode(node);
  if (!has(resolved)) return null;
  const [layer, key, side] = resolved.split(":");
  if (!(side in SIDES)) return null;
  const [name, action] = PIECES[resolved];
  return {
    layer: layer as Layer,
    key,
    side: side as PieceSide,
    name,
    sideLabel: SIDES[side as PieceSide] ? `lado ${SIDES[side as PieceSide]}` : null,
    action: action ?? null,
  };
}
