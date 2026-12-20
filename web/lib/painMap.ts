//
// painMap.ts
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Pain map: where it hurts on the 3D body, how much and how it feels. Each save is the whole map of that day
// (`pain_maps`, migration 0038), so two dates can be compared.
//

import { pieceInfo, resolveNode } from "./anatomy";

export const PAIN_QUALITIES = {
  stabbing: "Punzante",
  burning: "Quemante",
  dull: "Sordo",
  throbbing: "Pulsátil",
  tingling: "Hormigueo",
  stiff: "Rigidez",
} as const;
export type PainQuality = keyof typeof PAIN_QUALITIES;

export type PainMark = {
  /** Piece of the body: see lib/anatomy.ts. */
  node: string;
  /** Point on the body, in meters: x to the patient's left, y up, z to the front. */
  x: number;
  y: number;
  z: number;
  /** 0 to 10. */
  intensity: number;
  quality: PainQuality | null;
};

export type PainMap = { id: string; physio_id: string; patient_id: string; marks: PainMark[]; created_at: string };

export const MAX_MARKS = 40;

/** Checks what the browser sends. null = something isn't a mark. An empty list is valid: nothing hurts today. */
export function cleanMarks(value: unknown): PainMark[] | null {
  if (!Array.isArray(value) || value.length > MAX_MARKS) return null;
  const marks: PainMark[] = [];
  for (const m of value as Partial<PainMark>[]) {
    if (!m || typeof m !== "object" || typeof m.node !== "string" || !pieceInfo(m.node)) return null;
    const point = [m.x, m.y, m.z];
    if (!point.every((n): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 3)) return null;
    if (!Number.isInteger(m.intensity) || m.intensity! < 0 || m.intensity! > 10) return null;
    const quality = m.quality ?? null;
    if (quality !== null && !Object.prototype.hasOwnProperty.call(PAIN_QUALITIES, quality)) return null;
    const [x, y, z] = point.map((n) => Math.round(n * 10000) / 10000);
    marks.push({ node: m.node, x, y, z, intensity: m.intensity!, quality });
  }
  return marks;
}

/** The same place in an earlier map: its worst pain there, null = it wasn't marked. */
export function earlierIntensity(map: PainMap | undefined, node: string): number | null {
  const piece = resolveNode(node);
  const same = map?.marks.filter((m) => resolveNode(m.node) === piece) ?? [];
  return same.length ? Math.max(...same.map((m) => m.intensity)) : null;
}

/** Pale coral to deep red: one family, so color always means pain. The same on the body and in the lists. */
export function painColor(intensity: number): string {
  const t = Math.max(0, Math.min(10, intensity)) / 10;
  return `hsl(${Math.round(16 - 12 * t)}, 84%, ${Math.round(80 - 24 * t)}%)`;
}
