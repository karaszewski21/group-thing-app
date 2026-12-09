import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useAppNavigate, useAppParams } from "../../routing/navigation";
import { useAppData, usePanelReload } from "../panel/appDataStore";
import { LOCATION_ERROR_CLASS, LocationAddForm } from "../../components/shared/LocationAddForm";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { useMyLocations } from "../../hooks/useMyLocations";
import { viewPath } from "../../routing/paths";
import { AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { FOCUS_RING } from "../account/accountPageStyles";

const TITLE = "Edytuj miejsce";
const INTRO = "Wystarczy miejscowość. Adres dodaj, jeśli robisz tu spotkania albo wydarzenia.";

/** `/places/:locationId/edit`: the place form prefilled with the saved
 * locality and address; saving replaces both (PUT), „Usuń to miejsce”
 * deletes it after a confirmation, and both go back to "Moje miejsca".
 * `onPlacesChanged` (the panel reload) refreshes the group tiles and term
 * cards that show the place. */
export function PlaceEditView() {
  const onPlacesChanged = usePanelReload();
  const { locationId = "" } = useAppParams();
  const navigate = useAppNavigate();
  const { showToast } = useAppData();
  const { data: locations, loading, error, update, remove } = useMyLocations();
  const [deleting, setDeleting] = useState(false);
  // Set once a delete is confirmed: the refetched list drops the place
  // before the navigation away, which must not flash the not-found note.
  const [removed, setRemoved] = useState(false);
  const location = locations.find((l) => l.id === locationId) ?? null;

  return (
    <section aria-labelledby="miejsce-edycja-tytul">
      <AccountSubPageHeader
        title={TITLE}
        titleId="miejsce-edycja-tytul"
        intro={INTRO}
        back={{ label: "‹ Moje lokalizacje", to: viewPath("places") }}
      />
      {loading ? (
        <p className="text-[13px] text-ink-soft">Ładowanie miejsc…</p>
      ) : error ? (
        <p role="alert" className={LOCATION_ERROR_CLASS}>
          {error}
        </p>
      ) : location ? (
        <>
          <LocationAddForm
            key={location.id}
            idPrefix="miejsce-edycja"
            initial={location}
            saveLabel="Zapisz zmiany"
            submit={(request) => update(location.id, request)}
            onSaved={() => {
              onPlacesChanged();
              showToast("Zapisano miejsce");
              navigate(viewPath("places"));
            }}
            onCancel={() => navigate(viewPath("places"))}
            footer={
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setDeleting(true)}
                className={`mt-1 flex min-h-11 items-center justify-center gap-1.5 self-center rounded-full px-3 text-sm font-extrabold text-danger hover:bg-danger-soft ${FOCUS_RING}`}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={2.2} />
                Usuń to miejsce
              </button>
            }
          />
          {deleting && (
            <ConfirmDeleteDialog
              title={`Usunąć miejsce „${location.label}”?`}
              body="Zniknie z Twojej listy miejsc. Grupy i terminy, które już je mają, nadal je pokażą."
              confirmLabel="Usuń miejsce"
              fallbackError="Nie udało się usunąć miejsca."
              onConfirm={async () => {
                setRemoved(true);
                try {
                  await remove(location.id);
                } catch (err) {
                  setRemoved(false);
                  throw err;
                }
                onPlacesChanged();
                showToast("Usunięto miejsce");
                navigate(viewPath("places"));
              }}
              onClose={() => setDeleting(false)}
            />
          )}
        </>
      ) : removed ? null : (
        <p className="rounded-[22px] border border-line bg-paper p-5 text-sm text-ink-soft">
          Nie znaleziono tego miejsca wśród Twoich miejsc.
        </p>
      )}
    </section>
  );
}
