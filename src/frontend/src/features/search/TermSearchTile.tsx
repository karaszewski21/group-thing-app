import type { ReactNode } from "react";
import type { TermSearchResult } from "../../api/search";
import { Link } from "../../routing/navigation";
import dayjs from "../../utils/dayjs";
import { SceneAvatar } from "../scenes/SceneAvatar";

/** A 4:5 search tile: the whole tile is one link, `title` names it on hover. */
export function TileLink({
  href,
  title,
  subtitle = null,
  className,
  children,
}: {
  href: string;
  title: string;
  /** Who runs it, added to the tooltip. */
  subtitle?: string | null;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={href}
      title={joinParts([title, subtitle])}
      className={`relative block aspect-[4/5] overflow-hidden rounded-[18px] border border-line outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${className}`}
    >
      {children}
    </Link>
  );
}

/** The corner badges' shared look: smaller on a phone, where two tiles sit
 * side by side and the date and the points share a narrow row. */
const BADGE_CLASS =
  "absolute top-2 z-3 rounded-lg px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap text-ink md:top-2.5 md:rounded-[10px] md:px-2 md:py-1 md:text-[11px]";

/** The white „SOB 30 LIS” chip; decorative, the tile reads the date out in a hidden line. */
export function DateChip({ startsAt }: { startsAt: string }) {
  return (
    <span
      aria-hidden="true"
      className={`${BADGE_CLASS} left-2 bg-paper tracking-[.02em] uppercase md:left-2.5`}
    >
      {dayjs(startsAt).format("ddd D MMM")}
    </span>
  );
}

/** A full-tile scene avatar under the dark gradient, with the white text
 * block at the bottom. The block has its own scrim, so the text keeps
 * 4.5:1 on any image; under reduced transparency both become a solid band
 * (`globals.css`). */
export function SceneTileBody({
  avatar,
  title,
  children,
}: {
  avatar: TermSearchResult["meta"]["scene_avatar"];
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className="absolute inset-0">
        <SceneAvatar
          avatar={avatar}
          fallbackInitial={title.trim().charAt(0).toUpperCase() || "?"}
          className="h-full w-full"
          initialClassName="pb-[30%] text-[64px]"
        />
      </div>
      <div
        aria-hidden="true"
        className="search-tile-shade absolute inset-0 bg-linear-to-b from-[rgb(10_20_15/0)] from-35% to-[rgb(10_20_15/0.88)]"
      />
      <span className="search-tile-band absolute inset-x-0 bottom-0 z-2 flex flex-col gap-0.5 bg-linear-to-t from-[rgb(10_20_15/0.6)] from-70% to-transparent p-3 pt-8">
        {children}
      </span>
    </>
  );
}

export const OVERLAY_LABEL_CLASS = "text-[11px] font-extrabold tracking-[.06em] uppercase";
export const TILE_TITLE_CLASS = "line-clamp-2 text-[15px] leading-tight font-extrabold";
const TILE_META_CLASS = "truncate text-[12px]";

/** „W Twoich grupach”, when the viewer belongs to the meeting's group. */
export function MinePill() {
  return (
    <span className="mt-1 self-start rounded-full border border-white/40 bg-white/20 px-2 py-0.5 text-[11px] font-bold">
      W Twoich grupach
    </span>
  );
}

function joinParts(parts: (string | null)[]): string {
  return parts.filter((part): part is string => Boolean(part)).join(" · ");
}

/** The hidden line read in place of the chip: the full date and who runs it. */
export function FullDateLine({ startsAt, subtitle }: { startsAt: string; subtitle: string | null }) {
  const date = dayjs(startsAt).format("dddd D MMMM");
  return <span className="sr-only">{subtitle ? `${date}, ${subtitle}` : date}</span>;
}

/** „18:00 · Polana Kabaty” on one line. */
export function TimePlaceLine({ startsAt, place, className = "" }: { startsAt: string; place: string | null; className?: string }) {
  return <span className={`${TILE_META_CLASS} ${className}`}>{joinParts([dayjs(startsAt).format("HH:mm"), place])}</span>;
}

interface TermTileProps {
  href: string;
  title: string;
  /** Who runs it, read out and in the tooltip. */
  subtitle: string | null;
  startsAt: string;
  place: string | null;
  attendancePoints: number;
  sceneAvatar: TermSearchResult["meta"]["scene_avatar"];
  /** A pill under the time · place line, e.g. „W Twoich grupach”. */
  pill?: ReactNode;
}

/** A term tile, shared by the search grid and the meetings page: its scene
 * avatar, the date chip, the attendance points, and the label, title,
 * time · place and an optional pill. */
export function TermTile({ href, title, subtitle, startsAt, place, attendancePoints, sceneAvatar, pill }: TermTileProps) {
  return (
    <TileLink href={href} title={title} subtitle={subtitle} className="text-white">
      <SceneTileBody avatar={sceneAvatar} title={title}>
        <span className={OVERLAY_LABEL_CLASS}>Spotkanie</span>{" "}
        <span className={TILE_TITLE_CLASS}>{title}</span>{" "}
        <FullDateLine startsAt={startsAt} subtitle={subtitle} />{" "}
        <TimePlaceLine startsAt={startsAt} place={place} />
        {pill && " "}
        {pill}
      </SceneTileBody>
      <DateChip startsAt={startsAt} />
      {attendancePoints > 0 && (
        <span className={`${BADGE_CLASS} right-2 bg-orange md:right-2.5`}>
          +{attendancePoints} pkt<span className="sr-only"> za obecność</span>
        </span>
      )}
    </TileLink>
  );
}

/** A term in the search grid, with „W Twoich grupach” for the viewer's groups. */
export function TermSearchTile({ result }: { result: TermSearchResult }) {
  const { starts_at, place, in_my_groups, attendance_points, scene_avatar } = result.meta;
  return (
    <TermTile
      href={result.href}
      title={result.title}
      subtitle={result.subtitle}
      startsAt={starts_at}
      place={place}
      attendancePoints={attendance_points}
      sceneAvatar={scene_avatar}
      pill={in_my_groups ? <MinePill /> : undefined}
    />
  );
}
