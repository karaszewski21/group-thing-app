"use client";

import { ItemBackButton } from "../ItemBackButton";
import { ItemGallery } from "../ItemGallery";
import { useItemPage } from "../ItemPageContext";

/** The gallery with the back button over it: full-bleed on a phone, a
 * rounded photo with thumbnails in the wide layout. */
export function ItemHero() {
  const { item } = useItemPage();
  const deleted = item.deleted_at !== null;
  return (
    <div className="relative">
      <ItemGallery
        name={item.name}
        photos={item.photos}
        productPhotoUrl={item.product_photo_url}
        faded={deleted}
        showOwnerHint={item.is_owner && !deleted}
      />
      <div className="absolute top-4 left-4">
        <ItemBackButton overlay />
      </div>
    </div>
  );
}
