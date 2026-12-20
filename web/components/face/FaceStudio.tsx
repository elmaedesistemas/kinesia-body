// FaceStudio.tsx
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// The facial tests on a 3D head, full screen: the physio chooses a movement and a date and sees how far each side
// went and how it has changed, then opens the layers below the skin: muscles, nerves and bones.

"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Focus, RotateCw } from "lucide-react";
import { FACE_MOVEMENTS, faceChange, faceResult, faceSides, isFaceTest, sideName, type FaceMovementId, type FaceSession } from "@/lib/face";
import { ZANATOMY_CREDIT_URL } from "@/lib/anatomy";
import {
  FACE_CREDIT, FACE_LAYERS, FACIAL_BRANCHES, layerPieces, movedBy, movementsUsing, pieceInfo, pieceName, workingPieces, type FaceLayer, type FacePieceId,
} from "@/lib/faceAnatomy";
import type { Sides } from "@/lib/faceModel";
import { formatDateTime, formatShortDate } from "@/lib/format";
import { painColor } from "@/lib/painMap";
import { DateLine, Segmented, Views, chip, textButton } from "../studio/ui";
import type { FaceView } from "./FaceViewer";

const FaceViewer = dynamic(() => import("./FaceViewer").then((m) => m.FaceViewer), {
  ssr: false,
  loading: () => <p className="grid size-full place-items-center text-sm text-white/55">Cargando la cara…</p>,
});

const VIEWS: { key: FaceView; label: string }[] = [
  { key: "front", label: "Frente" },
  { key: "right", label: "Derecha" },
  { key: "left", label: "Izquierda" },
];
/** Pale when both sides move alike, deep coral when one hardly does. */
const symmetryColor = (symmetry: number | null) => painColor(symmetry == null ? 10 : (100 - symmetry) / 10);
const percent = (n: number) => `${Math.round(n)}%`;

