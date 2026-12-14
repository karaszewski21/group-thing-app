"use client";

import { useEffect, useRef } from "react";
import { sendPageView, type PageViewBody } from "../../api/analytics";
import { useAppPathname } from "../../routing/navigation";
import { browserPublicHost } from "../../routing/publicHostStore";
import { classifyRoute } from "./routeTemplate";
import { getVisitId } from "./visit";

const UTM_FIELDS = ["utm_source", "utm_medium", "utm_campaign"] as const;
const MAX_UTM_LENGTH = 80;
const CONTROL_CHARACTERS = /\p{Cc}/gu;

function isSkipped(pathname: string): boolean {
  return /^\/(admin|plugins)(\/|$)/i.test(pathname) || navigator.webdriver === true;
}

/** The referrer's origin when it is foreign, `""` when there is none, and
 * `null` for one of our own hosts: the public host, its subdomains and the
 * page's own host (the reloads after login, signup and logout). */
function foreignReferrer(): string | null {
  if (document.referrer === "") return "";
  let url: URL;
  try {
    url = new URL(document.referrer);
  } catch {
    return "";
  }
  const host = url.hostname.toLowerCase();
  const { config } = browserPublicHost();
  const own =
    host === window.location.hostname.toLowerCase() ||
    (config.enabled && (host === config.hostname || host.endsWith(`.${config.hostname}`)));
  return own ? null : url.origin;
}

function landingFields(): Partial<PageViewBody> {
  const fields: Partial<PageViewBody> = {};
  const referrer = foreignReferrer();
  if (referrer) fields.referrer = referrer;
  const params = new URLSearchParams(window.location.search);
  for (const name of UTM_FIELDS) {
    const value = params.get(name)?.replace(CONTROL_CHARACTERS, "").trim().slice(0, MAX_UTM_LENGTH);
    if (value) fields[name] = value;
  }
  return fields;
}

/** Mounted once at the app root: sends one page view per internal path
 * change (query changes are the same page). The first send of the document
 * is a landing only when the visitor came from outside. */
export function PageViewTracker() {
  const pathname = useAppPathname();
  const lastPath = useRef<string | null>(null);
  const sentFirst = useRef(false);

  useEffect(() => {
    // Strict Mode runs the effect twice per path; count it once.
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (isSkipped(pathname)) return;
    const route = classifyRoute(pathname);
    const visitId = getVisitId();
    if (route === null || visitId === null) return;

    const first = !sentFirst.current;
    sentFirst.current = true;
    const landing = first && foreignReferrer() !== null;
    sendPageView({
      name: "page_view",
      visit_id: visitId,
      route: route.route,
      entity_type: route.entityType,
      entity_id: route.entityId,
      entity_slug: route.entitySlug,
      landing,
      ...(landing ? landingFields() : {}),
    });
  }, [pathname]);

  return null;
}
