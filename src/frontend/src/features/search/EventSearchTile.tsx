import type { EventSearchResult } from "../../api/search";
import { CalendarIcon } from "../../components/shared/appIcons";
import { DateChip, FullDateLine, TILE_TITLE_CLASS, TileLink, TimePlaceLine } from "./TermSearchTile";

interface EventTileProps {
  href: string;
  title: string;
  /** Who runs it, read out and in the tooltip. */
  subtitle: string | null;
  startsAt: string;
  place: string | null;
  bannerThumbUrl: string | null;
}

/** An event tile, shared by the search grid and the meetings page: its
 * banner (or the brand fill with a calendar) under the date chip, then a
 * white strip with the label, title and time · place. The strip keeps its
 * height and the banner takes the rest, so a two-line title is never cut. The organizer is only
 * read out and in the tooltip. */
export function EventTile({ href, title, subtitle, startsAt, place, bannerThumbUrl }: EventTileProps) {
  return (
    <TileLink href={href} title={title} subtitle={subtitle} className="flex flex-col bg-paper text-ink">
      <span className="relative block min-h-0 w-full flex-1 overflow-hidden">
        {bannerThumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin storage path, not a SafeImage URL
          <img src={bannerThumbUrl} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-primary text-on-primary">
            <CalendarIcon c="currentColor" />
          </span>
        )}
        <DateChip startsAt={startsAt} />
      </span>
      <span className="flex flex-none flex-col gap-0.5 px-3 py-2.5">
        <span className="text-[11px] font-extrabold tracking-[.06em] text-primary-fg uppercase">Wydarzenie</span>{" "}
        <span className={TILE_TITLE_CLASS}>{title}</span>{" "}
        <FullDateLine startsAt={startsAt} subtitle={subtitle} />{" "}
        <TimePlaceLine startsAt={startsAt} place={place} className="text-ink-soft" />
      </span>
    </TileLink>
  );
}

/** An event in the search grid. */
export function EventSearchTile({ result }: { result: EventSearchResult }) {
  const { starts_at, place, banner_thumb_url } = result.meta;
  return (
    <EventTile
      href={result.href}
      title={result.title}
      subtitle={result.subtitle}
      startsAt={starts_at}
      place={place}
      bannerThumbUrl={banner_thumb_url}
    />
  );
}
