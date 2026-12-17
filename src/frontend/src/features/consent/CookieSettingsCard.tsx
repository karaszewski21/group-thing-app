"use client";

import { useState } from "react";
import { BTN_PRIMARY } from "../../components/shared/uiStyles";
import { CookieSettingsSheet } from "./CookieSettingsSheet";
import { useCookieConsent } from "./useCookieConsent";

const TEXT = "mt-1.5 text-[14px] leading-relaxed text-ink";

function onOff(on: boolean): string {
  return on ? "włączone" : "wyłączone";
}

/** The live choice of both optional categories on /cookies, with a button
 * that opens the settings sheet. */
export function CookieSettingsCard() {
  const { decided, maps, functional } = useCookieConsent();
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div>
      <p className={TEXT}>
        Mapy i treści zewnętrzne (Google): <b>{onOff(maps)}</b>.
      </p>
      <p className={TEXT}>
        Ostatnio oglądane rzeczy: <b>{onOff(functional)}</b>.
      </p>
      {!decided && <p className={TEXT}>Nie wybrano jeszcze ustawień.</p>}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setSheetOpen(true)}
        className={`${BTN_PRIMARY} mt-2.5 min-h-11 px-4.5 text-[15px]`}
      >
        Ustawienia plików cookie
      </button>
      <p className="mt-2 text-[13px] text-ink-soft">Ustawienia zmienisz też w Konto → Informacje.</p>
      {sheetOpen && <CookieSettingsSheet onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
