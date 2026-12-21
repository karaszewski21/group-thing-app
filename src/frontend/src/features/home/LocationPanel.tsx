import { useState } from "react";
import type { Locality } from "../../api/locations";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { RadiusChips } from "../../components/shared/RadiusChips";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const BAR = "flex min-h-15 items-center gap-2.5 rounded-[18px] border border-line bg-paper py-1.5 pr-1.5 pl-3.5";
const CLOSE_BUTTON = `flex h-11 w-11 flex-none items-center justify-center rounded-full text-ink-soft hover:text-ink ${FOCUS}`;
const PRIMARY_BUTTON = `flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-extrabold text-on-primary ${FOCUS}`;
const OUTLINE_BUTTON = `flex min-h-11 items-center justify-center rounded-full border-[1.5px] border-line bg-paper px-5 text-[15px] font-extrabold text-ink hover:border-line-strong ${FOCUS}`;

/** Where the location control stands: `checking` while the browser's
 * permission is read (a placeholder of the same size), `locating` while the
 * position or its locality loads, `ask`, `nearby`, `off` (with a way to turn
 * it on again) and `unavailable` (the browser blocks it or has none). */
export type LocationPanelState =
  | { kind: "checking" }
  | { kind: "locating" }
  | { kind: "ask" }
  | { kind: "nearby"; locality: Locality }
  | { kind: "off" }
  | { kind: "unavailable" };

function radiusLabel(radius: number | null): string {
  return radius === null ? "tylko tu" : `do ${radius} km`;
}

function SmallPin() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 flex-none">
      <path d="M12 2C8 2 5 5 5 8.8 5 14 12 22 12 22s7-8 7-13.2C19 5 16 2 12 2z" className="fill-accent" />
      <circle cx="12" cy="9" r="2.6" className="fill-paper" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="h-4.5 w-4.5">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-none text-primary-fg">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** „Twoja okolica”: the place found, how far to look and turning it off. */
function NearbySheet({
  locality,
  radius,
  onRadiusChange,
  onTurnOff,
  onClose,
}: {
  locality: Locality;
  radius: number | null;
  onRadiusChange: (km: number | null) => void;
  onTurnOff: () => void;
  onClose: () => void;
}) {
  return (
    <ModalSheet title="Twoja okolica" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[18px] bg-primary-soft p-3.5">
          <SmallPin />
          <div>
            <p className="text-lg font-extrabold text-ink">{locality.name}</p>
            <p className="text-[13px] text-ink-soft">Ustalona z lokalizacji tego urządzenia</p>
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-extrabold tracking-wide text-ink-soft uppercase">Jak daleko szukać</p>
          <RadiusChips value={radius} onChange={onRadiusChange} />
        </div>
        <p className="text-[13px] leading-snug text-ink-soft">
          Nie zapisujemy Twojego położenia. Wybór zostaje tylko w tej przeglądarce.
        </p>
        <button type="button" onClick={onClose} className={`${PRIMARY_BUTTON} min-h-13`}>
          Gotowe
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onTurnOff();
          }}
          className={`${OUTLINE_BUTTON} min-h-13 text-danger`}
        >
          Wyłącz lokalizację
        </button>
        <p className="-mt-2 text-center text-xs text-ink-soft">Po wyłączeniu pokażemy najnowsze ze wszystkich okolic.</p>
      </div>
    </ModalSheet>
  );
}

interface LocationControlProps {
  state: LocationPanelState;
  radius: number | null;
  onRadiusChange: (km: number | null) => void;
  onTurnOn: () => void;
  onTurnOff: () => void;
}

/** The guest home's location as one low bar above the items: the question,
 * then the place and radius (opening „Twoja okolica”); a plain line where it
 * is off or the browser has none. */
