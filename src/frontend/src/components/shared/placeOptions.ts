import type { LocationResponse } from "../../api/locations";
import { localityDetail } from "../../utils/locationLabel";
import type { FallbackLocation } from "./LocationPicker";

export interface PlaceOption {
  id: string;
  title: string;
  detail: string | null;
}

/** The caller's places to choose from, plus the saved one when it is not among them. */
export function placeOptions(locations: LocationResponse[], fallback?: FallbackLocation | null): PlaceOption[] {
  const options: PlaceOption[] = locations.map((l) => ({
    id: l.id,
    title: l.label,
    // The label already holds the address in most places; repeat only what it lacks.
    detail: [l.formatted_address, localityDetail(l.locality)].find((d) => d && !l.label.includes(d)) ?? null,
  }));
  if (fallback && !options.some((o) => o.id === fallback.id)) {
    options.push({
      id: fallback.id,
      title: fallback.deleted_at === null ? fallback.label : `${fallback.label} (usunięte)`,
      detail: null,
    });
  }
  return options;
}
