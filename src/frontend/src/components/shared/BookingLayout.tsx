import type { ReactNode } from "react";

/**
 * The term and event pages' arrangement. On a phone: the showcase (`hero`,
 * the term's scene or the event's banner) edge to edge at the top, then the
 * title (`header`) and the booking card (`aside`) joined into one card right
 * under it, then the sections (`main`). From `@4xl` two columns: header,
 * showcase and sections on the left, the booking card sticky on the right.
 * The card never overlaps the showcase: seats can sit at its bottom edge.
 */
export function BookingLayout({
  hero,
  header,
  aside,
  main,
}: {
  hero: ReactNode;
  header: ReactNode;
  aside: ReactNode;
  main: ReactNode;
}) {
  return (
    <div className="@container flex-1 pb-6">
      <div className="mx-auto grid w-full max-w-300 grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_400px] @4xl:grid-rows-[auto_auto_1fr] @4xl:gap-x-4 @4xl:px-2">
        <div className="@4xl:col-start-1 @4xl:row-start-2 @4xl:px-5">{hero}</div>
        <div className="mx-3 mt-3 rounded-t-[28px] border-x border-t border-line bg-paper px-5 pt-4 @4xl:col-start-1 @4xl:row-start-1 @4xl:mx-0 @4xl:mt-0 @4xl:rounded-none @4xl:border-0 @4xl:bg-transparent @4xl:pt-3 @4xl:pb-4">
          {header}
        </div>
        <div className="mx-3 rounded-b-[28px] border-x border-b border-line bg-paper px-5 pb-5 @4xl:shadow-[0_14px_36px_-22px_rgba(19,38,29,.35)] @4xl:sticky @4xl:top-24 @4xl:col-start-2 @4xl:row-span-3 @4xl:row-start-1 @4xl:mx-0 @4xl:mt-3 @4xl:self-start @4xl:rounded-[28px] @4xl:border @4xl:pt-5">
          {aside}
        </div>
        <div className="@4xl:col-start-1 @4xl:row-start-3">{main}</div>
      </div>
    </div>
  );
}
