import { BOOKING_SECTION, BOOKING_SECTION_HEADING } from "../../../components/shared/bookingSectionStyles";
import type { NeededItemRowVM } from "./termSectionTypes";

/** The item name keeps the full width; who brings it, or the pledge button,
 * sits underneath so long names and long family names never squeeze. */
function NeededItemRow({ row }: { row: NeededItemRowVM }) {
  const hasFooter = row.subtitle != null || row.inlineActions.length > 0;
  return (
    <div className="py-3.5">
      <div className="text-base leading-snug wrap-break-word">{row.title}</div>
      {hasFooter && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {row.subtitle != null && (
            <small className="max-w-full rounded-full bg-teal-soft px-3 py-1.5 text-[13px] font-extrabold wrap-break-word text-ink">
              {row.subtitle}
            </small>
          )}
          {row.inlineActions.map((a) => (
            <button
              key={a.key}
              type="button"
              className="ml-auto min-h-10 rounded-full border-2 border-accent bg-accent-soft px-3.5 text-sm font-extrabold whitespace-nowrap text-accent-fg disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              disabled={a.disabled}
              aria-label={a.ariaLabel}
              onClick={a.onClick}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Co przynieść?" card — the Term's needed items and who brings each;
 * row data and click handlers come entirely from the caller. */
export function NeededItemsSection({ rows }: { rows: NeededItemRowVM[] }) {
  return (
    <section className={`${BOOKING_SECTION} pb-1.5`} aria-labelledby="term-needed-heading">
      <h2 id="term-needed-heading" className={BOOKING_SECTION_HEADING}>
        Co przynieść?
      </h2>
      <p className="mt-0.5 text-[13.5px] text-ink-soft">Zgłoś się, jeśli możesz coś przynieść na te zajęcia.</p>
      <div className="mt-1.5 divide-y divide-line">
        {rows.map((row) => (
          <NeededItemRow key={row.key} row={row} />
        ))}
      </div>
    </section>
  );
}
