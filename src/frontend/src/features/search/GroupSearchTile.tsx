import type { GroupSearchResult } from "../../api/search";
import dayjs from "../../utils/dayjs";
import { MinePill, OVERLAY_LABEL_CLASS, SceneTileBody, TILE_TITLE_CLASS, TileLink } from "./TermSearchTile";

/** A group in the search grid: its scene avatar under the gradient, the
 * label, title, organizer, the nearest meeting and the group pill. */
export function GroupSearchTile({ result }: { result: GroupSearchResult }) {
  const { next_starts_at, in_my_groups, scene_avatar } = result.meta;
  const next = next_starts_at ? dayjs(next_starts_at) : null;
  return (
    <TileLink href={result.href} title={result.title} subtitle={result.subtitle} className="text-white">
      <SceneTileBody avatar={scene_avatar} title={result.title}>
        <span className={OVERLAY_LABEL_CLASS}>Grupa</span>{" "}
        <span className={TILE_TITLE_CLASS}>{result.title}</span>{" "}
        {result.subtitle && <span className="truncate text-[12px]">{result.subtitle}</span>}
        {next && " "}
        {next && (
          <span aria-hidden="true" className="truncate text-[12px] font-bold text-primary-soft">
            Najbliżej: {next.format("ddd D MMM, HH:mm")}
          </span>
        )}
        {next && " "}
        {next && <span className="sr-only">{`Najbliższe spotkanie: ${next.format("dddd D MMMM, HH:mm")}`}</span>}
        {in_my_groups && " "}
        {in_my_groups && <MinePill />}
      </SceneTileBody>
    </TileLink>
  );
}
