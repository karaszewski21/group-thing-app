"use client";

import { useEffect, type ReactNode } from "react";
import { useAuth } from "../../auth/AuthContext";
import { CARD } from "../../components/shared/uiStyles";
import { useItemActions } from "../../hooks/useItemActions";
import { useItemDetail } from "../../hooks/useItemDetail";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";
import { Navigate, notFound, useAppSearch } from "../../routing/navigation";
import { AuthPromptButtons } from "../auth/AuthSheet";
import { useCookieConsent } from "../consent/useCookieConsent";
import { recordView } from "../home/recentlyViewedStore";
import { resolveItemActionsView } from "./itemActionsViewState";
import { ItemBackButton } from "./ItemBackButton";
import { ItemLoadError, ItemPageContext, type ItemPageValue } from "./ItemPageContext";
import { ItemPageSkeleton } from "./ItemPageSkeleton";
import { resolveItemPageView } from "./itemPageViewState";

/** `/:slug/product/:id`: reads the item and its actions and gives the
 * blocks passed as `children` (composed in the route's `page.tsx`) their
 * data through `ItemPageContext`. Public for listed items; the owner edits
 * in the panel (`/items/:id/edit`). */
export function ItemPage({ slug, id, children }: { slug: string; id: string; children: ReactNode }) {
  const search = useAppSearch();
  const isLoggedIn = useAuth().token !== null;
  const details = useItemDetail(id);
  const actions = useItemActions(id);
  const chat = useOpenAndNavigate();
  const owner = actions.data?.owner;
  const view = resolveItemPageView({
    slug,
    id,
    search,
    ownerSlug: owner ? (owner.slug ?? owner.party_id) : null,
    item: details.item,
    notFound: details.notFound,
    error: details.error,
    isLoggedIn,
  });
  const recordId =
    view.kind === "content" && !view.item.is_owner && view.item.deleted_at == null ? view.item.id : null;
  // Also once functional consent is given on this page.
  const { functional } = useCookieConsent();
  useEffect(() => {
    if (recordId && functional) recordView(recordId);
  }, [recordId, functional]);
  switch (view.kind) {
    case "redirect":
      return <Navigate to={view.to} replace />;
    case "content": {
      const actionsView = resolveItemActionsView({
        item: { deleted: view.item.deleted_at !== null, isOwner: view.item.is_owner },
        detailsLoading: false,
        actions: actions.data,
        actionsLoading: actions.loading,
        actionsFetching: actions.fetching,
        actionsError: actions.error,
        isLoggedIn,
      });
      const value: ItemPageValue = {
        item: view.item,
        actions,
        view: actionsView,
        isLoggedIn,
        statusAsPill:
          (actionsView.kind === "choose" || actionsView.kind === "anonymous") && view.item.status.code === "AVAILABLE",
        chat,
      };
      return (
        <ItemPageContext.Provider value={value}>
          <div className="flex-1 overflow-y-auto pb-6 lg:overflow-visible">{children}</div>
        </ItemPageContext.Provider>
      );
    }
    case "loginRequired":
      return <ItemLoginRequired />;
    case "notFound":
      return notFound();
    case "error":
      throw new ItemLoadError(view.message);
    case "loading":
      return <ItemPageSkeleton />;
  }
}

function ItemLoginRequired() {
  return (
    <div className="flex-1 overflow-y-auto px-4.5 pt-4.5 pb-6">
      <ItemBackButton />
      <section className={`mt-3 ${CARD}`}>
        <h2 className="text-[15px] font-extrabold text-ink">Zaloguj się, żeby zobaczyć tę rzecz</h2>
        <p className="mt-1 text-[13px] text-ink-soft">Ta rzecz nie jest publiczna albo już jej nie ma.</p>
        <AuthPromptButtons sheetMessage="Niektóre rzeczy widzą tylko zalogowani. Zaloguj się albo załóż konto — zostaniesz na tej stronie." />
      </section>
    </div>
  );
}

/** The item page's frame. On a phone: the full-bleed `hero`, then a rounded
 * sheet overlapping its bottom edge with the `aside` (name, owner, pickup
 * actions) above the `main` blocks. From a wide container: two columns, the
 * gallery with the `main` blocks on the left and the `aside` sticky on the
 * right, so the decision stays in view while the details scroll. */
export function ItemLayout({ hero, aside, main }: { hero: ReactNode; aside: ReactNode; main: ReactNode }) {
  return (
    <div className="@container">
      <div className="mx-auto grid w-full max-w-300 grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_400px] @4xl:grid-rows-[auto_1fr] @4xl:gap-x-10 @4xl:px-6 @4xl:pt-5">
        <div className="@4xl:col-start-1 @4xl:row-start-1">{hero}</div>
        <div className="relative -mt-6 rounded-t-[28px] bg-cream px-5 pt-6 @4xl:sticky @4xl:top-24 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1 @4xl:mt-0 @4xl:self-start @4xl:rounded-none @4xl:bg-transparent @4xl:px-0 @4xl:pt-0">
          {aside}
        </div>
        <div className="bg-cream px-5 @4xl:col-start-1 @4xl:row-start-2 @4xl:bg-transparent @4xl:px-0">{main}</div>
      </div>
    </div>
  );
}
