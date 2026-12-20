// PainMapEditor.tsx
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// The pain map tool, full screen: the body is the page and the texts float over it. The physio touches a muscle,
// reads what it is and marks how much it hurts. Earlier maps open read-only from the line of dates.

"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeft, EyeOff, Focus, Minus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { savePainMap, deletePainMap } from "@/app/(panel)/pain-actions";
import { ANATOMY_CREDIT, ANATOMY_CREDIT_URL, BODY_PIECES, LAYERS, PEELS, peelDepth, pieceInfo, ZANATOMY_CREDIT, ZANATOMY_CREDIT_URL, type Layer, type Peel } from "@/lib/anatomy";
import { formatDateTime, formatShortDate } from "@/lib/format";
import { MAX_MARKS, PAIN_QUALITIES, earlierIntensity, painColor, type PainMap, type PainMark, type PainQuality } from "@/lib/painMap";
import { DateLine, Segmented, Views, chip, mainButton, textButton } from "../studio/ui";
import type { BodyPoint, BodyView } from "./BodyViewer";

const BodyViewer = dynamic(() => import("./BodyViewer").then((m) => m.BodyViewer), {
  ssr: false,
  loading: () => <p className="grid size-full place-items-center text-sm text-white/55">Cargando el cuerpo…</p>,
});

const VIEWS: { key: BodyView; label: string }[] = [
  { key: "front", label: "Frente" },
  { key: "back", label: "Espalda" },
  { key: "right", label: "Derecha" },
  { key: "left", label: "Izquierda" },
];

const worstColor = (marks: PainMark[]) => painColor(Math.max(0, ...marks.map((m) => m.intensity)));

function fullName(node: string): string {
  const info = pieceInfo(node);
  return info ? [info.name, info.sideLabel].filter(Boolean).join(", ") : node;
}

const OPTIONS = BODY_PIECES.map((node) => ({ node, layer: node.split(":")[0] as Layer, name: fullName(node) })).sort((a, b) => a.name.localeCompare(b.name, "es"));

