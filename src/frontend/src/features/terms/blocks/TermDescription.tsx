"use client";

import { BOOKING_SECTION, BOOKING_SECTION_HEADING } from "../../../components/shared/bookingSectionStyles";
import { useTermPage } from "../TermPageContext";

/** "O zajęciach": the term's description; nothing without one. */
export function TermDescription() {
  const description = useTermPage().view.group.term?.description;
  if (!description) return null;
  return (
    <section className={BOOKING_SECTION} aria-labelledby="term-description-heading">
      <h2 id="term-description-heading" className={BOOKING_SECTION_HEADING}>
        O zajęciach
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed whitespace-pre-line wrap-break-word text-ink">{description}</p>
    </section>
  );
}
