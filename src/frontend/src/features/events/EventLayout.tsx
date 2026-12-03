import type { ReactNode } from "react";

/** The event page's two columns: on a wide container the header and `main`
 * on the left and the booking card (`aside`) sticky on the right; on a
 * narrow one header → aside → main. */
export function EventLayout({ header, aside, main }: { header: ReactNode; aside: ReactNode; main: ReactNode }) {
  return (
    <div className="@container flex-1 pb-6">
      <div className="mx-auto grid w-full max-w-300 grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_400px] @4xl:grid-rows-[auto_1fr] @4xl:gap-x-4 @4xl:px-2">
        <div className="@4xl:col-start-1 @4xl:row-start-1">{header}</div>
        <div className="@4xl:sticky @4xl:top-24 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1 @4xl:self-start">
          {aside}
        </div>
        <div className="@4xl:col-start-1 @4xl:row-start-2">{main}</div>
      </div>
    </div>
  );
}
