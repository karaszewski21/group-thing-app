import { BookingLayout } from "../../../components/shared/BookingLayout";
import { BOOKING_SECTION } from "../../../components/shared/bookingSectionStyles";
import { Skeleton } from "../../../components/shared/Skeleton";
import { PAGE_SHELL } from "../../../components/shared/uiStyles";

/** The showcase's shape: the term's 4:5 scene, or the event's wide cover. */
const HERO_CLASS = {
  scene: "aspect-[4/5] w-full rounded-b-[32px] @4xl:mt-1 @4xl:max-w-130 @4xl:rounded-[32px]",
  banner: "aspect-[16/7] w-full rounded-b-[32px] @4xl:aspect-[16/5] @4xl:rounded-[32px]",
} as const;

function SectionSkeleton({ lines }: { lines: string[] }) {
  return (
    <div className={`${BOOKING_SECTION} flex flex-col gap-2.5`}>
      <Skeleton className="mb-1 h-6 w-40 rounded-lg" />
      {lines.map((width) => (
        <Skeleton key={width} className={`h-3.5 rounded-md ${width}`} />
      ))}
    </div>
  );
}

/** The term and event pages while their data loads, in the pages' own
 * `BookingLayout`: the showcase, the title joined with the booking card
 * (date tile, place, chips, the sign-up button, the calendar and link
 * buttons), then the section cards and the attendee list. The organizer's
 * palette is not known yet, so everything stays in the app's own colors. */
export function TermPageSkeleton({ hero = "scene" }: { hero?: keyof typeof HERO_CLASS }) {
  return (
    <div aria-busy="true" className={PAGE_SHELL}>
      <span className="sr-only">Wczytywanie...</span>
      <BookingLayout
        hero={<Skeleton className={HERO_CLASS[hero]} />}
        header={
          <div className="flex flex-col gap-2.5 pb-3.5 @4xl:pb-0">
            <Skeleton className="h-8 w-3/4 rounded-xl @4xl:h-10 @4xl:w-80" />
          </div>
        }
        aside={
          <div>
            <div className="flex items-center gap-3.5">
              <Skeleton className="h-16 w-14 shrink-0 rounded-[18px]" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3 w-16 rounded-md" />
                <Skeleton className="h-4 w-[80%] rounded-lg" />
                <Skeleton className="h-3.5 w-20 rounded-md" />
              </div>
            </div>
            <div className="mt-3.5 border-t border-line pt-3.5">
              <Skeleton className="h-4 w-[75%] rounded-lg" />
            </div>
            <div className="mt-3 flex gap-1.5">
              <Skeleton className="h-7.5 w-36 rounded-full" />
              <Skeleton className="h-7.5 w-28 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-13 rounded-full" />
            <div className="mt-3.5 flex gap-2">
              <Skeleton className="h-10 w-40 rounded-full" />
              <Skeleton className="h-10 w-28 rounded-full" />
            </div>
          </div>
        }
        main={
          <>
            <SectionSkeleton lines={["w-[85%]", "w-3/5"]} />
            <SectionSkeleton lines={["w-[70%]", "w-1/2"]} />
            <Skeleton className="mx-5 mt-7 h-7 w-56 rounded-lg" />
            <div className={`${BOOKING_SECTION} flex flex-col divide-y divide-line py-2`}>
              {["w-3/5", "w-1/2", "w-[58%]"].map((width) => (
                <div key={width} className="flex items-center gap-3 py-3">
                  <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                  <Skeleton className={`h-4 rounded-md ${width}`} />
                </div>
              ))}
            </div>
          </>
        }
      />
    </div>
  );
}
