import { Info, MapPin, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "../../routing/navigation";
import type { LocationResponse } from "../../api/locations";
import { LOCATION_ERROR_CLASS } from "../../components/shared/LocationAddForm";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { useMyLocations } from "../../hooks/useMyLocations";
import { placeEditPath, viewPath } from "../../routing/paths";
import { localityDetail } from "../../utils/locationLabel";
import { usePanelReload } from "../panel/appDataStore";
import { AccountAddLink, AccountEmptyState, AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_ICON_BUTTON, ACCOUNT_PRIMARY_BUTTON } from "../account/accountPageStyles";

/* ------------------------------------------------------------------ */
/*  "Moje miejsca" (/places): the caller's saved places, deleted here; */
/*  adding and editing have their own pages (/places/new,              */
/*  /places/:id/edit).                                                 */
/* ------------------------------------------------------------------ */

/** The row's second line: the address with the voivodeship, or the
 * locality's detail line for a place without an address. */
function placeSecondLine({ locality, formatted_address }: LocationResponse): string {
  return formatted_address ? `${formatted_address} · ${locality.voivodeship}` : localityDetail(locality);
}

const PILL = "self-start rounded-full px-2.5 py-0.5 text-xs font-extrabold";

/** `onPlacesChanged` (the panel reload) lets the panel refresh the group tiles and term cards
 * that show a place's locality and address. */
export function PlacesView() {
  const onPlacesChanged = usePanelReload();
  const { data: locations, loading, error, remove } = useMyLocations();
  const [deleting, setDeleting] = useState<LocationResponse | null>(null);
  const focusables = useRef(new Map<string, HTMLElement>());
  const pendingFocus = useRef<string | null>(null);

  // After a confirmed delete, focus waits for the re-render without the row;
  // a cancelled delete is left to `ConfirmDeleteDialog`, which returns focus
  // to its opener.
  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    const target = focusables.current.get(key);
    if (!target) return;
    pendingFocus.current = null;
    target.focus();
  });

  function focusRef(key: string) {
    return (el: HTMLElement | null) => {
      if (el) focusables.current.set(key, el);
      else focusables.current.delete(key);
    };
  }

  async function confirmDelete(location: LocationResponse) {
    await remove(location.id);
    const index = locations.findIndex((l) => l.id === location.id);
    const next = locations[index + 1] ?? locations[index - 1];
    pendingFocus.current = next ? `edit:${next.id}` : "add";
    setDeleting(null);
    onPlacesChanged();
  }

  const hasList = !loading && locations.length > 0;
  return (
    <>
      <AccountSubPageHeader
        title="Moje lokalizacje"
        intro="Miejsca, z których oddajesz rzeczy i w których robisz spotkania."
        action={hasList && <AccountAddLink to={viewPath("places/new")} ref={focusRef("add")} />}
      />
      {error && (
        <p role="alert" className={`${LOCATION_ERROR_CLASS} mb-3`}>
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-[13px] text-ink-soft">Ładowanie miejsc…</p>
      ) : locations.length === 0 ? (
        !error && (
          <AccountEmptyState
            icon={<MapPin className="h-[30px] w-[30px]" strokeWidth={2.2} />}
            tone="primary"
            title="Skąd oddajesz rzeczy?"
            text="Dodaj miejsce — wystarczy miejscowość. Adres przyda się, gdy zrobisz spotkanie albo wydarzenie."
          >
            <Link ref={focusRef("add")} to={viewPath("places/new")} className={ACCOUNT_PRIMARY_BUTTON}>
              + Dodaj miejsce
            </Link>
          </AccountEmptyState>
        )
      ) : (
        <>
          <ul aria-label="Moje miejsca" className="overflow-hidden rounded-[22px] border border-line bg-paper">
            {locations.map((location) => (
              <li key={location.id} className="flex items-center gap-3 border-t border-line py-3 pr-1.5 pl-3.5 first:border-t-0">
                <span
                  aria-hidden="true"
                  className={`flex h-[42px] w-[42px] flex-none items-center justify-center rounded-[13px] text-primary-fg ${location.formatted_address ? "bg-primary-soft" : "bg-cream"}`}
                >
                  <MapPin className="h-5 w-5" strokeWidth={2.2} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-base font-extrabold text-ink">{location.locality.name}</span>{" "}
                  <span className="text-[13.5px] leading-snug text-ink-soft">{placeSecondLine(location)}</span>{" "}
                  {location.formatted_address ? (
                    <span className={`${PILL} mt-1 bg-primary-soft text-primary-fg`}>Z adresem · rzeczy i spotkania</span>
                  ) : (
                    <span className={`${PILL} mt-1 bg-cream text-ink-soft`}>Bez adresu · tylko rzeczy</span>
                  )}
                </span>
                <Link
                  ref={focusRef(`edit:${location.id}`)}
                  to={placeEditPath(location.id)}
                  aria-label={`Edytuj miejsce ${location.label}`}
                  className={ACCOUNT_ICON_BUTTON}
                >
                  <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleting(location)}
                  aria-label={`Usuń miejsce ${location.label}`}
                  className={`${ACCOUNT_ICON_BUTTON} hover:bg-danger-soft hover:text-danger`}
                >
                  <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3.5 flex gap-2 rounded-2xl bg-cream px-3.5 py-3 text-[13.5px] leading-snug text-ink-soft">
            <Info aria-hidden="true" className="mt-px h-[17px] w-[17px] flex-none" strokeWidth={2.2} />
            Do oddawania rzeczy wystarczy sama miejscowość. Na spotkania i wydarzenia potrzebny jest adres.
          </p>
        </>
      )}
      {deleting && (
        <DeleteLocationDialog
          location={deleting}
          onConfirm={() => confirmDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

/* ---------------- delete confirmation ---------------- */

function DeleteLocationDialog({
  location,
  onConfirm,
  onClose,
}: {
  location: LocationResponse;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <ConfirmDeleteDialog
      title={`Usunąć miejsce „${location.label}”?`}
      body="Zniknie z Twojej listy miejsc. Grupy i terminy, które już je mają, nadal je pokażą."
      confirmLabel="Usuń miejsce"
      fallbackError="Nie udało się usunąć miejsca."
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
