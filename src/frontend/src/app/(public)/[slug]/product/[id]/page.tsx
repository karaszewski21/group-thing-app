import type { Metadata } from "next";
import { getItemOnServer } from "../../../../../api/server";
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
import { itemMetadata } from "../../../../../lib/publicMetadata";

type Props = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return itemMetadata(await getItemOnServer((await params).id));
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