export function FaceStudio({ patientName, exitHref, sessions }: { patientName: string; exitHref: string; sessions: FaceSession[] }) {
  const tests = useMemo(() => sessions.filter(isFaceTest).sort((a, b) => a.measured_at.localeCompare(b.measured_at)), [sessions]);
  const [testId, setTestId] = useState<string | null>(tests.at(-1)?.id ?? null);
  const test = tests.find((t) => t.id === testId);
  const measured = FACE_MOVEMENTS.filter((m) => tests.some((t) => faceResult(t, m.id)));
  const others = FACE_MOVEMENTS.filter((m) => !measured.includes(m));

  // It opens on the movement that needs more work.
  const [movement, setMovement] = useState<FaceMovementId>(() => {
    const worth = (id: string) => {
      const r = faceResult(tests.at(-1), id);
      return r ? (r.still ? -1 : r.symmetry!) : 101;
    };
    return measured.length ? [...measured].sort((a, b) => worth(a.id) - worth(b.id))[0].id : "face.smile";
  });
  const [run, setRun] = useState(0);
  const [view, setView] = useState<{ side: FaceView }>({ side: "front" });
  const [layer, setLayer] = useState<FaceLayer>("skin");
  const [piece, choosePiece] = useState<FacePieceId | null>(null);
  /** The chosen piece seen alone: the deep ones (the pterygoids, the eye's and the tongue's muscles) are hidden otherwise. */
  const [isolated, setIsolated] = useState(false);
  function setPiece(id: FacePieceId | null) {
    choosePiece(id);
    if (!id) setIsolated(false);
  }

  const result = faceResult(test, movement);
  const sides = faceSides(result);
  const isMeasured = measured.some((m) => m.id === movement);
  const withResult = tests.filter((t) => faceResult(t, movement));
  const [first, last] = [withResult[0], withResult.at(-1)];
  const name = FACE_MOVEMENTS.find((m) => m.id === movement)!.name;
  const working = workingPieces(layer, movement);

  function choose(id: FaceMovementId) {
    setMovement(id);
    setPiece(null);
    setRun((n) => n + 1);
  }
  function open(next: FaceLayer, id: FacePieceId | null = null) {
    setLayer(next);
    setIsolated(false);
    setPiece(id);
  }
  function goTo(id: string | null) {
    setTestId(id);
    setRun((n) => n + 1);
  }

  return (
    <div className="stage-page relative flex flex-1 flex-col bg-stage text-white">
      {/* On a phone the face stays in sight while the results scroll under it. */}
      <div className="stage-light stage-sticky sticky top-27 z-20 h-[44vh] min-h-72 bg-stage lg:absolute lg:inset-0 lg:z-auto lg:h-auto">
        <FaceViewer
          movement={movement} sides={sides} run={run} layer={layer} selected={piece} isolated={isolated && layer !== "skin"} view={view} onPick={setPiece}
          labels={result && layer !== "bone" ? { right: <SideLabel side="right" sides={sides} />, left: <SideLabel side="left" sides={sides} /> } : null}
        />
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2 *:pointer-events-auto lg:inset-x-auto lg:top-6 lg:right-6 lg:flex-col lg:items-end">
          <Segmented label="Capa" options={FACE_LAYERS} value={layer} onChange={(l) => open(l)} />
          <div className="max-lg:hidden">
            <Views options={VIEWS} value={view.side} onChange={(side) => setView({ side })} />
          </div>
          <button type="button" className={chip(false)} onClick={() => setRun((n) => n + 1)}>
            <RotateCw className="inline size-3.5 lg:mr-1.5" /><span className="max-lg:sr-only">Repetir</span>
          </button>
        </div>
      </div>

      {tests.length > 0 && (
        <div className="z-10 px-5 pt-3 sm:px-8 lg:absolute lg:right-6 lg:bottom-6 lg:p-0">
          <DateLine
            label="Pruebas de simetría" value={testId} onChange={goTo}
            dates={tests.map((t) => ({ id: t.id, label: formatShortDate(t.measured_at), title: formatDateTime(t.measured_at), color: symmetryColor(t.average_symmetry == null ? null : Number(t.average_symmetry)) }))}
          />
        </div>
      )}

      {/* The column lets touches through to the face, except on its own controls. */}
      <div className="relative z-10 flex flex-col gap-8 px-5 py-6 sm:px-8 lg:pointer-events-none lg:absolute lg:inset-y-0 lg:left-0 lg:w-[27rem] lg:overflow-y-auto lg:py-8 lg:*:pointer-events-auto">
        <Link href={exitHref} className={`${textButton} app-hide -my-2 w-fit`}>
          <ArrowLeft className="size-4" /> {patientName}
        </Link>

        <section key={`${movement}-${testId}`} className="fade-up">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">{name}</h1>
          {result?.symmetry != null && (
            <>
              <p className="mt-4 flex items-baseline gap-3">
                <span className="text-8xl leading-none font-light tracking-tighter tabular-nums">{percent(result.symmetry)}</span>
                <span className="text-sm text-white/65">de simetría</span>
              </p>
              <dl className="mt-6 flex max-w-sm flex-col gap-3">
                <SideBar side="right" sides={sides} />
                <SideBar side="left" sides={sides} />
              </dl>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
                {result.weaker
                  ? `Al lado ${sideName(result.weaker)} le faltó el ${percent(100 - Math.round(result.symmetry))} de lo que hizo el ${sideName(result.weaker === "left" ? "right" : "left")}.`
                  : "Los dos lados se movieron casi igual."}
              </p>
              <details className="mt-3 max-w-sm text-sm leading-relaxed text-white/70">
                <summary className="cursor-pointer font-medium text-[#7fe9da] outline-none hover:text-white focus-visible:underline">¿De dónde sale este número?</summary>
                <p className="mt-2">
                  La cámara del teléfono mide cuánto se movió cada lado desde la cara en reposo. La simetría es lo que hizo el lado que menos se
                  movió comparado con el otro, en promedio de los intentos sin ayuda de la mano. El lado de referencia es el que más se movió; no
                  quiere decir que esté sano. Para corregir un resultado se repite la prueba.
                </p>
              </details>
            </>
          )}
          {result?.still && <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/75">Sin movimiento: en esta prueba no se movió ninguno de los dos lados. Es un resultado, no un error.</p>}
          {!result && (
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/75">
              {isMeasured ? "Esta prueba no tiene resultado para este movimiento." : tests.length ? "Es un ejercicio: la prueba de simetría no lo mide." : "Aún no hay pruebas de simetría."} La cara lo hace parejo, como guía.
            </p>
          )}
        </section>

        {first && last && first !== last && (
          <section aria-label="Antes y ahora">
            <div className="grid max-w-sm grid-cols-2 gap-2">
              {([["Primera", first], ["Última", last]] as const).map(([label, t]) => {
                const r = faceResult(t, movement)!;
                return (
                  <button
                    key={label} type="button" aria-pressed={testId === t.id} onClick={() => goTo(t.id)}
                    className="rounded-2xl bg-white/[0.07] p-4 text-left transition outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/60 aria-pressed:bg-primary"
                  >
                    <span className="block text-xs text-white/80">{label}, {formatShortDate(t.measured_at)}</span>
                    <span className="mt-1 block text-3xl font-light tabular-nums">{r.still ? "—" : percent(r.symmetry!)}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-white/70">{changeText(faceResult(first, movement)!.symmetry, faceResult(last, movement)!.symmetry)}</p>
          </section>
        )}

        {layer !== "skin" && (
          <section>
            {working.length > 0 && (
              <>
                <h2 className="mb-3 text-sm font-semibold">{layer === "muscle" ? "Músculos que hacen este movimiento" : "Ramas que llevan la orden"}</h2>
                <div className="flex flex-wrap gap-2">
                  {working.map((id) => (
                    <button key={id} type="button" aria-pressed={piece === id} className={`${chip(piece === id)} text-left`} onClick={() => setPiece(piece === id ? null : id)}>
                      {pieceName(id)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {piece ? (
              <PieceDetail
                key={piece} id={piece} movement={movement} onMovement={(id) => { choose(id); setPiece(piece); }} onOpen={open}
                isolated={isolated} onIsolate={() => setIsolated((on) => !on)}
              />
            ) : (
              <p className="mt-3 text-sm text-white/60">Toca una pieza para saber qué es y qué hace.</p>
            )}
            <label className="mt-5 block text-sm text-white/60">
              O búscala por nombre
              <select
                value={piece ?? ""} onChange={(e) => setPiece((e.target.value || null) as FacePieceId | null)}
                className="mt-2 block w-full max-w-sm rounded-full bg-white/[0.07] px-4 py-2.5 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&>option]:text-black"
              >
                <option value="">Elige una pieza…</option>
                {layerPieces(layer).map((id) => <option key={id} value={id}>{pieceName(id)}</option>)}
              </select>
            </label>
          </section>
        )}

        {measured.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold">La prueba del {formatShortDate(test!.measured_at)}{test!.measured_by ? ", en consulta" : ""}</h2>
            <ul className="mt-2 flex flex-col">
              {measured.map((m) => {
                const r = faceResult(test, m.id);
                return (
                  <li key={m.id} className="border-t border-white/10 last:border-b">
                    <button
                      type="button" aria-pressed={movement === m.id} onClick={() => choose(m.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg py-3 text-left text-sm transition outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 ${movement === m.id ? "font-semibold text-white" : "text-white/70"}`}
                    >
                      {m.name}
                      <span className="flex items-baseline gap-3">
                        {r?.weaker && <span className="text-xs font-normal text-white/55">menos el {sideName(r.weaker)}</span>}
                        <span className={r?.symmetry == null ? "text-xs font-normal text-white/60" : "w-14 text-right text-2xl font-light tabular-nums"} style={r?.symmetry == null ? undefined : { color: symmetryColor(r.symmetry) }}>
                          {r?.still ? "sin movimiento" : r ? percent(r.symmetry!) : "—"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section>
            <h2 className="mb-3 text-sm font-semibold">{measured.length ? "Otros ejercicios" : "Movimientos"}</h2>
            <div className="flex flex-wrap gap-2">
              {others.map((m) => (
                <button key={m.id} type="button" aria-pressed={movement === m.id} className={chip(movement === m.id)} onClick={() => choose(m.id)}>
                  {m.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <p className="text-xs leading-relaxed text-white/50 lg:mt-auto">
          No es la cara del paciente: es una genérica que repite la proporción medida entre los dos lados. El que más se movió se dibuja
          completo. Es un índice de seguimiento, no una escala clínica validada, y no ubica la lesión del nervio. Los músculos, nervios y
          huesos son un modelo anatómico genérico, unido a la piel para que se mueva con ella.{" "}
          <a href={ZANATOMY_CREDIT_URL} className="underline hover:text-white" target="_blank" rel="noreferrer">{FACE_CREDIT}</a>
        </p>
      </div>
    </div>
  );
}

/** Green did the whole movement; coral fell short. The same colors as on the face. */
const shareColor = (share: number) => (share >= 0.9 ? "#3fbfae" : painColor(3 + (1 - share) * 7));
const SIDE_LABEL = { right: "Derecho", left: "Izquierdo" };

/** The side that moved more is what the other is measured against: 100% doesn't say it is healthy. */
const isReference = (sides: Sides, side: keyof Sides) => sides[side] === 1 && sides[side === "left" ? "right" : "left"] < 1;

function SideBar({ side, sides }: { side: keyof Sides; sides: Sides }) {
  const share = sides[side];
  return (
    <div className="grid grid-cols-[5rem_1fr_5.5rem] items-center gap-3 text-sm">
      <dt className="text-white/75">{SIDE_LABEL[side]}</dt>
      <dd className="contents">
        <span className="h-2.5 overflow-hidden rounded-full bg-white/10">
          <span className="grow-x block h-full rounded-full" style={{ width: percent(share * 100), background: shareColor(share) }} />
        </span>
        <span className="text-right font-semibold tabular-nums">{isReference(sides, side) ? "Referencia" : percent(share * 100)}</span>
      </dd>
    </div>
  );
}

function SideLabel({ side, sides }: { side: keyof Sides; sides: Sides }) {
  const reference = isReference(sides, side);
  return (
    <>
      <span className="block text-xs text-white/70">{SIDE_LABEL[side]}</span>
      <span className={`block font-light tabular-nums ${reference ? "text-sm lg:text-lg" : "text-xl lg:text-3xl"}`} style={{ color: shareColor(sides[side]) }}>
        {reference ? "Referencia" : percent(sides[side] * 100)}
      </span>
    </>
  );
}

function changeText(first: number | null, last: number | null): string {
  if (first == null || last == null) return "En una de las dos pruebas no se movió ningún lado.";
  const points = Math.round(last) - Math.round(first);
  const change = faceChange(first, last, 2);
  const size = `${points > 0 ? "+" : ""}${points} ${Math.abs(points) === 1 ? "punto" : "puntos"}`;
  return change === "better" ? `${size}: mejoró.` : change === "worse" ? `${size}: empeoró.` : `${size}: sin cambio claro.`;
}

function PieceDetail({ id, movement, onMovement, onOpen, isolated, onIsolate }: {
  id: FacePieceId; movement: FaceMovementId; onMovement: (id: FaceMovementId) => void; onOpen: (layer: FaceLayer, id: FacePieceId) => void;
  isolated: boolean; onIsolate: () => void;
}) {
  const info = pieceInfo(id);
  if (!info) return null;
  const using = movementsUsing(id);
  const trainedBy = FACE_MOVEMENTS.filter((m) => m.id !== movement && using.includes(m.id));
  const nerve = info.nerve;
  const moves = info.layer === "nerve" ? movedBy(id) : [];
  const link = "text-left font-medium text-[#7fe9da] outline-none hover:text-white focus-visible:underline";
  return (
    <div className="fade-up mt-4 max-w-sm text-[15px] leading-relaxed text-white/75" role="status">
      <p className="text-lg font-semibold text-white">{pieceName(id)}</p>
      <p className="mt-1">{info.action}</p>
      {info.weak && <p className="mt-2"><span className="font-semibold text-white">Si falla:</span> {info.weak}</p>}
      {nerve && FACIAL_BRANCHES.has(nerve) && (
        <p className="mt-2">Lo mueve la <button type="button" className={link} onClick={() => onOpen("nerve", nerve)}>{pieceName(nerve).toLowerCase()} del nervio facial</button>.</p>
      )}
      {nerve && !FACIAL_BRANCHES.has(nerve) && (
        <p className="mt-2">Lo mueve: <button type="button" className={link} onClick={() => onOpen("nerve", nerve)}>{pieceName(nerve)}</button>.</p>
      )}
      {moves.length > 0 && (
        <p className="mt-2">
          Mueve:{" "}
          {moves.map((m, i) => (
            <span key={m}>{i > 0 && ", "}<button type="button" className={link} onClick={() => onOpen("muscle", m)}>{pieceName(m).toLowerCase()}</button></span>
          ))}.
        </p>
      )}
      {trainedBy.length > 0 && (
        <p className="mt-2">
          También trabaja en:{" "}
          {trainedBy.map((m, i) => (
            <span key={m.id}>{i > 0 && ", "}<button type="button" className={link} onClick={() => onMovement(m.id)}>{m.name.toLowerCase()}</button></span>
          ))}.
        </p>
      )}
      <button type="button" className={`${textButton} mt-3`} aria-pressed={isolated} onClick={onIsolate}>
        <Focus className="size-4" /> {isolated ? "Ver todo" : "Aislar"}
      </button>
    </div>
  );
}
