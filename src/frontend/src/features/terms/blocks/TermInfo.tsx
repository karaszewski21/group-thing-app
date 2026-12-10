"use client";

import type { ReactNode } from "react";
import { usePublicUrl } from "../../../lib/usePublicUrl";
import { useAppPathname } from "../../../routing/navigation";
import { TermBookingCard } from "../components/TermBookingCard";
import { useTermPage } from "../TermPageContext";

/** The booking card: when and where the term takes place, its price, seats
 * and points, the viewer's actions (`children`) and the calendar and
 * copy-link actions; nothing without a term. */
export function TermInfo({ children }: { children?: ReactNode }) {
  const { view, showToast } = useTermPage();
  const publicUrl = usePublicUrl();
  const pathname = useAppPathname();
  const { group } = view;
  if (!group.term) {
    return (
      <section aria-label="Termin zajęć">
        <p className="text-sm text-ink-soft">Organizator nie dodał jeszcze żadnych zajęć.</p>
      </section>
    );
  }
  return (
    <TermBookingCard
      term={group.term}
      groupName={group.name}
      url={publicUrl(pathname)}
      onCopyLink={() => showToast("Skopiowano link")}
    >
      {children}
    </TermBookingCard>
  );
}
