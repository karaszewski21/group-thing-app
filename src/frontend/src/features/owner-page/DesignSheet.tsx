import { Lock, Palette } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { nextIndex } from "../../components/shared/rovingIndex";
import { Link } from "../../routing/navigation";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { ColorsTab } from "../editor/ColorsTab";
import type { LayoutOption } from "../editor/LayoutTab";
import { useOwnerPageEditing } from "./ownerPageEditing";
import type { Design } from "./useDesignSheet";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const SAVE_FALLBACK = "Nie udało się zapisać. Spróbuj ponownie.";

/** The owner's "Zmień design" on the banner's top-right corner (`className`
 * places it); nothing for a visitor. Small, with a 44 px hit area. */
export function DesignButton({ className = "" }: { className?: string }) {
  const editing = useOwnerPageEditing();
  if (!editing) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={editing.openDesign}
      className={`z-[2] flex min-h-8 items-center gap-1 rounded-full bg-paper/95 px-2.5 text-[12px] font-extrabold text-ink shadow-md after:absolute after:-inset-1.5 after:content-[''] hover:bg-paper lg:min-h-9 lg:px-3 lg:text-[13px] ${FOCUS_RING} ${className}`}
    >
      <Palette aria-hidden="true" className="h-3.5 w-3.5 text-primary-fg" strokeWidth={2.2} />
      Zmień design
    </button>
  );
}

/** Layouts this page cannot take, shown locked next to its own ones; each
 * card leads to where they are (e.g. founding an Organization). */
export interface LockedLayouts {
  layouts: LayoutOption[];
  to: string;
  /** Under each card's name, e.g. "dla organizacji". */
  badge: string;
}

interface LayoutCardsProps {
  value: string;
  options: LayoutOption[];
  onSelect: (key: string) => void;
  locked?: LockedLayouts;
}

/** A locked layout: its sketch dimmed under a lock, a link to where it is. */
function LockedCard({ layout, to, badge }: { layout: LayoutOption; to: string; badge: string }) {
  return (
    <li className="flex-none">
      <Link
        to={to}
        aria-label={`${layout.label} — ${badge}`}
        title={layout.description}
        className={`flex w-[104px] flex-col gap-1.5 rounded-2xl border-[1.5px] border-dashed border-line-strong bg-cream p-[7px] text-left ${FOCUS_RING}`}
      >
        <span className="relative block">
          <img src={layout.thumbnail.src} alt="" className="w-full rounded-[10px] bg-cream opacity-45 grayscale" />
          <span
            aria-hidden="true"
            className="absolute inset-0 m-auto flex h-8 w-8 items-center justify-center rounded-full bg-paper text-ink-soft shadow-md"
          >
            <Lock className="h-[15px] w-[15px]" strokeWidth={2.4} />
          </span>
        </span>
        <span className="text-[13.5px] leading-tight font-extrabold text-ink-soft">{layout.label}</span>
        <span className="-mt-1 text-[11px] leading-tight font-bold text-accent-fg">{badge}</span>
      </Link>
    </li>
  );
}

/** The layouts as small cards in one scrolling row, a radio group (arrows move and select). */
function LayoutCards({ value, options, onSelect, locked }: LayoutCardsProps) {
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextIndex(event.key, index, options.length);
    if (next === null) return;
    event.preventDefault();
    onSelect(options[next].key);
    cardRefs.current[next]?.focus();
  }

  const radios = (
    <div
      role="radiogroup"
      aria-label="Układ strony"
      className={
        locked
          ? "flex flex-none gap-2"
          : "-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0"
      }
    >
      {options.map((layout, index) => {
        const selected = layout.key === value;
        return (
          <button
            key={layout.key}
            ref={(element) => {
              cardRefs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={layout.label}
            title={layout.description}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(layout.key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`flex w-[104px] flex-none flex-col ${locked ? "" : "lg:w-auto"} gap-1.5 rounded-2xl p-[7px] text-left ${FOCUS_RING} ${
              selected ? "border-2 border-primary bg-primary-soft" : "border-[1.5px] border-line bg-paper"
            }`}
          >
            <img src={layout.thumbnail.src} alt="" className="w-full rounded-[10px] bg-cream" />
            <span className="flex items-center justify-between text-[13.5px] font-extrabold text-ink">
              {layout.label}
              {layout.recommended && (
                <span aria-label="polecany" className="text-[11px] text-accent-fg">
                  ★
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
  if (!locked) return radios;
  // One scrolling row: the page's own layouts, then the locked ones.
  return (
    <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
      {radios}
      <ul aria-label={`Układy ${locked.badge}`} className="flex flex-none gap-2">
        {locked.layouts.map((layout) => (
          <LockedCard key={layout.key} layout={layout} to={locked.to} badge={locked.badge} />
        ))}
      </ul>
    </div>
  );
}

interface DesignSheetProps {
  /** `null` while the data the cards need is loading. */
  layouts: LayoutOption[] | null;
  /** Under the layouts, e.g. where more layouts are. */
  layoutNote?: ReactNode;
  /** Layouts shown locked after the page's own. */
  lockedLayouts?: LockedLayouts;
  value: Design;
  dirty: boolean;
  onChange: (design: Design) => void;
  /** Saves the choice and closes the sheet; rejects with a Polish message. */
  onSave: () => Promise<void>;
  onClose: () => void;
}

/** The bottom sheet with the layout cards and the palettes. The page above
 * it already shows the choice; "Zapisz design" stores it, "Anuluj" drops it. */
export function DesignSheet({ layouts, layoutNote, lockedLayouts, value, dirty, onChange, onSave, onClose }: DesignSheetProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : SAVE_FALLBACK);
      setSaving(false);
    }
  }

  function change(next: Design) {
    setError(null);
    onChange(next);
  }

  return (
    <ModalSheet
      title="Zmień design"
      subtitle="Strona zmienia się od razu"
      size="side"
      onClose={() => (saving ? undefined : onClose())}
    >
      <fieldset disabled={saving} aria-busy={saving} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 font-sans">
        <p className="text-[14px] font-extrabold text-ink">Układ</p>
        {layouts ? (
          <LayoutCards
            value={value.pageLayout}
            options={layouts}
            onSelect={(pageLayout) => change({ ...value, pageLayout })}
            locked={lockedLayouts}
          />
        ) : (
          <p className="text-[12.5px] text-ink-soft">Wczytywanie układów…</p>
        )}
        {layoutNote && <div className="rounded-2xl bg-accent-soft px-3 py-2.5 text-[12.5px] leading-snug text-ink">{layoutNote}</div>}
        <ColorsTab compact theme={value.theme} onChange={(theme) => change({ ...value, theme })} />
      </fieldset>
      {error && (
        <div role="alert" className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-[13px] font-semibold text-danger">
          {error}
        </div>
      )}
      <div className="sticky -bottom-5 mt-4 -mb-5 flex gap-2.5 bg-paper pt-3 pb-5 lg:bottom-0 lg:mb-0 lg:border-t lg:border-line lg:pb-6">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={`min-h-[52px] rounded-full border-[1.5px] border-line bg-paper px-5 text-[16px] font-extrabold text-ink disabled:opacity-50 ${FOCUS_RING}`}
        >
          Anuluj
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className={`min-h-[52px] flex-1 rounded-full bg-primary px-5 text-[16px] font-extrabold text-on-primary disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`}
        >
          {saving ? "Zapisywanie…" : "Zapisz design"}
        </button>
      </div>
    </ModalSheet>
  );
}
