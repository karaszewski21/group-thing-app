import type { EventSearchResult } from "../../api/search";
import { CalendarIcon } from "../../components/shared/appIcons";
import { DateChip, FullDateLine, TILE_TITLE_CLASS, TileLink, TimePlaceLine } from "./TermSearchTile";

/** An event in the search grid: its 4:3 banner (or the brand fill with a
 * calendar) under the date chip, then a white strip with the label, title
 * and time · place. The organizer is only read out and in the tooltip. */
export function EventSearchTile({ result }: { result: EventSearchResult }) {
  const { starts_at, place, banner_thumb_url } = result.meta;
  return (
    <TileLink href={result.href} title={result.title} subtitle={result.subtitle} className="flex flex-col bg-paper text-ink">
      <span className="relative block aspect-[4/3] w-full flex-none overflow-hidden">
        {banner_thumb_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin storage path, not a SafeImage URL
          <img src={banner_thumb_url} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-primary text-on-primary">
            <CalendarIcon c="currentColor" />
          </span>
        )}
        <DateChip startsAt={starts_at} />
      </span>
      <span className="flex min-h-0 flex-col gap-0.5 px-3 py-2.5">
        <span className="text-[11px] font-extrabold tracking-[.06em] text-primary-fg uppercase">Wydarzenie</span>{" "}
        <span className={TILE_TITLE_CLASS}>{result.title}</span>{" "}
        <FullDateLine startsAt={starts_at} subtitle={result.subtitle} />{" "}
        <TimePlaceLine startsAt={starts_at} place={place} className="text-ink-soft" />
      </span>
    </TileLink>
  );
}
