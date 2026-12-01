import type { OrganizationSearchResult } from "../../api/search";
import { initials } from "../../utils/appHelpers";
import { TileLink } from "./TermSearchTile";

/** An organization in the search grid: a white tile whose top 42 % is the
 * cover (or the brand gradient), a 60 px logo (or initials) over its lower
 * edge, then the label and the name. No locality or counts: search has no
 * such data. */
export function OrganizationSearchTile({ result }: { result: OrganizationSearchResult }) {
  const { logo_thumb_url, cover_thumb_url } = result.meta;
  return (
    <TileLink href={result.href} title={result.title} className="bg-paper text-ink">
      <span className="relative block h-[42%] overflow-hidden bg-linear-135 from-primary-soft to-accent">
        {cover_thumb_url && (
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin storage path, not a SafeImage URL
          <img src={cover_thumb_url} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
        )}
      </span>
      <span
        aria-hidden="true"
        className="absolute top-[calc(42%-30px)] left-3 flex size-15 items-center justify-center overflow-hidden rounded-2xl border-3 border-paper bg-paper font-serif text-2xl font-extrabold text-primary-fg shadow-[0_2px_8px_rgba(0,0,0,.12)]"
      >
        {logo_thumb_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin storage path, not a SafeImage URL
          <img src={logo_thumb_url} alt="" className="h-full w-full object-cover" />
        ) : (
          initials(result.title)
        )}
      </span>
      <span className="flex flex-col gap-0.5 px-3 pt-9.5 pb-3">
        <span className="text-[11px] font-extrabold tracking-[.06em] text-primary-fg uppercase">Organizacja</span>{" "}
        <span className="line-clamp-2 text-[15px] leading-tight font-extrabold">{result.title}</span>
      </span>
    </TileLink>
  );
}
