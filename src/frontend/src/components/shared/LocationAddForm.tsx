import { Check, Eye, Lock, MapPin } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Locality, LocationRequest, LocationResponse } from "../../api/locations";
import { useCookieConsent } from "../../features/consent/useCookieConsent";
import {
  isGoogleMapsConfigured,
  loadPlaces,
  newSessionToken,
  resolve,
  suggest,
  type LatLng,
  type PlacesApi,
  type ResolvedPlace,
  type SessionToken,
  type Suggestion,
} from "../../lib/googleMaps";
import { INPUT_CLASS } from "./appComponents";
import { LocalityCombobox } from "./LocalityCombobox";
import { PlaceMapPicker } from "./PlaceMapPicker";

/* ------------------------------------------------------------------ */
/*  The place form of /places/new and /places/:id/edit: a required     */
/*  TERYT locality plus an optional address. One address field: typed  */
/*  text is saved as it is; picking a Google suggestion (biased to     */
/*  the locality) or a point on the map adds the exact position.       */
/* ------------------------------------------------------------------ */

export const LOCATION_INPUT_CLASS = `${INPUT_CLASS} w-full`;
export const LOCATION_LABEL_CLASS = "text-[11px] font-extrabold tracking-wide text-ink-soft";
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const SAVE_BTN_CLASS = `min-h-[52px] w-full rounded-full bg-primary text-base font-extrabold text-on-primary hover:brightness-95 disabled:opacity-60 ${FOCUS_RING}`;
const CANCEL_BTN_CLASS = `min-h-12 w-full rounded-full border-[1.5px] border-line bg-paper text-[15px] font-extrabold text-ink hover:bg-cream ${FOCUS_RING}`;
const LOCATION_SECONDARY_BTN_CLASS = `inline-flex min-h-11 items-center gap-1.5 self-start rounded-full border-[1.5px] border-line bg-paper px-4 text-sm font-extrabold text-ink hover:bg-cream ${FOCUS_RING}`;
export const LOCATION_ERROR_CLASS = "text-[12.5px] font-semibold text-danger";
const LOCATION_HINT_CLASS = "text-[13.5px] leading-snug text-ink-soft";
const STEP_CARD_CLASS = "flex flex-col gap-2.5 rounded-[22px] border border-line bg-paper p-3.5";
const STEP_LABEL_CLASS = "flex items-center gap-2 text-base font-extrabold text-ink";

const SEARCH_DEBOUNCE_MS = 300;
const SUGGESTIONS_UNAVAILABLE = "Podpowiedzi adresów są teraz niedostępne. Wpisz adres ręcznie.";
const MAP_UNAVAILABLE = "Mapa jest teraz niedostępna.";
const ADDRESS_HINT = "Potrzebny do spotkań i wydarzeń. Rzeczom wystarczy miejscowość.";
const ADDRESS_BLOCKED_HINT = "Najpierw wybierz miejscowość.";
const EXACT_HINT = "Wybierz adres z podpowiedzi albo wskaż miejsce na mapie, żeby zapisać dokładne położenie.";
const PIN_SET = "Dokładne położenie zaznaczone";
const POINT_NEEDS_ADDRESS = "Wpisz adres wskazanego miejsca albo usuń pinezkę";

