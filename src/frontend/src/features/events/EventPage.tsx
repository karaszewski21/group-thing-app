"use client";

import { useEffect, type ReactNode } from "react";
import { useAuth } from "../../auth/AuthContext";
import { ToastPill } from "../../components/shared/ToastPill";
import { PAGE_SHELL } from "../../components/shared/uiStyles";
import { useToast } from "../../components/shared/useToast";
import { useEvent } from "../../hooks/useEvent";
import { Navigate, notFound, useAppParams, useAppSearch, useAppSearchParams } from "../../routing/navigation";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { TermPageSkeleton } from "../terms/components/TermPageSkeleton";
import { EventLoadError, EventPageContext, type EventPageValue } from "./EventPageContext";
import { SAVED_PARAM, resolveEventView } from "./eventViewState";

/** `/:slug/event/:eventId`, the public page of a one-off event: shows exactly
 * one screen per `resolveEventView` state and gives the blocks passed as
 * `children` (composed in the route's `page.tsx`) their data through
 * `EventPageContext`. */
export function EventPage({ eventId, children }: { eventId: string; children: ReactNode }) {
  const isLoggedIn = Boolean(useAuth().token);
  const { slug = "" } = useAppParams<{ slug: string }>();
  const search = useAppSearch();
  const [searchParams, setSearchParams] = useAppSearchParams();
  const event = useEvent(eventId);
  const { toast, showToast } = useToast();
  const view = resolveEventView({
    data: event.data,
    loading: event.loading,
    notFound: event.notFound,
    error: event.error,
    isStale: event.isStale,
    isLoggedIn,
    slug,
    search,
  });

  // Shown once the event is on screen; the param is then dropped, so a
  // refresh or a back navigation doesn’t repeat the toast.
  const savedName = "event" in view && searchParams.get(SAVED_PARAM) === "1" ? view.event.name : null;
  useEffect(() => {
    if (savedName === null) return;
    showToast(`Wydarzenie „${savedName}” zapisane`);
    setSearchParams(
      (current) => {
        current.delete(SAVED_PARAM);
        return current;
      },
      { replace: true },
    );
  }, [savedName, showToast, setSearchParams]);

  switch (view.kind) {
    case "loading":
      return <TermPageSkeleton hero="banner" />;
    case "redirect":
      return <Navigate to={view.to} replace />;
    case "notFound":
      return notFound();
    case "error":
      throw new EventLoadError(view.message);
    default: {
      const value: EventPageValue = { view, actions: event, isLoggedIn, showToast };
      return (
        <EventPageContext.Provider value={value}>
          <OrganizerThemeScope theme={view.event.organization}>
            <div className={PAGE_SHELL}>{children}</div>
          </OrganizerThemeScope>
          <ToastPill message={toast} />
        </EventPageContext.Provider>
      );
    }
  }
}
