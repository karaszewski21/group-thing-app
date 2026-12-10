import { useState } from "react";
import { authPath, type AuthTab } from "../../auth/authPaths";
import { useAuth } from "../../auth/AuthContext";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { BTN_GHOST, BTN_LG, BTN_PRIMARY } from "../../components/shared/uiStyles";
import { useClientValue } from "../../lib/useClientValue";
import { usePublicHost } from "../../routing/publicHostContext";
import type { PublicHostConfig } from "../../routing/subdomains";
import { AuthTabs } from "./AuthTabs";
import { useAccountGate } from "./useAccountGate";

/** The one login/register prompt on public pages: a bottom sheet with both
 * forms, so the visitor never leaves the page (and its context). Logging in
 * or registering changes the token in place; the host closes the sheet
 * (`useAccountGate.isOpen` turns false) and its data refetches. On an
 * Organization subdomain, which serves no login, the forms give way to
 * links to the apex login that bring the visitor back to this page. */
export function AuthSheet({
  title = "Potrzebne konto",
  message,
  initialTab = "login",
  onClose,
}: {
  title?: string;
  /** Why an account is needed here. */
  message: string;
  initialTab?: AuthTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const { config, currentLabel } = usePublicHost();
  const onSubdomain = config.enabled && currentLabel !== null;
  return (
    <ModalSheet title={title} onClose={onClose}>
      <p className="-mt-1 mb-4 text-[13px] text-ink-soft">{message}</p>
      {onSubdomain ? (
        <ApexAuthLinks config={config} initialTab={initialTab} />
      ) : (
        <AuthTabs tab={tab} onSelect={setTab} onNavigateAway={onClose} />
      )}
    </ModalSheet>
  );
}

const PROMPT_BUTTON = `${BTN_LG} mt-2.5 block w-full text-center`;

const APEX_LINK_CLASS: Record<AuthTab, string> = {
  login: `${BTN_PRIMARY} ${PROMPT_BUTTON}`,
  register: `${BTN_GHOST} ${PROMPT_BUTTON} border-primary text-primary-fg`,
};

/** Real links: logging in leaves for the apex with a full page load. */
function ApexAuthLinks({ config, initialTab }: { config: PublicHostConfig; initialTab: AuthTab }) {
  const currentUrl = useClientValue(() => window.location.href, "");
  const labels: Record<AuthTab, string> = {
    login: `Zaloguj się na ${config.hostname}`,
    register: `Załóż konto na ${config.hostname}`,
  };
  const order: AuthTab[] = initialTab === "register" ? ["register", "login"] : ["login", "register"];
  return (
    <>
      <p className="mb-1.5 rounded-xl bg-cream p-2.5 text-[13px] text-ink">
        Logowanie odbywa się na <b>{config.hostname}</b>. Po zalogowaniu wrócisz od razu na tę stronę.
      </p>
      {order.map((tab) => (
        <a key={tab} href={config.origin + authPath(tab, currentUrl)} className={APEX_LINK_CLASS[tab]}>
          {labels[tab]}
        </a>
      ))}
    </>
  );
}

/** Inline "Zaloguj się" / "Załóż konto" buttons for a card that stands in
 * for content needing an account; each opens `AuthSheet` on its tab. */
export function AuthPromptButtons({ sheetMessage }: { sheetMessage: string }) {
  const isLoggedIn = useAuth().token !== null;
  const gate = useAccountGate(isLoggedIn);
  return (
    <>
      <button type="button" className={`${BTN_PRIMARY} ${PROMPT_BUTTON}`} onClick={() => gate.open("login")}>
        Zaloguj się
      </button>
      <button
        type="button"
        className={`${BTN_GHOST} ${PROMPT_BUTTON} border-primary text-primary-fg`}
        onClick={() => gate.open("register")}
      >
        Załóż konto
      </button>
      {gate.isOpen && <AuthSheet message={sheetMessage} initialTab={gate.tab} onClose={gate.close} />}
    </>
  );
}