/** The number of a form step, a ✓ once the step is done. */
function StepBadge({ step, done, active }: { step: number; done: boolean; active: boolean }) {
  const tone = done ? "bg-primary text-on-primary" : active ? "bg-primary-soft text-primary-fg" : "bg-cream text-ink-soft";
  return (
    <span aria-hidden="true" className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full text-[13px] font-extrabold ${tone}`}>
      {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : step}
    </span>
  );
}

/** What others are shown of the place: the locality next to items (to
 * anyone but the owner), the full label (as the server builds it) on terms
 * and events. */
function VisibilityPreview({ locality, address }: { locality: Locality; address: string }) {
  const trimmed = address.trim();
  const onMeetings = trimmed ? `${locality.name} — ${trimmed}` : `${locality.name}, ${locality.voivodeship}`;
  return (
    <section aria-labelledby="kto-co-zobaczy" className="flex flex-col gap-2 rounded-2xl bg-cream px-3.5 py-3">
      <h2 id="kto-co-zobaczy" className="flex items-center gap-1.5 text-[13px] font-extrabold text-ink-soft">
        <Eye aria-hidden="true" className="h-4 w-4" strokeWidth={2.2} />
        Kto co zobaczy
      </h2>
      <dl className="flex flex-col gap-1.5 text-[13.5px]">
        <div className="flex justify-between gap-2.5">
          <dt className="text-ink-soft">Przy Twoich rzeczach</dt>
          <dd className="text-right font-extrabold text-ink">{locality.name}</dd>
        </div>
        <div className="flex justify-between gap-2.5">
          <dt className="text-ink-soft">Na spotkaniach i wydarzeniach</dt>
          <dd className="text-right font-extrabold break-words text-ink">{onMeetings}</dd>
        </div>
      </dl>
      <p className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
        <Lock aria-hidden="true" className="h-[13px] w-[13px] flex-none" strokeWidth={2.4} />
        Dokładny adres przy rzeczach widzisz tylko Ty.
      </p>
    </section>
  );
}

/** The exact position of the address. `placeId` is set while the address
 * text is Google's own (saved as GOOGLE); `byHand` marks a point set on the
 * map, which stays when the text is edited. */
interface Pin extends LatLng {
  placeId: string | null;
  byHand: boolean;
}

function initialPin(initial: LocationResponse | undefined): Pin | null {
  if (!initial || !initial.formatted_address || initial.lat === null || initial.lng === null) return null;
  const google = initial.source === "GOOGLE";
  return { lat: initial.lat, lng: initial.lng, placeId: google ? initial.google_place_id : null, byHand: !google };
}

/** `submit` is the host's `useMyLocations().create`, or its `update` bound to
 * the edited id (a second subscription here would refetch the list on every
 * open); `initial` prefills the edited place. `onSaved` receives the saved place.
 * Two step cards (locality, then the optional address), what others will see,
 * then `saveLabel` and „Anuluj”, with `footer` (the edit page's delete) below. */
export function LocationAddForm({
  idPrefix,
  initial,
  submit,
  onSaved,
  onCancel,
  saveLabel = "Zapisz",
  footer,
}: {
  idPrefix: string;
  initial?: LocationResponse;
  submit: (request: LocationRequest) => Promise<LocationResponse>;
  onSaved: (location: LocationResponse) => void;
  onCancel: () => void;
  saveLabel?: string;
  footer?: ReactNode;
}) {
  const googleConfigured = isGoogleMapsConfigured();
  const { maps } = useCookieConsent();
  const [locality, setLocality] = useState<Locality | null>(initial?.locality ?? null);
  const [localityInvalid, setLocalityInvalid] = useState(false);
  const [address, setAddress] = useState(initial?.formatted_address ?? "");
  const [pin, setPin] = useState<Pin | null>(() => initialPin(initial));
  const [suggestionsUnavailable, setSuggestionsUnavailable] = useState(false);
  const [mapRequested, setMapRequested] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [api, setApi] = useState<PlacesApi | null>(null);
  const [loadingApi, setLoadingApi] = useState(false);
  const loadStarted = useRef(false);
  const tokenRef = useRef<SessionToken | null>(null);
  // True from a keystroke until a suggestion or a map point is picked.
  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const mounted = useRef(true);
  const listboxId = `${idPrefix}-place-listbox`;
  const optionId = (index: number) => `${idPrefix}-place-opt-${index}`;
  const addressId = `${idPrefix}-address`;
  const addressHintId = `${idPrefix}-address-hint`;
  const addressBlocked = locality === null;
  const canSuggest = googleConfigured && !suggestionsUnavailable;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Debounced autocomplete biased to the chosen locality; no request before
  // the first keystroke.
  useEffect(() => {
    const token = tokenRef.current;
    if (!api || !token || !locality || !suggesting || !address.trim()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      suggest(api, `${address}, ${locality.name}, ${locality.voivodeship}`, token)
        .then((result) => {
          if (cancelled) return;
          setSuggestions(result);
          setOpen(result.length > 0);
          setActive(-1);
        })
        .catch((err: unknown) => {
          // A rejected key, a disabled Places API or billing: suggesting cannot work.
          console.warn("Google Places unavailable", err);
          if (cancelled) return;
          setSuggestions([]);
          setOpen(false);
          setSuggestionsUnavailable(true);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, address, suggesting, locality]);

  async function ensurePlaces() {
    if (!canSuggest || loadStarted.current) return;
    loadStarted.current = true;
    setLoadingApi(true);
    const loaded = await loadPlaces();
    if (!mounted.current) return;
    setLoadingApi(false);
    if (!loaded) {
      setSuggestionsUnavailable(true);
      return;
    }
    tokenRef.current = newSessionToken(loaded);
    setApi(loaded);
  }

  function closeSuggestions() {
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
  }

  function changeLocality(next: Locality | null) {
    if (next?.id !== locality?.id) {
      setAddress("");
      setPin(null);
      setSuggesting(false);
      closeSuggestions();
    }
    setLocality(next);
    setLocalityInvalid(false);
    setError(null);
  }

  function changeAddress(next: string) {
    setAddress(next);
    setError(null);
    // A point set on the map stays; one that came with a picked address goes
    // with that address.
    setPin((current) => (current?.byHand ? { ...current, placeId: null } : null));
    setSuggesting(true);
    if (!next.trim()) closeSuggestions();
  }

  function takePlace(place: ResolvedPlace, byHand: boolean) {
    setAddress(place.formattedAddress);
    setPin({ lat: place.lat, lng: place.lng, placeId: place.placeId, byHand });
    setSuggesting(false);
    closeSuggestions();
    setError(null);
  }

  async function pick(suggestion: Suggestion) {
    setSuggesting(false);
    closeSuggestions();
    try {
      const place = await resolve(suggestion);
      if (mounted.current) takePlace(place, false);
    } catch (err) {
      console.warn("Google Places details unavailable", err);
      if (mounted.current) setError("Nie udało się pobrać adresu. Spróbuj ponownie.");
    } finally {
      // The resolved selection closes the billing session; start a new one.
      if (api) tokenRef.current = newSessionToken(api);
    }
  }

  function handleAddressKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (!open) return;
      // Close only the listbox; a host dialog must not see this Esc.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const count = suggestions.length;
      if (count === 0) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActive((index) => (index < 0 ? (step > 0 ? 0 : count - 1) : (index + step + count) % count));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (open && active >= 0) void pick(suggestions[active]);
    }
  }

  function addressRequest(): Omit<LocationRequest, "locality_id"> | null {
    const typed = address.trim();
    if (!typed) return null;
    if (pin?.placeId) {
      return {
        formatted_address: typed,
        source: "GOOGLE",
        google_place_id: pin.placeId,
        lat: pin.lat,
        lng: pin.lng,
      };
    }
    return { formatted_address: typed, source: "MANUAL", ...(pin && { lat: pin.lat, lng: pin.lng }) };
  }

  async function save() {
    if (!locality) {
      setLocalityInvalid(true);
      return;
    }
    if (pin && !address.trim()) {
      setError(POINT_NEEDS_ADDRESS);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      onSaved(await submit({ locality_id: locality.id, ...addressRequest() }));
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error && err.message ? err.message : "Nie udało się zapisać miejsca.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  // The map opens on request, or by itself for a pin only with maps consent,
  // so a form left unused costs no map load.
  const mapAllowed = googleConfigured && !mapUnavailable && locality !== null;
  const showMap = mapAllowed && (mapRequested || (pin !== null && maps));
  // On an empty field a map point also fills in its address; typed text is
  // never replaced.
  const mapPick = address.trim()
    ? {
        onPoint: (point: LatLng) => {
          setPin({ ...point, placeId: null, byHand: true });
          setError(null);
        },
      }
    : { onPick: (place: ResolvedPlace) => takePlace(place, true) };

  return (
    <div className="flex flex-col gap-3.5">
      <div className={STEP_CARD_CLASS}>
        <LocalityCombobox
          idPrefix={idPrefix}
          value={locality}
          onChange={changeLocality}
          invalid={localityInvalid}
          variant="card"
          labelClassName={STEP_LABEL_CLASS}
          labelPrefix={<StepBadge step={1} done={locality !== null} active />}
        />
      </div>

      <div className={`${STEP_CARD_CLASS} ${addressBlocked ? "opacity-60" : ""}`}>
        <div className={STEP_LABEL_CLASS}>
          <StepBadge step={2} done={false} active={!addressBlocked} />
          <label htmlFor={addressId}>
            Adres <span className="text-[13px] font-semibold text-ink-soft">(opcjonalnie)</span>
          </label>
        </div>
        <p id={addressHintId} className={LOCATION_HINT_CLASS}>
          {addressBlocked ? ADDRESS_BLOCKED_HINT : ADDRESS_HINT}
          {mapAllowed && !pin && <> {EXACT_HINT}</>}
        </p>
        {addressBlocked ? (
          <input
            id={addressId}
            aria-disabled="true"
            aria-describedby={addressHintId}
            readOnly
            value=""
            placeholder="Najpierw wybierz miejscowość"
            className={`${LOCATION_INPUT_CLASS} cursor-not-allowed`}
          />
        ) : canSuggest ? (
          <>
            <input
              id={addressId}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={open ? listboxId : undefined}
              aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
              aria-describedby={addressHintId}
              aria-busy={loadingApi || undefined}
              autoComplete="off"
              placeholder="Ulica i numer, np. Szkolna 5"
              value={address}
              onFocus={() => void ensurePlaces()}
              onChange={(e) => {
                void ensurePlaces();
                changeAddress(e.target.value);
              }}
              onBlur={() => {
                setOpen(false);
                setActive(-1);
              }}
              onKeyDown={handleAddressKeyDown}
              className={LOCATION_INPUT_CLASS}
            />
            {open && (
              <ul
                id={listboxId}
                role="listbox"
                aria-label="Podpowiedzi adresów"
                className="flex flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_10px_24px_-14px_rgba(30,46,39,.4)]"
              >
                {suggestions.map((s, index) => (
                  <li
                    key={`${s.placeId}-${index}`}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void pick(s)}
                    className={`cursor-pointer border-b border-line px-3 py-2.5 last:border-b-0 ${
                      index === active ? "bg-primary-soft" : ""
                    }`}
                  >
                    <span className="block text-[15px] font-extrabold text-ink">{s.mainText}</span>
                    {s.secondaryText && <span className="block text-[12.5px] text-ink-soft">{s.secondaryText}</span>}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <input
            id={addressId}
            aria-describedby={addressHintId}
            value={address}
            onChange={(e) => changeAddress(e.target.value)}
            placeholder="Ulica i numer, np. Szkolna 5"
            className={LOCATION_INPUT_CLASS}
          />
        )}
        {suggestionsUnavailable && (
          <p role="status" className={LOCATION_HINT_CLASS}>
            {SUGGESTIONS_UNAVAILABLE}
          </p>
        )}
        {mapAllowed && !showMap && (
          <button type="button" onClick={() => setMapRequested(true)} className={LOCATION_SECONDARY_BTN_CLASS}>
            <MapPin aria-hidden="true" className="h-4 w-4 text-primary-fg" strokeWidth={2.2} />
            Wskaż na mapie
          </button>
        )}
        {mapUnavailable && mapRequested && (
          <p role="status" className={LOCATION_HINT_CLASS}>
            {MAP_UNAVAILABLE}
          </p>
        )}
        {showMap && locality && (
          <PlaceMapPicker
            idPrefix={idPrefix}
            locality={locality}
            pin={pin}
            onUnavailable={() => setMapUnavailable(true)}
            {...mapPick}
          />
        )}
        {pin && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="flex items-center gap-1.5 text-[13.5px] font-extrabold text-primary-fg">
              <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
              {PIN_SET}
            </p>
            <button
              type="button"
              onClick={() => {
                setPin(null);
                setError(null);
              }}
              className={`min-h-10 rounded-md px-1 text-[13.5px] font-extrabold text-ink-soft hover:text-ink ${FOCUS_RING}`}
            >
              Usuń pinezkę
            </button>
          </div>
        )}
      </div>

      {locality && <VisibilityPreview locality={locality} address={address} />}

      {error && (
        <p role="alert" className={LOCATION_ERROR_CLASS}>
          {error}
        </p>
      )}
      <div className="mt-1 flex flex-col gap-2">
        <button type="button" onClick={() => void save()} disabled={busy} className={SAVE_BTN_CLASS}>
          {saveLabel}
        </button>
        <button type="button" onClick={onCancel} className={CANCEL_BTN_CLASS}>
          Anuluj
        </button>
        {footer}
      </div>
    </div>
  );
}
