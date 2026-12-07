import { useEffect, useId, useRef, useState, type ReactNode } from "react";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

interface ClampedTextProps {
  children: ReactNode;
  /** The fade's end color, the background behind the text, e.g. `to-cream`. */
  fadeTo: string;
  /** The button's colors, e.g. on the primary-colored page. */
  buttonClassName?: string;
  className?: string;
}

/** A long text shown as its first four lines (at the 15 px body size) with a
 * fade and "Czytaj więcej ↓", which unfolds the rest in place ("Zwiń ↑"
 * folds it again). A text that fits shows whole, without the button; whether
 * it fits is measured in the browser, so the server renders it folded. */
export function ClampedText({ children, fadeTo, buttonClassName = "bg-primary-soft text-primary-fg", className = "" }: ClampedTextProps) {
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || open) return;
    const measure = () => setOverflows(body.scrollHeight > body.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [open, children]);

  return (
    <div className={`text-[15px] ${className}`}>
      <div id={bodyId} ref={bodyRef} className={`relative ${open ? "" : "max-h-[6.5em] overflow-hidden"}`}>
        {children}
        {overflows && !open && (
          <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-b from-transparent ${fadeTo}`} />
        )}
      </div>
      {(overflows || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className={`mt-2 min-h-11 rounded-full px-4 text-[14px] font-extrabold ${buttonClassName} ${FOCUS_RING}`}
        >
          {open ? "Zwiń ↑" : "Czytaj więcej ↓"}
        </button>
      )}
    </div>
  );
}
