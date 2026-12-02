import type { ProductSearchResult, SearchResult } from "../../api/search";
import { ItemCard } from "../../components/shared/ItemCard";
import dayjs from "../../utils/dayjs";
import { EventSearchTile } from "./EventSearchTile";
import { GroupSearchTile } from "./GroupSearchTile";
import { OrganizationSearchTile } from "./OrganizationSearchTile";
import { TermSearchTile } from "./TermSearchTile";

/** „Zarezerwowana do pt 21 lis” for a term's or event's reservation,
 * „Zarezerwowana” for a personal pickup. */
function reservedCaption({ reserved, reserved_until }: ProductSearchResult["meta"]): string | undefined {
  if (!reserved) return undefined;
  return reserved_until ? `Zarezerwowana do ${dayjs(reserved_until).format("ddd D MMM")}` : "Zarezerwowana";
}

/** One search result: the app's item tile for a product, a 4:5 tile for a
 * term, an event, a group or an organization. */
export function SearchResultCard({ result }: { result: SearchResult }) {
  switch (result.kind) {
    case "product":
      return (
        <ItemCard
          href={result.href}
          name={result.title}
          condition={result.meta.condition}
          thumbUrl={result.meta.thumb_url}
          mode={result.meta.mode}
          pointsPrice={result.meta.points_price}
          reservation={null}
          reservedCaption={reservedCaption(result.meta)}
          pendingProposals={result.meta.pending_proposals}
          proposedByMe={result.meta.proposed_by_me}
        />
      );
    case "term":
      return <TermSearchTile result={result} />;
    case "event":
      return <EventSearchTile result={result} />;
    case "group":
      return <GroupSearchTile result={result} />;
    case "organization":
      return <OrganizationSearchTile result={result} />;
  }
}
