import type { Metadata } from "next";
import { getPublicOrganizationOnServer } from "../../../../api/server";
import { publicHostConfig } from "../../../../lib/publicHostServer";
import { withCanonical } from "../../../../lib/publicMetadata";
import { OwnerMeetingsHeader } from "../../../../features/meetings/blocks/OwnerMeetingsHeader";
import { OwnerMeetingsList } from "../../../../features/meetings/blocks/OwnerMeetingsList";
import { OwnerMeetingsPage } from "../../../../features/meetings/OwnerMeetingsPage";

type Props = { params: Promise<{ slug: string }> };

/** Only the canonical address; the URL slug counts once the Organization
 * exists (the layout makes the same memoised read). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const organization = await getPublicOrganizationOnServer(slug);
  return withCanonical({}, organization === null ? null : `/${slug}/meetings`, publicHostConfig());
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return (
    <OwnerMeetingsPage slug={slug}>
      <OwnerMeetingsHeader />
      <OwnerMeetingsList />
    </OwnerMeetingsPage>
  );
}
