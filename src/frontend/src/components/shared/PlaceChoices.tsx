import { Link, useAppPathname, useAppSearch } from "../../routing/navigation";
import { placeCreatePath } from "../../utils/appHelpers";
import type { PlaceOption } from "./placeOptions";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** The saved places as buttons, then „+ Nowe miejsce”, which goes to
 * /places/new (replacing this history entry) and comes back to the picker
 * named `idPrefix`. */
export function PlaceChoices({
  options,
  value,
  onPick,
  idPrefix,
  tagged,
}: {
  options: PlaceOption[];
  value: string | null;
  onPick: (id: string) => void;
  idPrefix: string;
  tagged?: { id: string; text: string } | null;
}) {
  const returnTo = useAppPathname() + useAppSearch();
  return (
    <div className="flex flex-col gap-3">
      {options.length > 0 ? (
        <>
          <p id={`${idPrefix}-list`} className="text-sm font-extrabold text-ink-soft">
            Twoje miejsca
          </p>
          <ul aria-labelledby={`${idPrefix}-list`} className="flex flex-col gap-2">
            {options.map((o) => {
              const on = o.id === value;
              const note = [tagged?.id === o.id ? tagged.text : null, o.detail].filter(Boolean).join(" · ");
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onPick(o.id)}
                    className={`flex min-h-15 w-full flex-col justify-center rounded-2xl px-3.5 py-2 text-left ${FOCUS_RING} ${
                      on ? "border-2 border-primary bg-primary-soft" : "border-[1.5px] border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <span className="text-[15px] font-extrabold wrap-break-word text-ink">{o.title}</span>{" "}
                    {note && <span className="text-[13px] text-ink-soft">{note}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Nie masz jeszcze zapisanych miejsc. Wrócisz tu z zachowanymi danymi.</p>
      )}
      <Link
        to={placeCreatePath(returnTo, idPrefix)}
        replace
        className={`flex min-h-13 items-center justify-center rounded-full border-[1.5px] border-dashed border-line-strong bg-paper text-[15px] font-extrabold text-primary-fg ${FOCUS_RING}`}
      >
        + Nowe miejsce
      </Link>
    </div>
  );
}
