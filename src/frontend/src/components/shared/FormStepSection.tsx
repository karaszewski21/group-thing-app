import type { ReactNode } from "react";

/** The numbered badge of a form step, also usable inside another heading. */
export function StepNumber({ step }: { step: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6.5 shrink-0 items-center justify-center rounded-full bg-primary-soft font-sans text-[13px] font-extrabold text-primary-fg"
    >
      {step}
    </span>
  );
}

/** One numbered card of a long form („1 Co to za wydarzenie?”); `headingId`
 * names the section. */
export function FormStepSection({
  step,
  title,
  headingId,
  optional = false,
  children,
}: {
  step: number;
  title: string;
  headingId: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="rounded-3xl border border-line bg-paper p-5">
      <h2 id={headingId} className="flex items-center gap-2.5 font-serif text-[19px] font-extrabold text-ink">
        <StepNumber step={step} />
        {title}
        {optional && (
          <>
            {" "}
            <span className="font-sans text-[13px] font-semibold text-ink-soft">(opcjonalnie)</span>
          </>
        )}
      </h2>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

/** A card holding a block that brings its own heading (e.g. the scene picker). */
export function FormStepCard({ children }: { children: ReactNode }) {
  return <div className="rounded-3xl border border-line bg-paper p-5">{children}</div>;
}
