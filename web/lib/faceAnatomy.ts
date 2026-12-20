//
// faceAnatomy.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// What is under the 3D face: since 20/12/26 every piece of Z-Anatomy's head and neck (the muscles of expression,
// chewing, the eye, the tongue and the neck; the bones, teeth and cartilages, the jaw joint and ligaments; the cranial
// nerves, with the facial nerve cut into the branches the app names). Names, what each one does and which of the app's movements use it, from
// faceAnatomy.json: the same file the iOS and Android apps read, next to the model in face.kface.
//

import type { FaceMovementId } from "./face";
import file from "./faceAnatomy.json";

export type FaceLayer = "skin" | "muscle" | "nerve" | "bone";
export const FACE_LAYERS: { key: FaceLayer; label: string }[] = [
  { key: "skin", label: "Piel" },
  { key: "muscle", label: "Músculos" },
  { key: "nerve", label: "Nervios" },
  { key: "bone", label: "Huesos" },
];

/** Shown wherever the face is, after the body's own credit. */
export const FACE_CREDIT =
  "Cabeza genérica: ICT-FaceKit, © 2020 USC Institute for Creative Technologies (licencia MIT), modificada. Músculos, nervios y huesos: Z-Anatomy (CC BY-SA 4.0), modificados.";

/** A piece's key in face.kface and faceAnatomy.json, such as "zygomaticusMajor" or "buccal". */
export type FacePieceId = string;

type Text = { name: string; action: string; weak?: string };
/** `joint`: drawn with the bones, a ligament, disc or capsule. `nerve`: the nerve or branch that moves a muscle. */
type Piece = { layer: string; nerve?: string; joint?: boolean; es: Text; en: Text };
const PIECES: Record<FacePieceId, Piece> = file.pieces;
const MOVEMENTS: Record<string, { muscles: FacePieceId[]; nerves: FacePieceId[] }> = file.movements;

export type FacePieceInfo = {
  id: FacePieceId;
  layer: FaceLayer;
  name: string;
  action: string;
  /** What happens when it fails (branches of the facial nerve). */
  weak: string | null;
  /** The branch of the facial nerve that moves it (muscles). */
  nerve: FacePieceId | null;
};

export function pieceInfo(id: FacePieceId): FacePieceInfo | null {
  const piece = PIECES[id];
  if (!piece) return null;
  return { id, layer: piece.layer as FaceLayer, name: piece.es.name, action: piece.es.action, weak: piece.es.weak ?? null, nerve: piece.nerve ?? null };
}

/** The branches of the facial nerve: the test's own nerves. */
export const FACIAL_BRANCHES: ReadonlySet<FacePieceId> = new Set(["facialTrunk", "temporal", "zygomatic", "buccal", "marginal", "cervical"]);
/** A ligament, disc or the capsule of the jaw joint, shown with the bones. */
export const isJoint = (id: FacePieceId) => PIECES[id]?.joint === true;

export const pieceLayer = (id: FacePieceId): FaceLayer | null => (PIECES[id]?.layer as FaceLayer | undefined) ?? null;
export const isMuscle = (id: FacePieceId) => pieceLayer(id) === "muscle";
export const isNerve = (id: FacePieceId) => pieceLayer(id) === "nerve";
export const pieceName = (id: FacePieceId): string => PIECES[id]?.es.name ?? id;

/** Every piece of a layer, by name. */
export const layerPieces = (layer: FaceLayer): FacePieceId[] =>
  Object.keys(PIECES)
    .filter((id) => PIECES[id].layer === layer)
    .sort((a, b) => pieceName(a).localeCompare(pieceName(b), "es"));

/** What works in a movement, in one layer: the muscles that do most of it, or the branches that carry its order. */
export const workingPieces = (layer: FaceLayer, movement: FaceMovementId): FacePieceId[] =>
  layer === "muscle" ? (MOVEMENTS[movement]?.muscles ?? []) : layer === "nerve" ? (MOVEMENTS[movement]?.nerves ?? []) : [];

/** The muscles a branch moves. */
export const movedBy = (nerve: FacePieceId): FacePieceId[] =>
  Object.keys(PIECES)
    .filter((id) => PIECES[id].nerve === nerve)
    .sort((a, b) => pieceName(a).localeCompare(pieceName(b), "es"));

/** The movements a muscle or branch works in. */
export const movementsUsing = (id: FacePieceId): FaceMovementId[] =>
  (Object.keys(MOVEMENTS) as FaceMovementId[]).filter((m) => MOVEMENTS[m].muscles.includes(id) || MOVEMENTS[m].nerves.includes(id));
