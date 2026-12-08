"use client";

import type { ReactNode } from "react";
import { PageFrame } from "../../components/shared/PageFrame";
import { Skeleton } from "../../components/shared/Skeleton";
import { useAppNavigate, useHasInAppHistory } from "../../routing/navigation";

const BACK_BUTTON =
  "inline-flex min-h-[44px] items-center gap-1.5 self-start text-[14px] font-bold text-primary-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** "Wróć": the previous in-app page, else Start. `className` places it, e.g.
 * as a pill over the banner. */
export function BackButton({ className = BACK_BUTTON }: { className?: string }) {
  const navigate = useAppNavigate();
  const hasInAppHistory = useHasInAppHistory();
  return (
    <button type="button" onClick={() => (hasInAppHistory ? navigate(-1) : navigate("/"))} className={className}>
      <span aria-hidden="true">‹</span>
      Wróć
    </button>
  );
}

/** The profile's column: a phone's width, on a wide screen the app's; the
 * banner layout spans it edge to edge. */
export function PartyProfileColumn({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col pb-8 lg:max-w-[1200px] lg:px-3">{children}</div>
    </PageFrame>
  );
}

/** The column with the back button and side padding, for the skeleton and
 * the error state. */
export function PartyProfileFrame({ children }: { children: ReactNode }) {
  return (
    <PartyProfileColumn>
      <div className="flex flex-col gap-5 px-6 pt-4">
        <BackButton />
        {children}
      </div>
    </PartyProfileColumn>
  );
}

/** One item card's shape: the square photo and the name's two lines. */
function ItemCardSkeleton() {
  return (
    <div className="flex flex-col rounded-[20px] border border-line bg-paper p-2 md:rounded-[22px] md:p-2.5">
      <Skeleton className="aspect-square w-full rounded-[14px] md:rounded-2xl" />
      <Skeleton className="mt-2.5 h-3.5 w-4/5 rounded-md" />
      <Skeleton className="mt-1.5 mb-1 h-3 w-1/2 rounded-md" />
    </div>
  );
}

/** The route's `loading.tsx` and the page before the profile loads, laid
 * out like the BANNER layout: the rounded banner, the avatar overlapping its
 * lower-left edge, the name, the bio, the count pill and the item grid. */
export function PartyProfileSkeleton() {
  return (
    <PartyProfileColumn>
      <div aria-busy="true" className="flex flex-col gap-6 lg:gap-8">
        <span className="sr-only">Wczytywanie…</span>
        <div className="flex flex-col">
          <div className="px-3 pt-2.5">
            <div className="relative h-[150px] rounded-[22px] bg-line/60 lg:aspect-[366/150] lg:h-auto lg:rounded-[28px]">
              <Skeleton className="absolute top-2.5 left-2.5 h-10 w-20 rounded-full" tone="paper" />
            </div>
            <div className="relative z-[1] -mt-[46px] ml-3.5 w-fit lg:-mt-[70px] lg:ml-7">
              <span className="block size-[92px] rounded-full border-4 border-paper bg-paper lg:size-[140px] lg:border-[5px]">
                <Skeleton className="size-full rounded-full" />
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2.5 px-4 pt-3 lg:-mt-[66px] lg:max-w-[780px] lg:pt-0 lg:pr-7 lg:pl-[196px]">
            <Skeleton className="h-7 w-52 rounded-xl lg:h-9 lg:w-72" />
            <Skeleton className="h-3.5 w-[90%] rounded-md" />
            <Skeleton className="h-3.5 w-3/5 rounded-md" />
            <Skeleton className="h-6 w-56 rounded-full" />
          </div>
        </div>
        <div className="flex flex-col gap-3 px-6 lg:max-w-[calc(100%-376px)]">
          <Skeleton className="h-6 w-48 rounded-lg" />
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
            {[0, 1, 2, 3].map((index) => (
              <ItemCardSkeleton key={index} />
            ))}
          </div>
        </div>
      </div>
    </PartyProfileColumn>
  );
}
