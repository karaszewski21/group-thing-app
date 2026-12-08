import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CloseIcon } from "./appIcons";
import { useRegisterOpenSheet } from "./openSheets";
import { trapFocus } from "./trapFocus";

/**
 * Shared bottom-sheet chrome for term-page dialogs and app-wide prompts —
 * dim overlay (click to close), a rounded-top card that stops the
 * close-click from bubbling, and a title row with a ✕ button. Esc on the
 * dialog closes it unless a child already handled the key
 * (`preventDefault`). Tab/Shift+Tab wrap within the sheet. Focus moves in on open and, on close, back to the
 * element that had it, or to `main` when that element is gone.
 * `registerAsPageSheet={false}` keeps a sheet out of the open-sheet count
 * (for the app-wide host that waits on that count).
 * `size="wide"` is a large centered dialog on desktop and full height on a
 * phone; its body is a flex child that can host a full-height iframe. While
 * it is open the page under it does not scroll (`overflow: hidden` on `html`).
 * `size="side"` is the default sheet that on a wide screen becomes a full-height
 * panel on the right over an undimmed page, for choices the page previews live.
 * `subtitle` sits under the title and `headerActions` before ✕. The dialog
 * is named by `ariaLabel`, else by its title heading. Text starts left even
 * when the sheet is opened from a centered block.
 */
export function ModalSheet({
  title,
  ariaLabel,
  onClose,
  registerAsPageSheet = true,
  size = "default",
  subtitle,
  headerActions,
  children,
}: {
  title: ReactNode;
  ariaLabel?: string;
  onClose: () => void;
  registerAsPageSheet?: boolean;
  size?: "default" | "wide" | "side";
  subtitle?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const wide = size === "wide";
  const side = size === "side";
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Captured on first render, before a child's autoFocus moves focus; no document on the server.
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  useRegisterOpenSheet(registerAsPageSheet);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus();
      } else {
        document.querySelector<HTMLElement>("main")?.focus();
      }
    };
  }, [opener]);

  // A wide sheet covers the whole phone screen, so the page under it must
  // not scroll or keep its scrollbar strip; the previous value comes back on close.
  useEffect(() => {
    if (!wide) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [wide]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      trapFocus(event, dialogRef.current);
      return;
    }
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  }

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-end justify-center bg-scrim min-[520px]:items-center ${
        side ? "lg:items-stretch lg:justify-end lg:bg-transparent" : ""
      }`}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel === undefined ? titleId : undefined}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className={
          wide
            ? "flex h-dvh w-full flex-col bg-paper text-left outline-none min-[520px]:h-[90vh] min-[520px]:max-w-[1100px] min-[520px]:rounded-[24px]"
            : `max-h-[88vh] w-full max-w-[430px] overflow-y-auto rounded-t-[24px] bg-paper p-5 text-left outline-none min-[520px]:max-h-[80vh] min-[520px]:rounded-[24px] ${
                side
                  ? "lg:h-dvh lg:max-h-none lg:max-w-[420px] lg:rounded-none lg:border-l lg:border-line lg:p-6 lg:pb-0 lg:shadow-[-24px_0_48px_-28px_var(--color-scrim)]"
                  : ""
              }`
        }
      >
        <div
          className={
            wide
              ? "flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3"
              : "mb-4 flex items-center justify-between"
          }
        >
          <div className="min-w-0">
            <h3 id={titleId} className={`font-serif text-lg font-semibold text-ink${wide ? " truncate" : ""}`}>{title}</h3>
            {subtitle && <p className="truncate text-sm text-ink-soft">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-cream text-ink-soft hover:bg-danger-soft hover:text-danger"
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        {wide ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
      </div>
    </div>
  );
}
