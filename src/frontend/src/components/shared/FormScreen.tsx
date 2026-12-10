import { useEffect, useId, useRef, type ReactNode } from "react";
import { Link } from "../../routing/navigation";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** A create/edit form on its own screen („‹ Nowy termin”): a top bar with the
 * way back and the title, one column of cards and a `FormSubmitBar` at the
 * end, in a region named by the title. On a phone PublicLayout hides the
 * app's bars for it, the top bar stays
 * at the top and the submit bar at the bottom of the screen. `wide` widens
 * the screen for a form that lays itself out in columns on a wide screen. */
export function FormScreen({
  title,
  backTo,
  backLabel,
  wide = false,
  children,
}: {
  title: string;
  backTo: string;
  /** The back link's accessible name. */
  backLabel: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  const width = wide ? "max-w-180 lg:max-w-260" : "max-w-180";
  return (
    <section aria-labelledby={titleId} className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 border-b border-line bg-paper max-[899.98px]:shadow-none">
        <div className={`mx-auto flex min-h-15 w-full ${width} items-center gap-1.5 px-1.5 md:px-4`}>
          <Link
            to={backTo}
            aria-label={backLabel}
            className={`flex size-11 flex-none items-center justify-center rounded-full text-ink hover:bg-cream ${FOCUS_RING}`}
          >
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 id={titleId} className="min-w-0 truncate font-serif text-xl font-extrabold text-ink">{title}</h1>
        </div>
      </div>
      <div className={`mx-auto flex w-full ${width} flex-1 flex-col gap-3.5 px-4 pt-3.5 lg:pt-5`}>{children}</div>
    </section>
  );
}

/** One card of a `FormScreen`, named by its heading; `note` sits under it. */
export function FormCard({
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
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-3xl border border-line bg-paper p-4 md:p-5">
      <div>
        <h2 id={headingId} className="font-serif text-[19px] font-extrabold text-ink">
          {title}
        </h2>
        {note && <p className="mt-0.5 text-[13px] text-ink-soft">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** The bottom of a `FormScreen`: the save error, a one-line summary — what is
 * still missing, or what will be saved — and the submit button. While input
 * is missing the button stays focusable (`aria-disabled`) and is described
 * by the summary; only a running save disables it. Stuck to the bottom of
 * the screen on a phone. */
export function FormSubmitBar({
  label,
  busy,
  ready,
  summary,
  error,
  summaryId,
  onClick,
  errorAction,
  note,
  tone = "mint",
  secondary,
}: {
  label: string;
  busy: boolean;
  ready: boolean;
  summary: string;
  error: string | null;
  summaryId: string;
  /** Leave out for a submit button of the surrounding form. */
  onClick?: () => void;
  /** A way out shown after the error, e.g. a link to the list. */
  errorAction?: ReactNode;
  /** A line above the summary, e.g. what saving changes. */
  note?: string;
  /** `orange` (dark text) for an offer in points. */
  tone?: "mint" | "orange";
  /** A second, quieter action under the button, e.g. saving a draft. */
  secondary?: ReactNode;
}) {
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-auto border-t border-line bg-paper px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-[0_-10px_24px_-18px_rgba(19,38,29,0.45)] min-[900px]:static min-[900px]:mx-0 min-[900px]:mb-6 min-[900px]:rounded-3xl min-[900px]:border min-[900px]:shadow-none">
      {error && (
        <p ref={errorRef} role="alert" tabIndex={-1} className="mb-3 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
          {error}
          {errorAction && <>{" "}{errorAction}</>}
        </p>
      )}
      {note && <p className="mb-1.5 text-center text-[12.5px] text-ink-soft">{note}</p>}
      <p id={summaryId} className={`mb-2 text-center text-[13.5px] font-extrabold ${ready ? "text-primary-fg" : "text-ink-soft"}`}>
        {summary}
      </p>
      <button
        type={onClick ? "button" : "submit"}
        onClick={onClick}
        disabled={busy}
        aria-disabled={!busy && !ready ? true : undefined}
        aria-describedby={summaryId}
        className={`min-h-14 w-full rounded-full px-5 text-[17px] font-extrabold disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ${
          tone === "orange" ? "bg-orange text-ink" : "bg-mint text-white"
        } ${FOCUS_RING}`}
      >
        {busy ? "Zapisywanie…" : label}
      </button>
      {secondary && <div className="mt-1">{secondary}</div>}
    </div>
  );
}
