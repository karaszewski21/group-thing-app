import type { ReactNode } from "react";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** A `FormScreen` card of `SheetRow`s („Dla gości”, „Zawęź”), named by its heading. */
export function SheetRowsCard({
  title,
  headingId,
  note,
  children,
}: {
  title: string;
  headingId: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-3xl border border-line bg-paper">
      <div className="px-4 pt-4 pb-1.5 md:px-5">
        <h2 id={headingId} className="font-serif text-[19px] font-extrabold text-ink">
          {title}
        </h2>
        {note && <p className="mt-0.5 text-[13px] text-ink-soft">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** One row of a `SheetRowsCard`: icon, label with a hint, the current value
 * and „›”; a tap opens the row's sheet. `warn` shows the value as a problem. */
export function SheetRow({
  icon,
  iconClass,
  label,
  labelId,
  hint,
  value,
  warn = false,
  onOpen,
}: {
  icon: string;
  iconClass: string;
  label: string;
  /** Id of the label, for a host that names something else by it. */
  labelId?: string;
  hint: string;
  value: string;
  warn?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`flex min-h-16 w-full items-center gap-3 border-t border-line/60 px-4 py-2 text-left hover:bg-cream md:px-5 ${FOCUS_RING} focus-visible:-outline-offset-2`}
    >
      <span aria-hidden="true" className={`flex size-10.5 flex-none items-center justify-center rounded-[14px] text-[19px] ${iconClass}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span id={labelId} className="block text-[15px] font-extrabold text-ink">
          {label}
        </span>{" "}
        <span className="block text-[13px] text-ink-soft">{hint}</span>
      </span>
      <span className={`max-w-[45%] flex-none truncate text-[15px] font-extrabold ${warn ? "text-danger" : "text-primary-fg"}`}>
        <span className="sr-only">:</span>{" "}
        {value}
      </span>
      <span aria-hidden="true" className="flex-none text-lg text-ink-soft">
        ›
      </span>
    </button>
  );
}
