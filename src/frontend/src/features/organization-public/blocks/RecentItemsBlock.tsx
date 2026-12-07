import { SectionHeading } from "../../../components/shared/SectionHeading";
import { useId } from "react";
import { itemPagePath } from "../../product/useItemRoutes";
import { itemsOf } from "../layouts/layoutData";
import type { BlockProps, OrganizerPageData } from "../layouts/types";
import { ItemCard } from "../../../components/shared/ItemCard";

// eslint-disable-next-line react-refresh/only-export-components -- the renderer reads each block's isEmpty next to it
export function isRecentItemsEmpty(data: OrganizerPageData): boolean {
  return itemsOf(data.directory).length === 0;
}

/** The owner's newest listed items, each tile opening its product page.
 * `featured`: headed as the page's main offer, for a layout built around items. */
export function RecentItemsBlock({ data, variant }: BlockProps) {
  const headingId = useId();
  const items = itemsOf(data.directory);
  if (items.length === 0) return null;
  const slug = data.organization.slug;

  return (
    <section aria-labelledby={headingId} className="px-6 pt-6">
      <SectionHeading id={headingId} link={{ to: `/${slug}/items`, what: "rzeczy" }}>
        {variant === "featured" ? "Rzeczy do oddania i wymiany" : "Ostatnio dodane rzeczy"}
      </SectionHeading>
      <ul className={`grid grid-cols-2 gap-2.5 ${variant === "featured" ? "lg:grid-cols-3" : "lg:grid-cols-4"} lg:gap-3`}>
        {items.map((item) => (
          <li key={item.item_id}>
            <ItemCard
              href={itemPagePath(slug, item.item_id)}
              name={item.product_name}
              condition={item.condition}
              thumbUrl={item.thumb_url}
              mode={item.mode}
              pointsPrice={item.points_price}
              reservation={item.reservation}
              pendingProposals={item.pending_proposals}
              proposedByMe={item.proposed_by_me}
              featured={item.is_featured}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
