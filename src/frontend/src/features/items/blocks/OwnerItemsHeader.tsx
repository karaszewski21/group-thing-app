"use client";

import { OwnerPageHeader } from "../../../components/shared/OwnerPageHeader";
import { pluralPl } from "../../../utils/plural";
import { useOwnerItemsPage } from "../OwnerItemsContext";

/** The owner's banner strip, the page heading and the listed-item count. */
export function OwnerItemsHeader() {
  const { owner, counts } = useOwnerItemsPage();
  const total = counts.GIFT + counts.SWAP + counts.POINTS;
  return (
    <header>
      <title>{`Rzeczy · ${owner.display_name}`}</title>
      <OwnerPageHeader owner={owner} />
      <div className="flex items-baseline justify-between gap-3 px-4 pt-5">
        <h1 className="font-serif text-[26px] leading-tight font-extrabold text-ink">
          Rzeczy<span className="sr-only">: {owner.display_name}</span>
        </h1>
        {total > 0 && (
          <span className="text-[13px] text-ink-soft">
            {total} {pluralPl(total, "rzecz", "rzeczy", "rzeczy")}
          </span>
        )}
      </div>
    </header>
  );
}
