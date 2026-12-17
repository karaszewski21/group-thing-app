import type { ReactNode } from "react";
import { useAuth } from "../../auth/AuthContext";
import { useRecentlyViewedItems } from "../../hooks/useRecentlyViewedItems";
import { SearchResultCard } from "../search/SearchResultCard";
import { ItemTileSkeleton } from "../search/SearchSkeleton";
import { SECTION_LINK, SECTION_TITLE } from "./homeFeedClasses";
import { resolveRecentlyViewedView } from "./homeFeedViewState";
import { clearRecentlyViewed, useRecentlyViewedIds } from "./recentlyViewedStore";

const HEADING_ID = "home-recently-viewed";
const TITLE = "Ostatnio oglądane";
/** Full-bleed on a phone (the next card peeks in), within the column from
 * `md`, where a thin scrollbar shows for mouse users. */
const STRIP_CLASS =
  "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-2 [scrollbar-width:none] md:mx-0 md:[scrollbar-width:thin] md:scroll-px-0 md:gap-4 md:px-0";
const CELL_CLASS = "w-37.5 flex-none snap-start md:w-46";

/** „Ostatnio oglądane”: the items of others the visitor opened, newest first,
 * in a horizontal strip, with „Wyczyść” emptying the list at once. Nothing
 * without viewed items, nor when none of them is listed any more or the read
 * fails. The list lives in a cookie, so the server renders nothing. */
export function RecentlyViewedSection() {
  const { token, username } = useAuth();
  const viewer = token ? username : null;
  const ids = useRecentlyViewedIds();
  const { data, loading, error } = useRecentlyViewedItems(ids, viewer);
  const view = resolveRecentlyViewedView({ ids, data, loading, error });

  switch (view.kind) {
    case "hidden":
      return null;
    case "loading":
      return (
        <SectionFrame busy>
          <ul aria-hidden="true" className={STRIP_CLASS}>
            {Array.from({ length: view.tiles }, (_, index) => (
              <li key={index} className={CELL_CLASS}>
                <ItemTileSkeleton index={index} />
              </li>
            ))}
          </ul>
        </SectionFrame>
      );
    case "results":
      return (
        <SectionFrame busy={false}>
          <ul aria-labelledby={HEADING_ID} className={STRIP_CLASS}>
            {view.items.map((result) => (
              <li key={result.id} className={CELL_CLASS}>
                <SearchResultCard result={result} />
              </li>
            ))}
          </ul>
        </SectionFrame>
      );
  }
}

function SectionFrame({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={HEADING_ID} aria-busy={busy}>
      <div className="mb-1 flex items-baseline justify-between gap-2.5">
        <h2 id={HEADING_ID} className={SECTION_TITLE}>
          {TITLE}
        </h2>
        <button type="button" onClick={clearRecentlyViewed} className={`${SECTION_LINK} min-h-10`}>
          Wyczyść
        </button>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
