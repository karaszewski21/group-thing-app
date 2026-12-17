import { useState } from "react";
import { ListCard } from "../../components/shared/appComponents";
import { COOKIES_PATH, HELP_PATH, PRIVACY_PATH, TERMS_OF_SERVICE_PATH } from "../../routing/paths";
import { CookieSettingsSheet } from "../consent/CookieSettingsSheet";
import { useCookieConsent } from "../consent/useCookieConsent";
import { ACCOUNT_MAIN_SECTION_LABEL } from "./accountPageStyles";

/** Konto's last block, for guests and logged-in users alike: the help and
 * legal pages and the cookie settings, whose row shows the current choice. */
export function AccountInfoSection() {
  const { decided, maps, functional } = useCookieConsent();
  const [settingsOpen, setSettingsOpen] = useState(false);

  let consentMeta = "Nie wybrano";
  if (decided) {
    if (maps && functional) consentMeta = "Wszystkie włączone";
    else if (maps) consentMeta = "Tylko mapy";
    else if (functional) consentMeta = "Tylko ostatnio oglądane";
    else consentMeta = "Tylko niezbędne";
  }

  return (
    <section aria-labelledby="konto-informacje" className="mt-6">
      <h2 id="konto-informacje" className={ACCOUNT_MAIN_SECTION_LABEL}>
        Informacje
      </h2>
      <ListCard
        rows={[
          { icon: "❓", label: "Pomoc", to: HELP_PATH },
          { icon: "📄", label: "Regulamin", to: TERMS_OF_SERVICE_PATH },
          { icon: "🔒", label: "Polityka prywatności", to: PRIVACY_PATH },
          { icon: "🍪", label: "Polityka cookies", to: COOKIES_PATH },
          {
            icon: "⚙️",
            label: "Ustawienia plików cookie",
            meta: consentMeta,
            onClick: () => setSettingsOpen(true),
            hasPopup: "dialog",
          },
        ]}
      />
      {settingsOpen && <CookieSettingsSheet onClose={() => setSettingsOpen(false)} />}
    </section>
  );
}
