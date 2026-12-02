import { Skeleton } from "../../components/shared/Skeleton";

function GroupCardSkeleton() {
  return (
    <div className="flex gap-3.5 rounded-[24px] border border-line bg-paper p-3 @lg:gap-4 @lg:p-3.5">
      <Skeleton className="aspect-[4/5] w-26 flex-none rounded-[18px] @lg:w-32" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-3/4 rounded-lg" />
        <Skeleton className="h-3 w-full rounded-md" />
        <Skeleton className="h-3 w-2/3 rounded-md" />
        <Skeleton className="h-5 w-32 rounded-full" />
        <div className="mt-auto flex gap-1.5 pt-2">
          <Skeleton className="h-9 flex-1 rounded-full" />
          <Skeleton className="h-9 flex-1 rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** `/groups` while it loads: the header and group cards with their 4:5 scene. */
export function GroupsSkeleton() {
  return (
    <div aria-busy="true" className="@container mx-auto w-full max-w-240">
      <span className="sr-only">Wczytywanie grup…</span>
      <div className="mt-1.5 mb-4 flex items-end justify-between gap-3">
        <Skeleton className="h-8 w-44 rounded-xl @2xl:h-10" />
        <Skeleton className="h-11 w-32 rounded-full" />
      </div>
      <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-2 @3xl:gap-4">
        <GroupCardSkeleton />
        <GroupCardSkeleton />
        <GroupCardSkeleton />
      </div>
    </div>
  );
}

/** `/groups/:id` while it loads: the header card with the scene, the stats and the member rows. */
export function GroupDetailsSkeleton() {
  return (
    <div aria-busy="true" className="@container mx-auto w-full max-w-250">
      <span className="sr-only">Wczytywanie grupy…</span>
      <Skeleton className="h-3.5 w-24 rounded-md" />
      <div className="mt-2.5 flex items-start gap-3.5 rounded-[28px] border border-line bg-paper p-3.5 @2xl:gap-6 @2xl:p-5.5">
        <Skeleton className="aspect-[4/5] w-24 flex-none rounded-[18px] @2xl:w-44" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-7 w-3/4 rounded-xl @2xl:h-10" />
          <Skeleton className="h-3.5 w-28 rounded-md" />
          <Skeleton className="h-3.5 w-full rounded-md" />
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Skeleton className="h-6 w-40 rounded-full" />
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-6 w-32 rounded-full" />
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Skeleton className="h-17 rounded-[18px]" />
        <Skeleton className="h-17 rounded-[18px]" />
      </div>
      <div className="mt-3.5 rounded-[24px] border border-line bg-paper px-4 py-3.5">
        <Skeleton className="h-5 w-44 rounded-lg" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 border-t border-line px-1 py-3 first-of-type:border-t-0">
            <Skeleton className="h-10 w-10 flex-none rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-1/2 rounded-md" />
              <Skeleton className="h-3 w-1/3 rounded-md" />
            </div>
            <Skeleton className="h-5 w-20 flex-none rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
