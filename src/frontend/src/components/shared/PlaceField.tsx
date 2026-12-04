import { useEffect, useRef, useState } from "react";
import { Link, useAppPathname, useAppSearch, useNavigationState } from "../../routing/navigation";
import { useMyLocations } from "../../hooks/useMyLocations";
import { placeCreatePath, type PickedLocationState } from "../../utils/appHelpers";
import { localityDetail } from "../../utils/locationLabel";
import type { FallbackLocation } from "./LocationPicker";
import { ModalSheet } from "./ModalSheet";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const PIN = (
  <span aria-hidden="true" className="flex size-10.5 flex-none items-center justify-center rounded-[14px] bg-primary-soft text-primary-fg">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  </span>
);

interface PlaceOption {
  id: string;
  title: string;
  detail: string | null;
}

/** „Gdzie?” of the term and event forms: the picked place in a card with
 * „Zmień”, or „+ Wybierz miejsce”; both open a sheet with the caller's saved
 * places and „+ Nowe miejsce”, which goes to /places/new (replacing this
 * history entry) and comes back — again replacing — with the new place
 * picked. `fallbackLocation` (a group's or the saved event's place) is offered
 * when it is not one of the caller's places; `tagged` marks one place, e.g.
 * „miejsce grupy”. */
export function PlaceField({
  value,
  onChange,
  idPrefix,
  fallbackLocation,
  tagged,
  invalid = false,
  errorText,
}: {
  value: string | null;
  onChange: (id: string) => void;
  idPrefix: string;
  fallbackLocation?: FallbackLocation | null;
  tagged?: { id: string; text: string } | null;
  invalid?: boolean;
  errorText?: string;
}) {
  const { data: locations, loading, error } = useMyLocations();
  const [open, setOpen] = useState(false);
  const picked = useNavigationState<PickedLocationState>()?.pickedLocation;
  const returnTo = useAppPathname() + useAppSearch();
  const handledPick = useRef<PickedLocationState["pickedLocation"] | null>(null);
  const errorId = `${idPrefix}-error`;
  const titleId = `${idPrefix}-title`;

  // Back from /places/new: pick the new place once; a cancel (`null`) keeps the value.
  useEffect(() => {
    if (picked?.picker !== idPrefix || handledPick.current === picked) return;
    handledPick.current = picked;
    if (picked.locationId !== null) onChange(picked.locationId);
  }, [picked, idPrefix, onChange]);

  const options: PlaceOption[] = locations.map((l) => ({
    id: l.id,
    title: l.label,
    // The label already holds the address in most places; repeat only what it lacks.
    detail: [l.formatted_address, localityDetail(l.locality)].find((d) => d && !l.label.includes(d)) ?? null,
  }));
  if (fallbackLocation && !options.some((o) => o.id === fallbackLocation.id)) {
    options.push({
      id: fallbackLocation.id,
      title: fallbackLocation.deleted_at === null ? fallbackLocation.label : `${fallbackLocation.label} (usunięte)`,
      detail: null,
    });
  }
  const current = options.find((o) => o.id === value) ?? null;
  const tag = (id: string) => (tagged?.id === id ? tagged.text : null);

  return (
    <div className="flex flex-col gap-2">
      {loading ? (
        <p className="text-[12.5px] text-ink-soft">Ładowanie miejsc…</p>
      ) : current ? (
        <div className="flex items-center gap-3">
          {PIN}
          <div className="min-w-0 flex-1">
            <p id={titleId} className="text-base font-extrabold wrap-break-word text-ink">
              {current.title}
            </p>
            {(tag(current.id) || current.detail) && (
              <p className="text-[13px] text-ink-soft">{[tag(current.id), current.detail].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-describedby={titleId}
            onClick={() => setOpen(true)}
            className={`min-h-11 flex-none rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:border-line-strong ${FOCUS_RING}`}
          >
            Zmień{" "}
            <span className="sr-only">miejsce</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-describedby={invalid ? errorId : undefined}
          onClick={() => setOpen(true)}
          className={`flex min-h-15 items-center gap-3 rounded-[18px] border-[1.5px] border-dashed bg-paper px-3.5 py-2 text-left ${invalid ? "border-danger" : "border-line-strong"} ${FOCUS_RING}`}
        >
          <span aria-hidden="true" className="flex size-10.5 flex-none items-center justify-center rounded-[14px] bg-primary-soft text-[22px] font-extrabold text-primary-fg">
            +
          </span>
          <span className="text-[15px] font-extrabold text-primary-fg">Wybierz miejsce</span>
        </button>
      )}
      {error && (
        <p role="alert" className="text-[12.5px] font-semibold text-danger">
          {error}
        </p>
      )}
      {invalid && errorText && (
        <p id={errorId} role="alert" className="text-[12.5px] font-semibold text-danger">
          {errorText}
        </p>
      )}
      {open && (
        <ModalSheet title="Gdzie?" onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-3">
            {options.length > 0 ? (
              <>
                <p id={`${idPrefix}-list`} className="text-sm font-extrabold text-ink-soft">
                  Twoje miejsca
                </p>
                <ul aria-labelledby={`${idPrefix}-list`} className="flex flex-col gap-2">
                  {options.map((o) => {
                    const on = o.id === value;
                    const note = [tag(o.id), o.detail].filter(Boolean).join(" · ");
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            onChange(o.id);
                            setOpen(false);
                          }}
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
        </ModalSheet>
      )}
    </div>
  );
}
