import { useId, useState } from "react";
import { useRegisterOpenSheet } from "../../components/shared/openSheets";
import { BTN_PRIMARY } from "../../components/shared/uiStyles";
import { Link, useAppPathname } from "../../routing/navigation";
import { COOKIES_PATH, isPhoneFullScreenPath } from "../../routing/paths";
import { CookieSettingsSheet } from "./CookieSettingsSheet";
import { useCookieConsent } from "./useCookieConsent";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const ACTION = "min-h-11 rounded-full px-4.5 text-[15px] font-extrabold";

/** The first-visit cookie question, shown until the visitor decides (on the
 * server too, from the request cookie). Non-modal, above the bottom tab bar,
 * or at the bottom edge where a form screen hides that bar on a phone. It
 * counts as an open sheet, so app-wide prompts wait for a decision. Centred
 * with margins, not a transform, and the settings sheet renders beside it,
 * not inside it. */
export function CookieConsentBox() {
  const { decided } = useCookieConsent();
  if (decided) return null;
  return <UndecidedBox />;
}

function UndecidedBox() {
  const { save } = useCookieConsent();
  const [sheetOpen, setSheetOpen] = useState(false);
  const titleId = useId();
  const phoneFullScreen = isPhoneFullScreenPath(useAppPathname());
  useRegisterOpenSheet(true);

  return (
    <>
      <div
        role="region"
        aria-labelledby={titleId}
        className={`fixed inset-x-2.5 z-30 rounded-[22px] border border-line-strong bg-paper p-4 text-ink shadow-[0_18px_40px_-18px_rgba(19,38,29,0.45)] md:mx-auto md:max-w-140 ${
          phoneFullScreen ? "bottom-2.5 min-[900px]:bottom-25" : "bottom-24 md:bottom-25"
        }`}
      >
        <h2 id={titleId} className="m-0 text-base font-extrabold">
          <span aria-hidden="true">🍪</span> Dbamy o Twoją prywatność
        </h2>
        <p className="mt-1.5 text-[13.5px] leading-normal">
          Pliki cookie niezbędne do działania gooo (np. do logowania) zapisujemy zawsze. Za Twoją zgodą pokażemy też{" "}
          <b>mapy Google</b>, które mogą zapisywać własne pliki cookie, i zapamiętamy <b>ostatnio oglądane rzeczy</b>,
          żeby pokazać je na stronie Start. Szczegóły w{" "}
          <Link to={COOKIES_PATH} className={`rounded font-extrabold text-primary-fg underline ${FOCUS_RING}`}>
            Polityce cookies
          </Link>
          .
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => save({ maps: true, functional: true })}
            className={`${BTN_PRIMARY} ${ACTION} flex-1`}
          >
            Akceptuję
          </button>
          <button
            type="button"
            onClick={() => save({ maps: false, functional: false })}
            className={`${ACTION} flex-1 border-[1.5px] border-line bg-paper text-ink ${FOCUS_RING}`}
          >
            Odrzuć
          </button>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setSheetOpen(true)}
          className={`${ACTION} mt-2 w-full bg-cream text-ink ${FOCUS_RING}`}
        >
          Ustawienia
        </button>
      </div>
      {sheetOpen && <CookieSettingsSheet onClose={() => setSheetOpen(false)} />}
    </>
  );
}
