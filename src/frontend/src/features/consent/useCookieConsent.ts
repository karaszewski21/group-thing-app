import { createContext, useContext, useSyncExternalStore } from "react";
import type { ConsentState } from "./consentCookie";
import { readConsent, saveConsent, subscribeConsent } from "./consentStore";

/** The choice the server read from the request cookie, provided by
 * `Providers`; renders without it see "undecided". */
export const ConsentContext = createContext<ConsentState>("undecided");

export function useCookieConsent() {
  const initialConsent = useContext(ConsentContext);
  const state = useSyncExternalStore(subscribeConsent, readConsent, () => initialConsent);
  return {
    decided: state !== "undecided",
    maps: state === "10" || state === "11",
    functional: state === "01" || state === "11",
    save: saveConsent,
  };
}
