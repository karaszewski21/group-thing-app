import { Skeleton } from "../../components/shared/Skeleton";

function GroupCardSkeleton() {
  return (
    <div className="flex gap-3.5 rounded-[24px] border border-line bg-paper p-3 @lg:gap-4 @lg:p-3.5">
      <Skeleton className="aspect-[4/5] w-26 flex-none rounded-[18px] @lg:w-32" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-3/4 rounded-lg" />
        <Skeleton className="h-3 w-full rounded-md" />
        <Skeleton className="h-3 w-2/3 rounded-md" />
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

/** `/groups/:id` while it loads: the scene on top, the name, the actions and the setting rows. */
export function GroupDetailsSkeleton() {
  return (
    <div aria-busy="true" className="@container mx-auto w-full max-w-250">
      <span className="sr-only">Wczytywanie grupy…</span>
      <div className="flex flex-col gap-3.5 @3xl:grid @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @3xl:items-start @3xl:gap-6">
        <div className="-mx-[18px] -mt-[18px] bg-accent-soft px-4 pt-3 pb-4 @3xl:mx-0 @3xl:mt-0 @3xl:rounded-[28px] @3xl:p-4">
          <div className="flex items-center justify-between">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>
          <Skeleton className="mx-auto my-3 aspect-[4/5] w-60 max-w-full rounded-[18px] @3xl:w-full" />
          <div className="flex items-center justify-between">
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-11 w-32 rounded-full" />
          </div>
        </div>
        <div className="flex flex-col gap-3.5">
          <Skeleton className="h-9 w-3/4 rounded-xl" />
          <Skeleton className="h-4 w-full rounded-md" />
          <div className="flex gap-2">
            <Skeleton className="h-12 flex-1 rounded-full" />
            <Skeleton className="h-12 flex-1 rounded-full" />
          </div>
          <Skeleton className="h-21 rounded-3xl" />
          <div className="rounded-3xl border border-line bg-paper px-4 py-4">
            <Skeleton className="h-5 w-44 rounded-lg" />
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="mt-4 flex items-center gap-3">
                <Skeleton className="size-10 flex-none rounded-[14px]" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3 w-1/4 rounded-md" />
                  <Skeleton className="h-4 w-1/2 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
