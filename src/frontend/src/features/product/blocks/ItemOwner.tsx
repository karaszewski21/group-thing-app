"use client";

import { Avatar } from "../../../components/shared/Avatar";
import { Link } from "../../../routing/navigation";
import { ownerPagePath } from "../../../routing/paths";
import { useItemPage } from "../ItemPageContext";

/** The owner with a link to all their listed items, right above the pickup
 * actions so the viewer sees who they deal with; not on the owner's own view. */
export function ItemOwner() {
  const { view } = useItemPage();
  if (view.kind === "loading" || view.kind === "hidden" || view.kind === "error" || view.kind === "own") return null;
  const { owner } = view;
  return (
    <section
      className="mt-4 flex items-center gap-3 rounded-[20px] border border-line bg-paper py-2.5 pr-4 pl-2.5"
      aria-label="Właściciel"
    >
      <Avatar name={owner.display_name} size="md" />
      <div className="min-w-0">
        <Link
          to={ownerPagePath(owner)}
          className="block truncate text-[15px] font-extrabold text-ink no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {owner.display_name}
        </Link>
        <Link
          to={`/${owner.slug ?? owner.party_id}/items`}
          className="text-[13px] font-extrabold text-primary-fg no-underline hover:underline"
        >
          {`Zobacz wszystkie rzeczy (${owner.items_total}) ›`}
        </Link>
      </div>
    </section>
  );
}
