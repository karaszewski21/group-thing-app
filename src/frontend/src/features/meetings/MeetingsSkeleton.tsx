import { Skeleton } from "../../components/shared/Skeleton";

/** Agenda rows while a `/meetings` tab loads, shaped like the meeting cards:
 * the date block, the chips, the title, the time and the sign-ups bar. */
export function MeetingRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-2.5">
      <span className="sr-only">Wczytywanie spotkań…</span>
      <Skeleton className="mb-0.5 h-5 w-28 rounded-lg" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-start gap-3 rounded-[22px] border border-line bg-paper p-3.5">
          <Skeleton className="h-16 w-14 flex-none rounded-[18px]" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-28 rounded-full" />
            <Skeleton className={`h-4.5 rounded-lg ${i % 2 ? "w-2/3" : "w-1/2"}`} />
            <Skeleton className="h-3 w-3/5 rounded-md" />
            <Skeleton className="mt-1 h-1.5 w-full rounded-full" />
          </div>
          <Skeleton className="h-8 w-8 flex-none rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** `/meetings` while it loads: the „Terminy” header, the two tabs and the agenda rows. */
export function MeetingsSkeleton() {
  return (
    <div aria-busy="true" className="@container mx-auto w-full max-w-200">
      <div className="mb-4 flex items-end justify-between gap-3">
        <Skeleton className="h-8 w-36 rounded-xl @2xl:h-10" />
        <Skeleton className="h-11 w-32 rounded-full" />
      </div>
      <Skeleton className="mb-5 h-12.5 w-full rounded-full @2xl:w-100" />
      <MeetingRowsSkeleton />
    </div>
  );
}
