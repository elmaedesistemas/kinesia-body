// ui.tsx
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Controls that float over the 3D studio (pain map and face): always dark, whatever the theme.

const focus = "outline-none focus-visible:ring-2 focus-visible:ring-white/60";

export const chip = (on: boolean) =>
  `rounded-full px-3.5 py-2 text-sm font-medium transition ${focus} ${on ? "bg-primary text-white" : "bg-white/[0.07] text-white/85 hover:bg-white/15"}`;
export const mainButton = `inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white transition ${focus} hover:bg-primary-dark focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-40`;
export const textButton = `inline-flex items-center gap-1.5 rounded-full py-2 text-sm font-medium text-white/60 transition ${focus} hover:text-white`;

/** One choice among a few, as a pill. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    // On a phone the row may be wider than the screen: it scrolls sideways instead of being cut.
    <div className="flex max-w-full overflow-x-auto rounded-full bg-white/[0.07] p-1 [scrollbar-width:none] backdrop-blur-md" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition sm:px-3.5 sm:text-sm ${focus} ${value === o.key ? "bg-primary text-white" : "text-white/75 hover:text-white"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** From where the figure is seen. */
export function Views<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <div className="pointer-events-none flex flex-col items-end *:pointer-events-auto" role="group" aria-label="Vista">
      {options.map((v) => (
        <button key={v.key} type="button" aria-pressed={value === v.key} onClick={() => onChange(v.key)} className={`${textButton} px-3 py-1.5! aria-pressed:text-white`}>
          {v.label}
        </button>
      ))}
    </div>
  );
}

/** Dates in order, joined by a line; each dot has the color of its result. Across on a phone, down on a wide screen. */
export function DateLine({ label, dates, value, onChange }: { label: string; dates: { id: string | null; label: string; title: string; color: string }[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <div className="flex max-w-full items-start overflow-x-auto lg:max-h-[45vh] lg:flex-col lg:items-end lg:overflow-x-visible lg:overflow-y-auto lg:pr-1" role="group" aria-label={label}>
      {dates.map((d, i) => (
        <button
          key={d.id ?? "today"} type="button" title={d.title} aria-pressed={value === d.id} onClick={() => onChange(d.id)}
          className={`relative flex w-24 shrink-0 flex-col items-center gap-2 rounded-xl py-2 text-sm transition lg:w-auto lg:flex-row-reverse lg:gap-3 lg:px-2 lg:py-2.5 ${focus} ${value === d.id ? "font-semibold text-white" : "text-white/55 hover:text-white"}`}
        >
          {i > 0 && <span className="absolute top-[15px] right-1/2 h-px w-full bg-white/20 lg:top-auto lg:right-[15px] lg:bottom-1/2 lg:h-full lg:w-px" />}
          <span className={`relative size-4 rounded-full ring-4 transition ${value === d.id ? "ring-white/25" : "ring-stage"}`} style={{ background: d.color }} />
          {d.label}
        </button>
      ))}
    </div>
  );
}
