import { type ComponentType } from "react";
import { AboutBlock, isAboutEmpty } from "./blocks/AboutBlock";
import { BlockSkeleton } from "../../components/shared/BlockSkeleton";
import { EmptyStateBlock } from "./blocks/EmptyStateBlock";
import { GalleryBlock, isGalleryEmpty } from "./blocks/GalleryBlock";
import { GhostBlock } from "./blocks/GhostBlock";
import { GroupsGridBlock, isGroupsGridEmpty } from "./blocks/GroupsGridBlock";
import { HeroBlock } from "./blocks/HeroBlock";
import { isItemStatsEmpty, ItemStatsBlock } from "./blocks/ItemStatsBlock";
import { LinkStackBlock } from "./blocks/LinkStackBlock";
import { isMeetingLinksEmpty, MeetingLinksBlock } from "./blocks/MeetingLinksBlock";
import { isNextDateCtaEmpty, NextDateCtaBlock } from "./blocks/NextDateCtaBlock";
import { isRecentItemsEmpty, RecentItemsBlock } from "./blocks/RecentItemsBlock";
import { ShareBlock } from "./blocks/ShareBlock";
import { isStatsEmpty, StatsBlock } from "./blocks/StatsBlock";
import { isUpcomingDatesEmpty, UpcomingDatesBlock } from "./blocks/UpcomingDatesBlock";
import { useOwnerPageEditing } from "../owner-page/ownerPageEditing";
import { groupsOf } from "./layouts/layoutData";
import type {
  BlockId,
  BlockProps,
  BlockSlot,
  OrganizerPageData,
  PageLayoutDefinition,
  RenderMode,
} from "./layouts/types";

/** `Component: null` = no content source yet: skipped for visitors, a ghost
 * for the owner. `directory` blocks read `data.directory`, so they get a
 * skeleton while it loads and are hidden (visitor) or a neutral ghost (owner)
 * when it is unavailable, so their `isEmpty` is only asked once it is ready;
 * other blocks are asked right away. */
interface BlockDefinition {
  Component: ComponentType<BlockProps> | null;
  directory?: true;
  isEmpty?: (data: OrganizerPageData) => boolean;
  /** The owner fills it in place on the page, so it shows for them even empty. */
  editedInPlace?: true;
}

const BLOCKS: Record<BlockId, BlockDefinition> = {
  hero: { Component: HeroBlock },
  share: { Component: ShareBlock },
  about: { Component: AboutBlock, isEmpty: isAboutEmpty, editedInPlace: true },
  gallery: { Component: GalleryBlock, isEmpty: isGalleryEmpty, editedInPlace: true },
  "link-stack": { Component: LinkStackBlock },
  footer: { Component: null },
  stats: { Component: StatsBlock, directory: true, isEmpty: isStatsEmpty },
  "upcoming-dates": { Component: UpcomingDatesBlock, directory: true, isEmpty: isUpcomingDatesEmpty },
  "next-date-cta": { Component: NextDateCtaBlock, directory: true, isEmpty: isNextDateCtaEmpty },
  "groups-grid": { Component: GroupsGridBlock, directory: true, isEmpty: isGroupsGridEmpty },
  "item-stats": { Component: ItemStatsBlock, directory: true, isEmpty: isItemStatsEmpty },
  "recent-items": { Component: RecentItemsBlock, directory: true, isEmpty: isRecentItemsEmpty },
  "meeting-links": { Component: MeetingLinksBlock, directory: true, isEmpty: isMeetingLinksEmpty },
};

const GRID_SKELETON_BLOCKS = new Set<BlockId>(["stats", "groups-grid", "item-stats", "recent-items"]);

/** Without a known group count (loading or unavailable), only the first slot
 * of a block id matches, so a single skeleton or ghost stands for its variants. */
