import type { SearchMode } from "../../api/search";
import { Skeleton } from "../../components/shared/Skeleton";
import { SearchResultsSkeleton } from "../search/SearchSkeleton";

function SectionSkeleton({ mode }: { mode: SearchMode }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-2.5">
        <Skeleton className="h-6 w-48 rounded-lg @3xl:h-8 @3xl:w-64" />
        <Skeleton className="h-3.5 w-28 rounded-md" />
      </div>
      <SearchResultsSkeleton mode={mode} />
    </div>
  );
}

/** `HomeFeed` while the page loads: both sections in the feed's own grids,
 * under the location bar's place on the guest home (`locationBar`). */
export function HomeFeedSkeleton({ locationBar = false }: { locationBar?: boolean }) {
  return (
    <div aria-busy="true" className="@container flex flex-col gap-9 md:gap-12">
      <span className="sr-only">Wczytywanie…</span>
      {locationBar && <div className="h-15 rounded-[18px] border border-line bg-paper" />}
      <SectionSkeleton mode="items" />
      <SectionSkeleton mode="events" />
    </div>
  );
}

/** The landing page while it loads: the hero's place, then the feed. */
export function LandingPageSkeleton() {
  return (
    <div className="flex-1 bg-cream font-sans">
      <div className="mx-auto flex w-full max-w-300 flex-col gap-7 px-4 pt-4 pb-12 md:gap-10 md:px-6 md:pt-7">
        <div className="h-76 rounded-[28px] bg-primary/25 md:h-95 md:rounded-4xl" />
        <HomeFeedSkeleton locationBar />
      </div>
    </div>
  );
}
