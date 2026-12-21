import type { ReactNode } from "react";
import { OwnerPageHeaderSkeleton, OwnerPageTitleSkeleton } from "../../components/shared/OwnerPageHeader";
import { PageFrame } from "../../components/shared/PageFrame";
import { Skeleton } from "../../components/shared/Skeleton";

/** The page column of `/:slug/meetings`, above the footer. */
export function OwnerMeetingsFrame({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col sm:max-w-[760px] lg:max-w-[1200px] lg:px-3">{children}</div>
    </PageFrame>
  );
}

const FILTER_WIDTHS = ["w-24", "w-40", "w-32"];

/** One 4:5 search tile's shape: the date chip and the text block at the bottom. */
function MeetingTileSkeleton() {
  return (
    <div className="relative aspect-[4/5] overflow-hidden rounded-[18px] border border-line bg-line/60">
      <Skeleton className="absolute top-2 left-2 h-5 w-16 rounded-lg md:top-2.5 md:left-2.5 md:h-6 md:w-20 md:rounded-[10px]" tone="paper" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-3">
        <Skeleton className="h-2.5 w-16 rounded-md" tone="paper" />
        <Skeleton className="h-4 w-[85%] rounded-md" tone="paper" />
        <Skeleton className="h-3 w-3/5 rounded-md" tone="paper" />
      </div>
    </div>
  );
}

/** The owner meetings page while it loads (also the route's `loading.tsx`):
 * the banner strip, the heading, the name filter and a month of tiles. */
export function OwnerMeetingsSkeleton() {
  return (
    <OwnerMeetingsFrame>
      <div aria-busy="true" className="flex flex-col">
        <span className="sr-only">Wczytywanie…</span>
        <OwnerPageHeaderSkeleton />
        <OwnerPageTitleSkeleton title="Spotkania" />
        <div className="flex flex-col gap-3.5 px-4 pt-3">
          <div className="-mx-4 flex gap-2 overflow-hidden px-4 pb-1">
            {FILTER_WIDTHS.map((width) => (
              <Skeleton key={width} className={`h-10 flex-none rounded-full ${width}`} />
            ))}
          </div>
          <Skeleton className="mt-1 h-3 w-32 rounded-md" />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <MeetingTileSkeleton key={index} />
            ))}
          </div>
        </div>
      </div>
    </OwnerMeetingsFrame>
  );
}