export function LocationPanel({ state, radius, onRadiusChange, onTurnOn, onTurnOff }: LocationControlProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  switch (state.kind) {
    case "checking":
      return <div aria-hidden="true" className={BAR} />;

    case "locating":
      return (
        <section aria-label="Lokalizacja" className={BAR}>
          <SmallPin />
          <p role="status" className="text-[14.5px] font-extrabold text-ink">
            Ustalamy Twoją okolicę…
          </p>
        </section>
      );

    case "ask":
      return (
        <section aria-label="Lokalizacja" className={BAR}>
          <SmallPin />
          <p className="flex min-w-0 flex-1 flex-col">
            <span className="text-[14.5px] leading-tight font-extrabold text-ink">Pokazać, co jest blisko?</span>{" "}
            <span className="text-xs text-ink-soft">Nie zapisujemy położenia</span>
          </p>
          <button
            type="button"
            onClick={onTurnOn}
            className={`flex min-h-11 flex-none items-center rounded-full bg-primary px-4.5 text-sm font-extrabold text-on-primary ${FOCUS}`}
          >
            Włącz{" "}
            <span className="sr-only">lokalizację</span>
          </button>
          <button type="button" aria-label="Nie teraz" onClick={onTurnOff} className={`${CLOSE_BUTTON} -ml-1.5`}>
            <CloseIcon />
          </button>
        </section>
      );

    case "nearby":
      return (
        <section aria-label="Lokalizacja" className={BAR}>
          <SmallPin />
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-lg text-left text-[14.5px] text-ink ${FOCUS}`}
          >
            <span className="truncate">
              <b className="font-extrabold">{state.locality.name}</b> · {radiusLabel(radius)}
            </span>
            <ChevronIcon />
          </button>
          <button type="button" aria-label="Wyłącz lokalizację" onClick={onTurnOff} className={CLOSE_BUTTON}>
            <CloseIcon />
          </button>
          {sheetOpen && (
            <NearbySheet
              locality={state.locality}
              radius={radius}
              onRadiusChange={onRadiusChange}
              onTurnOff={onTurnOff}
              onClose={() => setSheetOpen(false)}
            />
          )}
        </section>
      );

    case "off":
      return (
        <section aria-label="Lokalizacja" className="flex min-h-11 items-center justify-between gap-2.5">
          <p className="text-[13.5px] text-ink-soft">Ze wszystkich okolic</p>
          <button
            type="button"
            onClick={onTurnOn}
            className={`min-h-11 flex-none rounded text-sm font-extrabold text-primary-fg hover:underline ${FOCUS}`}
          >
            Pokaż w pobliżu
          </button>
        </section>
      );

    case "unavailable":
      return (
        <p className="text-[13.5px] text-ink-soft">
          Ze wszystkich okolic — ta przeglądarka nie udostępnia lokalizacji.
        </p>
      );
  }
}

const CHIP = `flex min-h-10 flex-none items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[13.5px] font-extrabold whitespace-nowrap ${FOCUS}`;

/** The logged-in home's location as one chip in the feed's filter row: the
 * place and radius (opening „Twoja okolica”) once located, „Pokaż w pobliżu”
 * while it is off or not asked yet, nothing where the browser has none. */
export function LocationChip({ state, radius, onRadiusChange, onTurnOn, onTurnOff }: LocationControlProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  switch (state.kind) {
    case "checking":
      return <span aria-hidden="true" className="h-10 w-32 flex-none rounded-full bg-paper" />;
    case "locating":
      return (
        <span role="status" className={`${CHIP} border-line bg-paper text-ink-soft`}>
          <SmallPin /> Ustalamy okolicę…
        </span>
      );
    case "ask":
    case "off":
      return (
        <button type="button" onClick={onTurnOn} className={`${CHIP} border-primary bg-primary-soft text-primary-fg`}>
          <SmallPin /> Pokaż w pobliżu
        </button>
      );
    case "nearby":
      return (
        <>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
            className={`${CHIP} border-primary bg-primary-soft text-ink`}
          >
            <SmallPin />
            <span>
              {state.locality.name} · {radiusLabel(radius)}
            </span>
            <ChevronIcon />
          </button>
          {sheetOpen && (
            <NearbySheet
              locality={state.locality}
              radius={radius}
              onRadiusChange={onRadiusChange}
              onTurnOff={onTurnOff}
              onClose={() => setSheetOpen(false)}
            />
          )}
        </>
      );
    case "unavailable":
      return null;
  }
}
