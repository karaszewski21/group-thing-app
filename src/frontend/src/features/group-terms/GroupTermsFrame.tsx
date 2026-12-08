import type { ReactNode } from "react";
import { OwnerPageHeaderSkeleton } from "../../components/shared/OwnerPageHeader";
import { PageFrame } from "../../components/shared/PageFrame";
import { Skeleton } from "../../components/shared/Skeleton";

/** The page column of `/:slug/group/:groupId/terms`, above the footer. */
export function GroupTermsFrame({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col pb-6">{children}</div>
    </PageFrame>
  );
}

/** The group page while it loads (also the route's `loading.tsx`): the
 * banner strip, the way back, the scene beside the name, the next-term card
 * and two later terms. */
export function GroupTermsSkeleton() {
  return (
    <GroupTermsFrame>
      <div aria-busy="true" className="flex flex-col">
        <span className="sr-only">Wczytywanie…</span>
        <OwnerPageHeaderSkeleton />
        <div className="flex flex-col gap-4 px-4 pt-1">
          <div className="flex min-h-11 items-center">
            <Skeleton className="h-3.5 w-32 rounded-md" tone="primary" />
          </div>
          <div className="flex items-end gap-3.5">
            <Skeleton className="aspect-[4/5] w-[132px] flex-none rounded-[22px]" />
            <div className="flex min-w-0 flex-1 flex-col gap-2 pb-1">
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-6 w-[85%] rounded-lg" />
              <Skeleton className="h-6 w-1/2 rounded-lg" />
              <Skeleton className="h-3 w-3/4 rounded-md" />
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-3xl bg-primary-soft p-4">
            <Skeleton className="h-3 w-32 rounded-md" tone="paper" />
            <div className="flex items-center gap-3">
              <Skeleton className="h-[62px] w-14 flex-none rounded-2xl" tone="paper" />
              <Skeleton className="h-5 w-1/2 rounded-lg" tone="paper" />
            </div>
            <Skeleton className="h-12 w-full rounded-full" tone="paper" />
          </div>
        </div>
        <div className="px-4 pt-6">
          <Skeleton className="mb-3 h-5 w-40 rounded-lg" />
          <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-paper">
            {[0, 1].map((index) => (
              <div key={index} className="flex items-center gap-3 p-3">
                <Skeleton className="h-[62px] w-14 flex-none rounded-2xl" tone="primary" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3.5 w-3/4 rounded-md" />
                  <Skeleton className="h-3 w-1/2 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </GroupTermsFrame>
  );
}
