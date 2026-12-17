import { api } from "./client";
import type { ProductSearchResult } from "./search";

/** The listed items among `ids` (1–20), in the order asked for; hidden,
 * unlisted or unknown ids are left out. */
export function getItemsByIds(ids: string[]): Promise<ProductSearchResult[]> {
  const params = new URLSearchParams();
  for (const id of ids) params.append("ids", id);
  return api.get<ProductSearchResult[]>(`/public/items?${params}`);
}
