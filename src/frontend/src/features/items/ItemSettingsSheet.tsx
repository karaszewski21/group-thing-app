import { useId, type ReactNode } from "react";
import type { ItemVisibility } from "../../api/itemListingPreferences";
import { PencilIcon } from "../../components/shared/appIcons";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { Link } from "../../routing/navigation";
import { capitalize, ITEM_MODES, type ItemMode } from "../../utils/appHelpers";
import { FeaturedToggle } from "./FeaturedToggle";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const MODE_HINT: Record<ItemMode, string> = {
  "oddam": "Za darmo, komuś, kto potrzebuje",
  "zamienię": "Na inną rzecz — wybierzesz z propozycji",
  "za punkty": "Ktoś odbierze ją za punkty",
};

/** The picked mode card: its solid tone on the icon and a matching ring. */
const MODE_ON: Record<ItemMode, { card: string; dot: string }> = {
  "oddam": { card: "border-primary bg-primary-soft", dot: "border-[7px] border-primary" },
  "zamienię": { card: "border-accent bg-accent-soft", dot: "border-[7px] border-accent-fg" },
  "za punkty": { card: "border-orange bg-orange/10", dot: "border-[7px] border-orange" },
};

const VISIBILITY: { value: ItemVisibility; label: string; hint: string }[] = [
  { value: "PUBLIC", label: "Publiczna", hint: "Widzą ją wszyscy w wyszukiwaniu i w grupach." },
  { value: "PRIVATE", label: "Prywatna", hint: "Widzą ją tylko osoby z Twoich prywatnych grup." },
];

const NO_MODE_HINT = "Wybierz, czy oddajesz, czy zamieniasz — wtedy inni zobaczą rzecz.";

/** The „⋯” sheet of one of the owner's items: what happens to it (Oddam,
 * Zamienię, Za punkty), who sees it and the star, then Edytuj and Usuń.
 * Edytuj sits in the header, beside ✕. Every choice saves at once, like
 * the tile's controls did. While the item
 * is reserved its mode and visibility stay as they are. */
export function ItemSettingsSheet({
  itemName,
  subtitle,
  mode,
  visibility,
  featured,
  locked,
  editPath,
  onMode,
  onVisibility,
  onFeatured,
  onDelete,
  onClose,
  decision,
}: {
  itemName: string;
  subtitle: string;
  mode: ItemMode | null;
  visibility: ItemVisibility;
  featured: boolean;
  locked: boolean;
  editPath: string;
  onMode: (mode: ItemMode) => void;
  onVisibility: (visibility: ItemVisibility) => void;
  onFeatured: (featured: boolean) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
  /** What waits for the owner first: a reservation to settle, swap offers. */
  decision?: ReactNode;
}) {
  const id = useId();
  return (
    <ModalSheet
      title={itemName}
      subtitle={subtitle}
      onClose={onClose}
      headerActions={
        <Link
          to={editPath}
          className={`flex min-h-10 flex-none items-center gap-1.5 rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:border-line-strong ${FOCUS}`}
        >
          <PencilIcon />
          Edytuj
        </Link>
      }
    >
      {decision && <div className="mb-5">{decision}</div>}
      {locked && !decision && (
        <p role="status" className="mb-4 rounded-2xl bg-stage px-3.5 py-2.5 text-[13px] leading-snug text-ink-soft">
          <strong className="text-ink">Rzecz jest zarezerwowana.</strong> Tryb i widoczność zmienisz po odbiorze albo
          anulowaniu.
        </p>
      )}

      <h3 id={`${id}-mode`} className="mb-2 text-xs font-extrabold tracking-wide text-ink-soft uppercase">
        Co robisz z rzeczą
      </h3>
      <div role="group" aria-labelledby={`${id}-mode`} className="flex flex-col gap-2">
        {ITEM_MODES.map((m) => {
          const on = mode === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              aria-label={capitalize(m)}
              aria-describedby={`${id}-${m}`}
              disabled={locked}
              aria-disabled={locked}
              onClick={() => {
                if (!on) onMode(m);
              }}
              className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${FOCUS} ${
                on ? MODE_ON[m].card : "border-line bg-paper hover:border-line-strong"
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base font-extrabold text-ink">{capitalize(m)}</span>
                <span id={`${id}-${m}`} className="block text-[13px] leading-snug text-ink-soft">
                  {MODE_HINT[m]}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`h-5.5 w-5.5 flex-none rounded-full bg-paper ${on ? MODE_ON[m].dot : "border-2 border-line-strong"}`}
              />
            </button>
          );
        })}
      </div>

      {mode ? (
        <>
          <h3 id={`${id}-vis`} className="mt-5 mb-2 text-xs font-extrabold tracking-wide text-ink-soft uppercase">
            Kto widzi
          </h3>
          <div role="radiogroup" aria-labelledby={`${id}-vis`} className="grid grid-cols-2 gap-2">
            {VISIBILITY.map((option) => {
              const on = option.value === visibility;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${option.label}: ${itemName}`}
                  aria-describedby={`${id}-${option.value}`}
                  disabled={locked}
                  onClick={() => {
                    if (!on) onVisibility(option.value);
                  }}
                  className={`rounded-2xl p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${FOCUS} ${
                    on ? "border-2 border-ink bg-paper" : "border-[1.5px] border-line bg-cream hover:border-line-strong"
                  }`}
                >
                  <span className="block text-[15px] font-extrabold text-ink">{option.label}</span>
                  <span id={`${id}-${option.value}`} className="mt-0.5 block text-[12.5px] leading-snug text-ink-soft">
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-4">
            <FeaturedToggle featured={featured} onToggle={onFeatured} itemName={itemName} />
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-2xl bg-primary-soft px-3.5 py-2.5 text-[13px] leading-snug text-primary-fg">
          {NO_MODE_HINT}
        </p>
      )}

      <button
        type="button"
        onClick={onClose}
        className={`mt-5 min-h-12 w-full rounded-full bg-primary text-base font-extrabold text-on-primary ${FOCUS}`}
      >
        Gotowe
      </button>
      <div className="mt-2 flex justify-center">
        <button
          type="button"
          onClick={() => {
            onClose();
            onDelete();
          }}
          className={`min-h-11 rounded-full px-2 text-sm font-extrabold text-danger hover:bg-danger-soft ${FOCUS}`}
        >
          Usuń rzecz
        </button>
      </div>
    </ModalSheet>
  );
}
