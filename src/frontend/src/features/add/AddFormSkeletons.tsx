import type { ReactNode } from "react";
import { Skeleton } from "../../components/shared/Skeleton";

/** The forms under /add while they load, each in its own fields' shape. */

function Busy({ children }: { children: ReactNode }) {
  return (
    <div aria-busy="true">
      <span className="sr-only">Wczytywanie…</span>
      {children}
    </div>
  );
}

/** The white form card the event and term forms sit in. */
function FormCard({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-[22px] border border-line bg-paper p-5">{children}</div>;
}

/** A label over an input; `tall` for a textarea. */
function FieldSkeleton({ label = "w-20", tall = false }: { label?: string; tall?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Skeleton className={`h-3 rounded-md ${label}`} />
      <Skeleton className={`w-full rounded-xl ${tall ? "h-24" : "h-11"}`} />
    </div>
  );
}

function ButtonSkeleton({ className = "" }: { className?: string }) {
  return <Skeleton className={`h-11 w-full rounded-[13px] ${className}`} />;
}

/** One `FormScreen` card: its heading bar, then `children`. */
function ScreenCard({ heading = "w-32", children }: { heading?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-line bg-paper p-4 md:p-5">
      <Skeleton className={`h-5 rounded-lg ${heading}`} />
      {children}
    </div>
  );
}

/** `/add/product` on its `FormScreen`: the photos card (a column of its own on
 * a wide screen), „Co dodajesz?”, the category and condition rows, the place,
 * the three mode tiles and the submit bar. */
export function ItemFormSkeleton() {
  return (
    <Busy>
      <div className="mx-auto flex w-full max-w-180 flex-col gap-3.5 px-4 pt-3.5 pb-6 lg:grid lg:max-w-260 lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-5 lg:pt-5">
        <ScreenCard heading="w-20">
          <Skeleton className="aspect-4/3 w-full rounded-2xl lg:aspect-square" />
        </ScreenCard>
        <div className="flex flex-col gap-3.5">
          <ScreenCard heading="w-36">
            <FieldSkeleton label="w-14" />
            <FieldSkeleton label="w-24" tall />
          </ScreenCard>
          <ScreenCard heading="w-24">
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <Skeleton className="size-10.5 flex-none rounded-[14px]" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-3 w-36 rounded-md" />
                </div>
                <Skeleton className="h-3.5 w-16 rounded-md" />
              </div>
            ))}
          </ScreenCard>
          <ScreenCard heading="w-44">
            <Skeleton className="h-15 w-full rounded-[18px]" />
          </ScreenCard>
          <ScreenCard heading="w-52">
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((tile) => (
                <Skeleton key={tile} className="h-26 rounded-[18px]" />
              ))}
            </div>
          </ScreenCard>
          <div className="flex flex-col items-center gap-2 rounded-3xl border border-line bg-paper p-4">
            <Skeleton className="h-3.5 w-56 rounded-md" />
            <Skeleton className="h-14 w-full rounded-full" />
          </div>
        </div>
      </div>
    </Busy>
  );
}

/** `/add/event`: banner, name, start date and hour, end hour, place,
 * description and the save button. */
export function EventFormSkeleton() {
  return (
    <Busy>
      <FormCard>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="aspect-video w-full rounded-2xl" />
          <Skeleton className="h-2.5 w-36 rounded-md" />
        </div>
        <FieldSkeleton label="w-14" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-18 rounded-md" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-11 rounded-xl" />
          </div>
        </div>
        <FieldSkeleton label="w-28" />
        <FieldSkeleton label="w-16" />
        <FieldSkeleton label="w-10" tall />
        <ButtonSkeleton className="mt-1" />
      </FormCard>
    </Busy>
  );
}

/** `/add/term`: group, date and hour, description, place, capacity, price,
 * the needed-items button and the save button. */
export function TermFormSkeleton() {
  return (
    <Busy>
      <FormCard>
        <FieldSkeleton label="w-12" />
        <FieldSkeleton label="w-28" />
        <FieldSkeleton label="w-32" />
        <FieldSkeleton label="w-16" />
        <FieldSkeleton label="w-20" />
        <FieldSkeleton label="w-16" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-44 rounded-md" />
          <Skeleton className="h-7 w-36 rounded-full" />
        </div>
        <ButtonSkeleton className="mt-1" />
      </FormCard>
    </Busy>
  );
}

/** `/add/wanted`: the back link, title and intro, the name field with its
 * count, the closed "refine" disclosure and the save button. */
export function WantFormSkeleton() {
  return (
    <Busy>
      <div className="flex flex-col">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="mt-3.5 h-9 w-56 rounded-xl" />
        <Skeleton className="mt-2 h-3.5 w-full rounded-md" />
        <Skeleton className="mt-1.5 h-3.5 w-2/3 rounded-md" />
        <div className="mt-3.5 flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-3 w-28 rounded-md" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-2.5 w-20 rounded-md" />
          </div>
          <Skeleton className="h-12 w-full rounded-2xl" />
          <Skeleton className="h-12 w-full rounded-[13px]" />
        </div>
      </div>
    </Busy>
  );
}
