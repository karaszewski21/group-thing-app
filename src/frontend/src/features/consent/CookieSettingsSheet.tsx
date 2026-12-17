import { useId, useState, type ReactNode } from "react";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { BTN_GHOST, BTN_PRIMARY } from "../../components/shared/uiStyles";
import { Link } from "../../routing/navigation";
import { COOKIES_PATH } from "../../routing/paths";
import { useCookieConsent } from "./useCookieConsent";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const ACTION = "min-h-11 flex-1 px-4 text-[15px]";

/** The cookie settings: Niezbędne (always on), Mapy i treści zewnętrzne (Google) and Funkcjonalne.
 * Zapisz wybór / Akceptuj wszystkie save and close; ✕, Esc and the scrim
 * close without saving. Opened from the consent box, Konto and /cookies. */
export function CookieSettingsSheet({ onClose }: { onClose: () => void }) {
  const consent = useCookieConsent();
  const [maps, setMaps] = useState(consent.maps);
  const [functional, setFunctional] = useState(consent.functional);

  function save(choice: { maps: boolean; functional: boolean }) {
    consent.save(choice);
    onClose();
  }

  return (
    <ModalSheet title="Ustawienia plików cookie" onClose={onClose}>
      <p className="-mt-2 mb-1 text-sm text-ink-soft">
        Wybierz, na co się zgadzasz. Zmienisz to w każdej chwili w Konto → Informacje.
      </p>
      <CategoryRow
        name="Niezbędne"
        description={
          <>
            Logowanie (<code>auth_token</code>), bezpieczne logowanie przez Google, zapamiętanie tego wyboru. Bez nich
            serwis nie działa.
          </>
        }
        checked
        locked
      />
      <CategoryRow
        name="Mapy i treści zewnętrzne (Google)"
        description="Mapy Google przy rzeczach, terminach i wydarzeniach. Google może zapisywać własne pliki cookie."
        checked={maps}
        onToggle={() => setMaps((on) => !on)}
      />
      <CategoryRow
        name="Funkcjonalne"
        description={
          <>
            Zapamiętanie ostatnio oglądanych rzeczy (plik <code>recently_viewed</code>, do 90 dni), żeby pokazać je na
            stronie Start.
          </>
        }
        checked={functional}
        onToggle={() => setFunctional((on) => !on)}
      />
      <div className="mt-3.5 flex gap-2">
        <button type="button" onClick={() => save({ maps, functional })} className={`${BTN_GHOST} ${ACTION}`}>
          Zapisz wybór
        </button>
        <button
          type="button"
          onClick={() => save({ maps: true, functional: true })}
          className={`${BTN_PRIMARY} ${ACTION}`}
        >
          Akceptuj wszystkie
        </button>
      </div>
      <p className="mt-3 text-center text-[13px]">
        <Link
          to={COOKIES_PATH}
          onClick={onClose}
          className={`inline-flex min-h-11 items-center rounded px-2 font-extrabold text-primary-fg underline ${FOCUS_RING}`}
        >
          Polityka cookies
        </Link>
      </p>
    </ModalSheet>
  );
}

/** One category: its name and description beside a switch. A locked switch
 * stays on and does nothing. */
function CategoryRow({
  name,
  description,
  checked,
  locked = false,
  onToggle,
}: {
  name: string;
  description: ReactNode;
  checked: boolean;
  locked?: boolean;
  onToggle?: () => void;
}) {
  const nameId = useId();
  const descriptionId = useId();
  const lockedId = useId();
  return (
    <div className="flex items-start gap-3.5 border-t border-line py-3.5">
      <div className="min-w-0 flex-1">
        <p id={nameId} className="m-0 text-base font-bold text-ink">
          {name}
        </p>
        <p id={descriptionId} className="mt-0.75 text-[13px] leading-normal text-ink-soft">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-disabled={locked || undefined}
        aria-labelledby={locked ? `${nameId} ${lockedId}` : nameId}
        aria-describedby={descriptionId}
        onClick={locked ? undefined : onToggle}
        className={`-my-2 flex min-h-11 min-w-11 flex-none items-center justify-center rounded-full ${FOCUS_RING}${
          locked ? " cursor-default" : ""
        }`}
      >
        {locked && (
          <span id={lockedId} className="sr-only">
            Zawsze włączone
          </span>
        )}
        <span
          aria-hidden="true"
          className={`relative h-7 w-11.5 rounded-full transition-colors ${checked ? "bg-primary" : "bg-line-strong"}${
            locked ? " opacity-50" : ""
          }`}
        >
          <span
            className={`absolute top-0.75 h-5.5 w-5.5 rounded-full bg-paper transition-[left] ${
              checked ? "left-5.25" : "left-0.75"
            }`}
          />
        </span>
      </button>
    </div>
  );
}
