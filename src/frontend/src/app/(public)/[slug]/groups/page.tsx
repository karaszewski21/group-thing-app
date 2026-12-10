import type { Metadata } from "next";
import { getPublicOrganizationOnServer } from "../../../../api/server";
import { publicHostConfig } from "../../../../lib/publicHostServer";
import { withCanonical } from "../../../../lib/publicMetadata";
import { OrganizationGroupsHeader } from "../../../../features/organization-groups/blocks/OrganizationGroupsHeader";
import { OrganizationGroupsList } from "../../../../features/organization-groups/blocks/OrganizationGroupsList";
import { OrganizationGroupsPage } from "../../../../features/organization-groups/OrganizationGroupsPage";
import { organizationGroupsPath } from "../../../../routing/paths";

type Props = { params: Promise<{ slug: string }> };

/** Only the canonical address; the URL slug counts once the Organization
 * exists (the layout makes the same memoised read). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const organization = await getPublicOrganizationOnServer(slug);
  return withCanonical({}, organization === null ? null : organizationGroupsPath(slug), publicHostConfig());
}

/** `/:slug/groups`: every public group of the Organization. */
export default async function Page({ params }: Props) {
  const { slug } = await params;
  return (
    <OrganizationGroupsPage key={slug} slug={slug}>
      <OrganizationGroupsHeader />
      <OrganizationGroupsList />
    </OrganizationGroupsPage>
  );
}
