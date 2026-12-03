"use client";

import { Skeleton } from "../../components/shared/Skeleton";
import { ItemBackButton } from "./ItemBackButton";
import { ItemLayout } from "./ItemPage";

/** The item page while its details load (also the route's `loading.tsx`),
 * in the page's own frame: the photo, then the name, the owner and the
 * pickup card (beside the photo in the wide layout), then the description.
 * Runs inside the organizer's theme, so the photo area already takes their
 * palette. */
export function ItemPageSkeleton() {
  return (
    <div aria-busy="true" className="flex-1 overflow-y-auto pb-6 lg:overflow-visible">
      <span className="sr-only">Wczytywanie rzeczy…</span>
      <ItemLayout
        hero={
          <div className="relative">
            <Skeleton tone="primary" className="aspect-4/3 w-full @4xl:rounded-[32px]" />
            <div className="absolute top-4 left-4">
              <ItemBackButton overlay />
            </div>
          </div>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Skeleton className="h-6.5 w-22 rounded-full" />
              <Skeleton className="h-6.5 w-18 rounded-full" />
            </div>
            <Skeleton className="h-8 w-4/5 rounded-xl @4xl:h-10" />
            <Skeleton className="h-3.5 w-1/2 rounded-md" />
            <div className="mt-1 flex items-center gap-3 rounded-[20px] border border-line bg-paper p-2.5">
              <Skeleton tone="primary" className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-1/2 rounded-md" />
                <Skeleton className="h-3 w-2/3 rounded-md" />
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-[28px] border border-line bg-paper p-5">
              <Skeleton className="h-3 w-32 rounded-md" />
              <Skeleton className="mt-1 h-18 w-full rounded-[20px]" />
              <Skeleton className="h-18 w-full rounded-[20px]" />
            </div>
          </div>
        }
        main={
          <div className="mt-4 flex flex-col gap-2.5 rounded-3xl border border-line bg-paper p-5">
            <Skeleton className="h-3 w-16 rounded-md" />
            <Skeleton className="h-3 w-full rounded-md" />
            <Skeleton className="h-3 w-[92%] rounded-md" />
            <Skeleton className="h-3 w-3/5 rounded-md" />
          </div>
        }
      />
    </div>
  );
}
