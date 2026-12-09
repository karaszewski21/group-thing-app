import { useAppNavigate, useAppSearchParams } from "../../routing/navigation";
import { useAppData } from "../panel/appDataStore";
import { LocationAddForm } from "../../components/shared/LocationAddForm";
import { AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { useMyLocations } from "../../hooks/useMyLocations";
import { type PickedLocationState } from "../../utils/appHelpers";
import { viewPath } from "../../routing/paths";
import { isSafeReturnPath } from "../../utils/url";

const TITLE = "Nowe miejsce";
const INTRO = "Wystarczy miejscowość. Adres dodaj, jeśli robisz tu spotkania albo wydarzenia.";

/** `/places/new[?returnTo=…&picker=…]`: saves one place, then goes back with
 * a toast — to "Moje miejsca", or, when opened from a form's place picker
 * (`placeCreatePath`), to that form. The way back to the form replaces this
 * page in history (as the picker's `+` replaced the form), on save and on
 * cancel alike; the picker gets the new place's id, or `null` on cancel. */
export function PlaceCreateView() {
  const navigate = useAppNavigate();
  const [searchParams] = useAppSearchParams();
  const { showToast } = useAppData();
  const { create } = useMyLocations();
  const requested = searchParams.get("returnTo");
  const returnTo = isSafeReturnPath(requested) ? requested : null;
  const picker = searchParams.get("picker");

  function leave(locationId: string | null) {
    if (!returnTo) {
      navigate(viewPath("places"));
      return;
    }
    const state: PickedLocationState | undefined = picker ? { pickedLocation: { picker, locationId } } : undefined;
    navigate(returnTo, { replace: true, state });
  }

  return (
    <section aria-labelledby="miejsca-tytul">
      <AccountSubPageHeader
        title={TITLE}
        titleId="miejsca-tytul"
        intro={INTRO}
        back={
          returnTo
            ? { label: "‹ Wróć do formularza", onClick: () => leave(null) }
            : { label: "‹ Moje lokalizacje", to: viewPath("places") }
        }
      />
      <LocationAddForm
        idPrefix="miejsca"
        submit={create}
        saveLabel="Zapisz miejsce"
        onSaved={(location) => {
          showToast(`Dodano miejsce „${location.locality.name}”`);
          leave(location.id);
        }}
        onCancel={() => leave(null)}
      />
    </section>
  );
}
