import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { useChatSafety } from "../../hooks/useChatSafety";
import { ReportSheet } from "./ReportSheet";

const MENU_ITEM_CLASS =
  "flex w-full items-center gap-2.5 rounded-[11px] px-3 py-2.5 text-left text-sm font-bold hover:bg-cream focus-visible:outline-2 focus-visible:outline-focus-ring";

/** The „⋯” menu of a 1:1 chat header: „Zablokuj {name}” (left out once the
 * caller blocked them) and „Zgłoś do administratora”. Esc, Tab or a click
 * outside close it; focus goes back to the button, which the confirm
 * dialog and the report sheet then return focus to as well. */
export function ThreadActionsMenu({
  conversationId,
  name,
  canBlock,
}: {
  conversationId: string;
  name: string;
  canBlock: boolean;
}) {
  const { block } = useChatSafety();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"block" | "report" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const closeOnOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  // Focus is on the button before the dialog mounts, so the dialog returns it there.
  const choose = (next: "block" | "report") => {
    setOpen(false);
    triggerRef.current?.focus();
    setDialog(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      const current = items.indexOf(document.activeElement as HTMLElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(current + step + items.length) % items.length]?.focus();
    }
  };

  return (
    <div ref={rootRef} onKeyDown={onKeyDown} className="relative flex-none">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="Więcej opcji"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="flex h-9 w-9 items-center justify-center rounded-full text-lg font-extrabold text-ink-soft hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Więcej opcji"
          className="absolute top-full right-0 z-20 mt-1.5 min-w-[230px] rounded-2xl border border-line bg-paper p-1.5 shadow-[0_16px_34px_-16px_rgba(30,46,39,0.45)]"
        >
          {canBlock && (
            <button role="menuitem" type="button" onClick={() => choose("block")} className={`${MENU_ITEM_CLASS} text-danger`}>
              🚫 Zablokuj {name}
            </button>
          )}
          <button role="menuitem" type="button" onClick={() => choose("report")} className={`${MENU_ITEM_CLASS} text-ink`}>
            ⚑ Zgłoś do administratora
          </button>
        </div>
      )}
      {dialog === "block" && (
        <ConfirmDeleteDialog
          title={`Zablokować ${name}?`}
          body="Ta osoba nie będzie mogła do Ciebie pisać ani zaczynać nowych rozmów. Rezerwacje i zamiany działają jak dotąd. Odblokujesz ją w Konto → Wiadomości → Zablokowane osoby."
          confirmLabel="Zablokuj"
          busyLabel="Blokowanie…"
          fallbackError="Nie udało się zablokować — spróbuj ponownie"
          onConfirm={async () => {
            await block(conversationId);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "report" && (
        <ReportSheet conversationId={conversationId} name={name} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
