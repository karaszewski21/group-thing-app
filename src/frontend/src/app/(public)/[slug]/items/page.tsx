import type { Metadata } from "next";
import { getPublicOrganizationOnServer } from "../../../../api/server";
import { publicHostConfig } from "../../../../lib/publicHostServer";
import { withCanonical } from "../../../../lib/publicMetadata";
import { OwnerItemsHeader } from "../../../../features/items/blocks/OwnerItemsHeader";
import { OwnerItemsList } from "../../../../features/items/blocks/OwnerItemsList";
import { OwnerItemsPickup } from "../../../../features/items/blocks/OwnerItemsPickup";
import { OwnerItemsPage } from "../../../../features/items/OwnerItemsPage";

type Props = { params: Promise<{ slug: string }> };

/** Only the canonical address; the URL slug counts once the Organization
 * exists (the layout makes the same memoised read). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const organization = await getPublicOrganizationOnServer(slug);
  return withCanonical({}, organization === null ? null : `/${slug}/items`, publicHostConfig());
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return (
    <OwnerItemsPage slug={slug}>
      <OwnerItemsHeader />
      <OwnerItemsPickup />
      <OwnerItemsList />
    </OwnerItemsPage>
  );
}
