import type { Metadata } from "next";
import { getItemOnServer, getPublicOrganizationOnServer } from "../../../../../api/server";
import { ItemChatButton } from "../../../../../features/product/blocks/ItemChatButton";
import { ItemDescription } from "../../../../../features/product/blocks/ItemDescription";
import { ItemHeader } from "../../../../../features/product/blocks/ItemHeader";
import { ItemHero } from "../../../../../features/product/blocks/ItemHero";
import { ItemLocation } from "../../../../../features/product/blocks/ItemLocation";
import { ItemOwner } from "../../../../../features/product/blocks/ItemOwner";
import { ItemPickupActions } from "../../../../../features/product/blocks/ItemPickupActions";
import { ItemPickupPlaces } from "../../../../../features/product/blocks/ItemPickupPlaces";
import { ItemStatus } from "../../../../../features/product/blocks/ItemStatus";
import { ItemLayout, ItemPage } from "../../../../../features/product/ItemPage";
import { publicHostConfig } from "../../../../../lib/publicHostServer";
import { itemMetadata, withCanonical } from "../../../../../lib/publicMetadata";

type Props = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const metadata = itemMetadata(await getItemOnServer(id));
  const config = publicHostConfig();
  // The item names no owner slug: the URL's counts once the Organization exists.
  const organization = config.enabled ? await getPublicOrganizationOnServer(slug) : null;
  return withCanonical(metadata, organization === null ? null : `/${slug}/product/${id}`, config);
}

export default async function Page({ params }: Props) {
  const { slug, id } = await params;
  return (
    <ItemPage slug={slug} id={id}>
      <ItemLayout
        hero={<ItemHero />}
        aside={
          <>
            <ItemHeader />
            <ItemStatus />
            <ItemOwner />
            <ItemPickupActions />
            <ItemChatButton />
          </>
        }
        main={
          <>
            <ItemDescription />
            <ItemLocation />
            <ItemPickupPlaces />
          </>
        }
      />
    </ItemPage>
  );
}
