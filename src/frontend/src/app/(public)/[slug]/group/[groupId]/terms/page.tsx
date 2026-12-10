import type { Metadata } from "next";
import { getPublicOrganizationOnServer } from "../../../../../../api/server";
import { publicHostConfig } from "../../../../../../lib/publicHostServer";
import { withCanonical } from "../../../../../../lib/publicMetadata";
import { GroupTermsHeader } from "../../../../../../features/group-terms/blocks/GroupTermsHeader";
import { GroupTermsHero } from "../../../../../../features/group-terms/blocks/GroupTermsHero";
import { GroupTermsList } from "../../../../../../features/group-terms/blocks/GroupTermsList";
import { GroupTermsPage } from "../../../../../../features/group-terms/GroupTermsPage";
import { groupTermsPath } from "../../../../../../routing/paths";

type Props = { params: Promise<{ slug: string; groupId: string }> };

/** Only the canonical address; the URL slug counts once the Organization
 * exists (the layout makes the same memoised read). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, groupId } = await params;
  const organization = await getPublicOrganizationOnServer(slug);
  return withCanonical({}, organization === null ? null : groupTermsPath(slug, groupId), publicHostConfig());
}

/** `/:slug/group/:groupId/terms`: the group tile and its upcoming terms. */
export default async function Page({ params }: Props) {
  const { slug, groupId } = await params;
  return (
    <GroupTermsPage key={`${slug}/${groupId}`} slug={slug} groupId={groupId}>
      <GroupTermsHeader />
      <GroupTermsHero />
      <GroupTermsList />
    </GroupTermsPage>
  );
}