function matchesWhen(slot: BlockSlot, index: number, slots: BlockSlot[], data: OrganizerPageData): boolean {
  if (!slot.when) return true;
  if (!data.directory) return slots.findIndex((other) => other.block === slot.block) === index;
  const groups = groupsOf(data.directory).length;
  const { minGroups, maxGroups } = slot.when;
  return (minGroups === undefined || groups >= minGroups) && (maxGroups === undefined || groups <= maxGroups);
}

interface LayoutRendererProps {
  layout: PageLayoutDefinition;
  data: OrganizerPageData;
  mode: RenderMode;
}

/** Renders a layout's blocks in order inside its frame. The root is `flex-1`
 * so it fills the page wrapper, which owns the viewport-height rule. The owner
 * never sees an empty state and visitors never see ghosts. */
export function LayoutRenderer({ layout, data, mode }: LayoutRendererProps) {
  const centered = layout.frame === "centered";
  const owner = mode === "owner-edit";
  const editsInPlace = useOwnerPageEditing() !== null;

  function renderSlot(slot: BlockSlot, key: string) {
    const { Component, directory, isEmpty, editedInPlace } = BLOCKS[slot.block];
    const emptyState = (unavailable: boolean) =>
      slot.primary ? (
        <EmptyStateBlock key={key} layoutKey={layout.key} organization={data.organization} unavailable={unavailable} />
      ) : null;

    if (directory && data.directoryStatus === "loading") {
      return <BlockSkeleton key={key} shape={GRID_SKELETON_BLOCKS.has(slot.block) ? "grid" : "rows"} />;
    }
    if (directory && data.directoryStatus === "unavailable") {
      return owner ? <GhostBlock key={key} block={slot.block} unavailable /> : emptyState(true);
    }
    if (isEmpty?.(data) && !(editedInPlace && editsInPlace)) {
      return owner ? <GhostBlock key={key} block={slot.block} /> : emptyState(false);
    }
    if (Component) {
      return <Component key={key} data={data} variant={slot.variant} mode={mode} />;
    }
    return owner ? <GhostBlock key={key} block={slot.block} /> : null;
  }

  // Each rendered block keeps its place in the layout's order: on a phone the
  // two columns below dissolve (`contents`) and `order` puts the blocks back
  // in sequence; on a wide screen the side blocks stack in their own column.
  const placed = layout.blocks.flatMap((slot, index) => {
    if (!matchesWhen(slot, index, layout.blocks, data)) return [];
    const element = renderSlot(slot, `${slot.block}-${index}`);
    return element ? [{ slot, index, element }] : [];
  });
  const heroInColumn = layout.heroInColumn === true && !centered;
  const hero = heroInColumn ? [] : placed.filter(({ slot }) => slot.block === "hero");
  const body = heroInColumn ? placed : placed.filter(({ slot }) => slot.block !== "hero");
  const inOrder = ({ index, element }: (typeof placed)[number]) => (
    <div key={index} style={{ order: index }} className="lg:order-none">
      {element}
    </div>
  );
  const COLUMN = "mx-auto w-full max-w-[430px] lg:max-w-[1200px] lg:px-3";

  return (
    <div
      data-frame={layout.frame}
      className={`flex flex-1 flex-col font-sans ${centered ? "bg-primary pb-8 text-on-primary" : "bg-cream text-ink"}`}
    >
      {/* The centered banner spans the screen; the others keep to the column. */}
      {hero.length > 0 && (
        <div className={centered ? "mx-auto w-full max-w-[430px] lg:max-w-none" : COLUMN}>
          {hero.map(({ element }) => element)}
        </div>
      )}
      {centered ? (
        <div className="mx-auto w-full max-w-[430px] lg:max-w-[640px]">{body.map(({ element }) => element)}</div>
      ) : (
        <div
          className={`${COLUMN} flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-4 lg:pb-10 ${heroInColumn ? "" : "lg:pt-2"}`}
        >
          <div className="contents lg:flex lg:min-w-0 lg:flex-col">
            {body.filter(({ slot }) => !slot.side).map(inOrder)}
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col">
            {body.filter(({ slot }) => slot.side).map(inOrder)}
          </div>
        </div>
      )}
    </div>
  );
}
