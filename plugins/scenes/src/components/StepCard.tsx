import { useId, type ReactNode } from "react";

interface StepCardProps {
  number: number;
  title: string;
  /** One line under the title: what the step holds now. */
  summary: string;
  open: boolean;
  done: boolean;
  /** Not reachable yet (no photo chosen): the header stays visible but does nothing. */
  locked?: boolean;
  /** Opens the step; absent when every step is shown at once. */
  onOpen?: () => void;
  /** „Dalej: …” at the end of an open step on a wide screen (the phone has the bottom bar). */
  next?: { label: string; onClick: () => void };
  children: ReactNode;
}

/** One step of the own-scene editor: a disclosure header and, when open, its fields. */
export function StepCard({ number, title, summary, open, done, locked = false, onOpen, next, children }: StepCardProps) {
  const id = useId();
  return (
    <section className={`step-card${open ? " step-card--open" : ""}${locked ? " step-card--locked" : ""}`} aria-labelledby={`${id}-title`}>
      <h3 className="step-heading">
        <button
          type="button"
          className="step-head"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          aria-disabled={locked || undefined}
          onClick={() => {
            if (!locked) onOpen?.();
          }}
        >
          <span className={`step-num${done ? " step-num--done" : ""}`} aria-hidden="true">
            {done ? "✓" : number}
          </span>
          <span className="step-text">
            <span id={`${id}-title`} className="step-title">
              {title}
            </span>
            <span className="step-summary">{summary}</span>
          </span>
          {onOpen && (
            <svg
              className="step-chevron"
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          )}
        </button>
      </h3>
      {open && (
        <div id={`${id}-body`} className="step-body">
          {children}
          {next && (
            <button type="button" className="big-button step-next" onClick={next.onClick}>
              {next.label}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
