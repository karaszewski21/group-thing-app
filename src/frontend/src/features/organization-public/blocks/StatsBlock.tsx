import type { LucideIcon } from "lucide-react";
import type { OrganizationStats } from "../../../api/organizations";
import { GroupsIcon, ProductsIcon, TermsIcon } from "../../../components/shared/Icons";
import { Link } from "../../../routing/navigation";
import { organizationGroupsPath } from "../../../routing/paths";
import { pluralPl } from "../../../utils/plural";
import type { BlockProps, OrganizerPageData } from "../layouts/types";

interface StatTile {
  key: string;
  Icon: LucideIcon;
  value: number;
  label: string;
  to: string;
}

/** The non-zero counts, each leading to the page that lists them. */
function statTiles(stats: OrganizationStats, slug: string): StatTile[] {
  const tiles: StatTile[] = [
    {
      key: "groups",
      Icon: GroupsIcon,
      value: stats.group_count,
      label: pluralPl(stats.group_count, "grupa", "grupy", "grup"),
      to: organizationGroupsPath(slug),
    },
    {
      key: "meetings",
      Icon: TermsIcon,
      value: stats.meeting_count,
      label: pluralPl(stats.meeting_count, "spotkanie", "spotkania", "spotkań"),
      to: `/${slug}/meetings`,
    },
    {
      key: "items",
      Icon: ProductsIcon,
      value: stats.item_count,
      label: pluralPl(stats.item_count, "rzecz", "rzeczy", "rzeczy"),
      to: `/${slug}/items`,
    },
  ];
  return tiles.filter((tile) => tile.value > 0);
}

// eslint-disable-next-line react-refresh/only-export-components -- the renderer reads each block's isEmpty next to it
export function isStatsEmpty(data: OrganizerPageData): boolean {
  return !data.directory || statTiles(data.directory.stats, data.organization.slug).length === 0;
}

/** Up to three count tiles (groups, upcoming meetings, available items):
 * a big number in the page's color on its soft tone, each a link to the
 * full list (the arrow says so). */
export function StatsBlock({ data }: BlockProps) {
  if (!data.directory) return null;
  const tiles = statTiles(data.directory.stats, data.organization.slug);
  const columns = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3"][tiles.length];

  return (
    <section aria-label="Statystyki" className="px-6 pt-6">
      <ul className={`grid gap-2 ${columns}`}>
        {tiles.map(({ key, Icon, value, label, to }) => (
          <li key={key}>
            <Link
              to={to}
              className="flex min-h-[100px] flex-col gap-0.5 rounded-[20px] bg-primary-soft px-2.5 pt-2.5 pb-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <span aria-hidden="true" className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-paper text-primary-fg">
                <Icon className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="mt-1.5 font-serif text-[28px] leading-none font-extrabold text-primary-fg">{value}</span>{" "}
              <span className="flex items-center justify-between gap-1 text-[13px] leading-tight font-extrabold">
                {label}
                <span aria-hidden="true" className="text-primary-fg">
                  →
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