export function PainMapEditor({
  patientId,
  patientName,
  exitHref,
  maps: saved,
  canSave,
}: {
  patientId: string;
  patientName: string;
  exitHref: string;
  /** Newest first. */
  maps: PainMap[];
  /** Off in the demo: marks stay on screen. */
  canSave: boolean;
}) {
  // Today's map starts from the last one: usually it is the same place hurting more or less.
  const [marks, setMarks] = useState<PainMark[]>(saved[0]?.marks ?? []);
  const [dirty, setDirty] = useState(false);

  // The phone apps close this page with their own button, and ask first when this is set.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-unsaved", dirty);
    return () => document.documentElement.removeAttribute("data-unsaved");
  }, [dirty]);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [layer, setLayer] = useState<Layer>("muscle");
  const [view, setView] = useState<{ side: BodyView }>({ side: "front" });
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [peel, setPeel] = useState<Peel>("all");
  const [isolated, setIsolated] = useState<string | null>(null);
  const [point, setPoint] = useState<BodyPoint | null>(null);
  const [focus, setFocus] = useState<{ node: string } | null>(null);
  const [intensity, setIntensity] = useState(5);
  const [quality, setQuality] = useState<PainQuality | null>(null);
  const card = useRef<HTMLElement>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [pending, startTransition] = useTransition();

  const opened = saved.find((m) => m.id === openedId);
  const shown = opened ? opened.marks : marks;
  const before = opened ? saved[saved.indexOf(opened) + 1] : saved[0];
  const info = point && pieceInfo(point.node);
  const options = useMemo(() => OPTIONS.filter((o) => o.layer === layer), [layer]);

  function edit(next: PainMark[]) {
    setMarks(next);
    setDirty(true);
    setMessage({});
  }

  /** On a phone the texts are under the body: bring them into view, or the touch seems to do nothing. */
  function choose(next: BodyPoint | null) {
    setPoint(next);
    if (next && window.innerWidth < 1024) requestAnimationFrame(() => card.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
  }

  function change(index: number, by: number) {
    edit(marks.map((m, i) => (i === index ? { ...m, intensity: Math.max(0, Math.min(10, m.intensity + by)) } : m)));
  }

  function changeLayer(next: Layer) {
    setLayer(next);
    setPoint(null);
    setIsolated(null);
  }

  /** One muscle alone, the camera on it: to see a deep one whole. */
  function isolate(node: string | null) {
    setIsolated(node);
    if (node) setFocus({ node });
  }

  /** Goes to a piece: changes the layer and brings it back if it was hidden. */
  function show(node: string) {
    setLayer(node.split(":")[0] as Layer);
    setHidden((h) => new Set([...h].filter((n) => n !== node)));
    setFocus({ node });
  }

  function addMark() {
    if (!point) return;
    edit([...marks, { ...point, intensity, quality }]);
    setPoint(null);
    setQuality(null);
  }

  function save() {
    startTransition(async () => {
      const result = await savePainMap(patientId, marks);
      setMessage(result);
      if (result.success) setDirty(false);
    });
  }

  function remove(map: PainMap) {
    if (!window.confirm(`¿Borrar el mapa del ${formatDateTime(map.created_at)}? No se puede deshacer.`)) return;
    startTransition(async () => {
      const result = await deletePainMap(patientId, map.id);
      setMessage(result);
      if (result.success) setOpenedId(null);
    });
  }

  const dates = [...saved].reverse();

  return (
    <div className="stage-page relative flex flex-1 flex-col bg-stage text-white">
      <div className="stage-light relative h-[50vh] min-h-80 lg:absolute lg:inset-0 lg:h-auto">
        <BodyViewer
          layer={layer} view={view} hidden={hidden} selected={point?.node ?? null} focus={focus} marks={shown}
          peel={peelDepth(peel)} isolated={isolated}
          onPick={choose} onFocused={choose}
        />
      </div>

      {/* The column lets touches through to the body, except on its own controls. */}
      <div className="relative z-10 flex flex-col gap-8 px-5 py-6 sm:px-8 lg:pointer-events-none lg:absolute lg:inset-y-0 lg:left-0 lg:w-[27rem] lg:overflow-y-auto lg:py-8 lg:*:pointer-events-auto">
        <Link
          href={exitHref}
          onClick={(e) => {
            if (dirty && canSave && !window.confirm("Hay cambios sin guardar. ¿Salir de todos modos?")) e.preventDefault();
          }}
          className={`${textButton} app-hide -my-2 w-fit`}
        >
          <ArrowLeft className="size-4" /> {patientName}
        </Link>

        {info && point ? (
          <section key={point.node} ref={card} className="fade-up flex scroll-mb-6 flex-col gap-6">
            <div>
              {info.sideLabel && <p className="text-sm text-white/55 first-letter:uppercase">{info.sideLabel}</p>}
              <h1 className="mt-1 text-4xl font-semibold tracking-tight text-balance">{info.name}</h1>
              {info.action && <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-white/70">{info.action}</p>}
            </div>
            {!opened && (
              <>
                <div>
                  <h2 className="mb-3 text-sm font-semibold">¿Cuánto duele?</h2>
                  <div className="flex items-end gap-4">
                    <span className="w-16 text-6xl leading-none font-light tabular-nums" style={{ color: painColor(intensity) }}>{intensity}</span>
                    <div className="relative flex h-12 flex-1 items-end gap-1">
                      {Array.from({ length: 11 }, (_, n) => (
                        <span
                          key={n} className="flex-1 rounded-full transition-colors"
                          style={{ height: `${28 + n * 7.2}%`, background: n <= intensity ? painColor(n) : "rgba(255,255,255,.12)" }}
                        />
                      ))}
                      <input
                        type="range" min={0} max={10} step={1} value={intensity} aria-label="Dolor de 0 a 10"
                        onChange={(e) => setIntensity(Number(e.target.value))}
                        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                      <span className="pointer-events-none absolute -inset-2 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-white/60" />
                    </div>
                  </div>
                </div>
                <div>
                  <h2 className="mb-3 text-sm font-semibold">¿Cómo es el dolor?</h2>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(PAIN_QUALITIES) as PainQuality[]).map((q) => (
                      <button key={q} type="button" aria-pressed={quality === q} className={chip(quality === q)} onClick={() => setQuality(quality === q ? null : q)}>
                        {PAIN_QUALITIES[q]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {!opened && (
                <button type="button" className={mainButton} onClick={addMark} disabled={marks.length >= MAX_MARKS}>
                  Marcar dolor aquí
                </button>
              )}
              {(info.layer === "muscle" || info.layer === "nerve" || info.layer === "joint") && (
                <button type="button" className={textButton} aria-pressed={isolated === point.node} onClick={() => isolate(isolated === point.node ? null : point.node)}>
                  <Focus className="size-4" /> {isolated === point.node ? "Ver todo" : "Aislar"}
                </button>
              )}
              {info.layer !== "skin" && !isolated && (
                <button type="button" className={textButton} onClick={() => { setHidden(new Set([...hidden, point.node])); setPoint(null); }}>
                  <EyeOff className="size-4" /> Ver debajo
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="fade-up">
            <h1 className="text-5xl leading-[1.05] font-light tracking-tight sm:text-6xl">
              {opened ? <>Así dolía el <strong className="block font-semibold">{formatShortDate(opened.created_at)}</strong></> : <>Señala dónde <strong className="block font-semibold">duele</strong></>}
            </h1>
            <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-white/60">
              {opened ? "Este mapa es solo para consultar. Vuelve a Hoy para marcar." : "Arrastra para girar el cuerpo y toca un músculo para saber qué es."}
            </p>
          </section>
        )}

        <section className="flex flex-col gap-3">
          {shown.length === 0 ? (
            <p className="text-sm text-white/50">Sin puntos de dolor.</p>
          ) : (
            <ul className="flex flex-col">
              {shown.map((m, i) => {
                const earlier = earlierIntensity(before, m.node);
                return (
                  <li key={i} className="group flex items-center gap-3 border-t border-white/10 py-3 last:border-b">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-3.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-white/60" onClick={() => show(m.node)}>
                      <span className="w-7 text-center text-2xl font-light tabular-nums" style={{ color: painColor(m.intensity) }}>{m.intensity}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{fullName(m.node)}</span>
                        <span className="block text-xs text-white/55">
                          {[m.quality && PAIN_QUALITIES[m.quality], before && (earlier == null ? "nuevo" : earlier !== m.intensity && `antes ${earlier}`)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                    {!opened && (
                      <span className="flex items-center">
                        <button type="button" aria-label={`Menos dolor en ${fullName(m.node)}`} disabled={m.intensity === 0} className={stepButton} onClick={() => change(i, -1)}><Minus className="size-4" /></button>
                        <button type="button" aria-label={`Más dolor en ${fullName(m.node)}`} disabled={m.intensity === 10} className={stepButton} onClick={() => change(i, 1)}><Plus className="size-4" /></button>
                        <button type="button" aria-label={`Quitar ${fullName(m.node)}`} className={stepButton} onClick={() => edit(marks.filter((_, j) => j !== i))}><X className="size-4" /></button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {opened ? (
            canSave && (
              <button type="button" className={`${textButton} self-start`} disabled={pending} onClick={() => remove(opened)}>
                <Trash2 className="size-4" /> Borrar este mapa
              </button>
            )
          ) : canSave ? (
            <button type="button" className={`${point ? chip(false) : mainButton} self-start`} onClick={save} disabled={pending || (marks.length === 0 && saved.length === 0)}>
              {pending ? "Guardando…" : "Guardar el mapa de hoy"}
            </button>
          ) : (
            <p className="text-xs text-white/50">En la demo los puntos no se guardan.</p>
          )}
          {message.error && <p role="alert" className="text-sm text-[#ff9b86]">{message.error}</p>}
          {message.success && <p role="status" className="text-sm text-[#7fe9da]">{message.success}</p>}
        </section>

        <label className="flex flex-col gap-2 text-sm">
          <span className="text-white/55">O búscalo por nombre</span>
          <select
            className="w-full rounded-full border-0 bg-white/[0.07] px-4 py-2.5 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&>option]:bg-[#12181a]"
            value={options.some((o) => o.node === point?.node) ? point!.node : ""}
            onChange={(e) => e.target.value && show(e.target.value)}
          >
            <option value="">Elige una zona…</option>
            {options.map((o) => <option key={o.node} value={o.node}>{o.name}</option>)}
          </select>
        </label>

        <p className="text-xs leading-relaxed text-white/45 lg:mt-auto">{credit}</p>
      </div>

      {/* Over the body: what is seen and from where. Only the controls take touches: the rest goes to the body. */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-col items-end gap-2 *:pointer-events-auto sm:top-6 sm:right-6 sm:left-auto">
        <Segmented label="Capa" options={LAYERS} value={layer} onChange={changeLayer} />
        {layer === "muscle" && !isolated && <Segmented label="Músculos que se ven" options={PEELS} value={peel} onChange={setPeel} />}
        {isolated && (
          <button type="button" className={chip(true)} onClick={() => isolate(null)}>
            <Focus className="mr-1.5 inline size-3.5" />Ver todo el cuerpo
          </button>
        )}
        <Views options={VIEWS} value={view.side} onChange={(side) => setView({ side })} />
        {hidden.size > 0 && (
          <button type="button" className={chip(false)} onClick={() => setHidden(new Set())}>
            <RotateCcw className="mr-1.5 inline size-3.5" />Devolver {hidden.size} {hidden.size === 1 ? "músculo" : "piezas"}
          </button>
        )}
      </div>

      <div className="z-10 px-5 pb-8 sm:px-8 lg:absolute lg:right-6 lg:bottom-6 lg:p-0">
        {dates.length > 0 && (
          <DateLine
            label="Mapas guardados" value={openedId}
            onChange={(id) => { setOpenedId(id); setPoint(null); setMessage({}); }}
            dates={[
              ...dates.map((m) => ({ id: m.id as string | null, label: formatShortDate(m.created_at), title: formatDateTime(m.created_at), color: worstColor(m.marks) })),
              { id: null, label: "Hoy", title: "Hoy", color: worstColor(marks) },
            ]}
          />
        )}
      </div>
    </div>
  );
}

const stepButton =
  "grid size-8 place-items-center rounded-full text-white/50 transition outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-25";

const credit = (
  <>
    Modelo modificado de{" "}
    <a href={ANATOMY_CREDIT_URL} target="_blank" rel="noreferrer" className="underline hover:text-white">{ANATOMY_CREDIT}</a> y{" "}
    <a href={ZANATOMY_CREDIT_URL} target="_blank" rel="noreferrer" className="underline hover:text-white">{ZANATOMY_CREDIT}</a>.
  </>
);
