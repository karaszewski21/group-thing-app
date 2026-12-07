import { OrganizationGroupsHeader } from "../../../../features/organization-groups/blocks/OrganizationGroupsHeader";
import { OrganizationGroupsList } from "../../../../features/organization-groups/blocks/OrganizationGroupsList";
import { OrganizationGroupsPage } from "../../../../features/organization-groups/OrganizationGroupsPage";

type Props = { params: Promise<{ slug: string }> };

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
