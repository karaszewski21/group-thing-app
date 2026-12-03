"use client";

import { PickupPlacesBox } from "../../../components/shared/PickupPlacesBox";
import { useItemPage } from "../ItemPageContext";

/** "Gdzie jeszcze można odebrać": the owner's upcoming terms and events (the
 * server sends them soonest first). Shown to the owner and on POINTS
 * listings; anyone else picks from the same list in "Jak chcesz odebrać?".
 * Nothing when there are none. */
export function ItemPickupPlaces() {
  const { view } = useItemPage();
  const listedInActions = (view.kind === "anonymous" || view.kind === "choose") && view.mode !== "POINTS";
  if (listedInActions || (view.kind !== "own" && view.kind !== "anonymous" && view.kind !== "choose")) return null;
  return <PickupPlacesBox heading="Gdzie jeszcze można odebrać" options={view.contexts} className="mt-4" />;
}
