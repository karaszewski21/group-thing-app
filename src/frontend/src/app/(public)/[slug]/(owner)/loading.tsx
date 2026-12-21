"use client";

import { OrganizerPageSkeleton } from "../../../../features/organization-public/OrganizerPageSkeleton";
import { PartyProfileSkeleton } from "../../../../features/profile-public/PartyProfileSkeleton";
import { useAppParams } from "../../../../routing/navigation";
import { isPartyId } from "../../../../routing/paths";

/** In `(owner)`, so it covers only the owner's own page: beside the layout it
 * would also flash before the item, term and list pages under the slug. */
export default function Loading() {
  const { slug = "" } = useAppParams<{ slug: string }>();
  return isPartyId(slug) ? <PartyProfileSkeleton /> : <OrganizerPageSkeleton />;
}
