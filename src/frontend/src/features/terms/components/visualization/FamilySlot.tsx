import { familyInitials, familyTone } from "../../../../components/shared/Avatar";
import { BringsIcon, SharesIcon } from "../../../../components/shared/Icons";
import type { VisualizationFamily } from "./visualizationTypes";

const FILL_MARKER =
  "absolute -bottom-[8%] flex h-[42%] w-[42%] items-center justify-center rounded-full border-[0.1em] border-paper text-ink";

/** A family avatar that fills its positioned scene wrapper; the initials take
 * the wrapper's font size, so the avatar scales with `seat_size`. */
function FillAvatar({ family }: { family: VisualizationFamily }) {
  return (
    <span
      className={`relative flex h-full w-full items-center justify-center rounded-full border-[0.12em] border-paper font-extrabold text-ink shadow-[0_8px_18px_-10px_rgba(30,46,39,.7)] ${familyTone(family.name)}`}
    >
      {familyInitials(family.name)}
      {family.sharesItem && (
        <span className={`${FILL_MARKER} -right-[8%] bg-accent`} aria-label="Udostępnia rzecz">
          <SharesIcon size="65%" strokeWidth={2.5} />
        </span>
      )}
      {family.bringsItem && (
        <span className={`${FILL_MARKER} -left-[8%] bg-teal`} aria-label="Przynosi na zajęcia">
          <BringsIcon size="65%" strokeWidth={2.5} />
        </span>
      )}
    </span>
  );
}

/** One family's clickable avatar slot, filling a wrapper the scene positions and sizes. */
export function FamilySlot({
  family,
  active,
  onSelectFamily,
}: {
  family: VisualizationFamily;
  active: boolean;
  onSelectFamily: (familyId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`block h-full w-full rounded-full transition-transform duration-200 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${active ? "scale-110 ring-4 ring-primary" : ""}`}
      onClick={() => onSelectFamily(family.familyId)}
      aria-pressed={active}
      aria-label={family.name}
    >
      <FillAvatar family={family} />
    </button>
  );
}
