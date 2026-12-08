import type { ReactNode } from "react";
import { OwnerPageHeaderSkeleton, OwnerPageTitleSkeleton } from "../../components/shared/OwnerPageHeader";
import { PageFrame } from "../../components/shared/PageFrame";
import { Skeleton } from "../../components/shared/Skeleton";

/** The page column of `/:slug/groups`, above the footer. */
export function OrganizationGroupsFrame({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col pb-6 lg:max-w-[760px]">{children}</div>
    </PageFrame>
  );
}

/** One group card's shape: the 4:5 scene beside the name, the description
 * and the next term. */
function GroupCardSkeleton() {
  return (
    <div className="flex gap-3 rounded-[22px] border border-line bg-paper p-2.5">
      <Skeleton className="aspect-[4/5] w-[92px] flex-none rounded-2xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
        <Skeleton className="h-5 w-3/5 rounded-lg" />
        <Skeleton className="h-3 w-[90%] rounded-md" />
        <Skeleton className="h-3 w-2/3 rounded-md" />
        <span className="flex-1" />
        <Skeleton className="h-3.5 w-1/2 rounded-md" />
        <Skeleton className="h-3 w-1/4 rounded-md" tone="primary" />
      </div>
    </div>
  );
}

/** The group list while it loads (also the route's `loading.tsx`): the
 * banner strip, the heading and three group cards. */
export function OrganizationGroupsSkeleton() {
  return (
    <OrganizationGroupsFrame>
      <div aria-busy="true" className="flex flex-col">
        <span className="sr-only">Wczytywanie…</span>
        <OwnerPageHeaderSkeleton />
        <OwnerPageTitleSkeleton title="Grupy" />
        <div className="flex flex-col gap-2.5 px-4 pt-3">
          {[0, 1, 2].map((index) => (
            <GroupCardSkeleton key={index} />
          ))}
        </div>
      </div>
    </OrganizationGroupsFrame>
  );
}
