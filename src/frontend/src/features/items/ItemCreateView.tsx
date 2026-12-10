import { useEffect, useState } from "react";
import { useAppNavigate } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import type { ItemCondition } from "../../api/inventories";
import type { ListingMode } from "../../api/itemListingPreferences";
import { CategoryTreePicker } from "../../components/shared/CategoryTreePicker";
import { FormCard, FormScreen, FormSubmitBar } from "../../components/shared/FormScreen";
import { ItemPointsPreview } from "../../components/shared/ItemPointsPreview";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { PlaceField } from "../../components/shared/PlaceField";
import { PointsPriceStepper } from "../../components/shared/PointsPriceStepper";
import { SheetRow, SheetRowsCard } from "../../components/shared/SheetRows";
import { useCreateItem, type CreateItemOffer } from "../../hooks/useCreateItem";
import { useItemPointsPreview } from "../../hooks/useItemPointsPreview";
import { useMyLocations } from "../../hooks/useMyLocations";
import { clampPointsPrice, parsePointsPrice } from "../../utils/appHelpers";
import {
  createEmptyItemQuickAddValue,
  isUntouchedItemQuickAddValue,
  liveLocationId,
  prefillLocationId,
} from "../../utils/itemQuickAdd";
import { CONDITION_LABELS } from "../../utils/productCategory";
import { EXCHANGE_MODE_LABELS } from "../terms/components/termLabels";
import { PhotoGalleryField } from "../../components/shared/PhotoGalleryField";
import {
  DESCRIPTION_FAILED_PARAM,
  MAX_PRODUCT_PHOTOS,
  PHOTOS_FAILED_PARAM,
  PRODUCT_DESCRIPTION_MAX,
  photoFileError,
} from "../product/itemPageShared";
import { itemPagePath } from "../product/useItemRoutes";
import { useAppData } from "../panel/appDataStore";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const INPUT_CLASS = `w-full rounded-2xl border-[1.5px] border-line bg-cream px-3.5 text-ink placeholder:text-ink-soft disabled:opacity-60 ${FOCUS_RING}`;
const SUMMARY_ID = "item-create-summary";
const PHOTO_HINT_ID = "item-create-photo-hint";
const PRICE_ID = "item-create-price";
const PLACE_ID = "item-create-place";
const CATEGORY_LABEL_ID = "item-create-category-label";
const NAME_ID = "item-create-name";
const DESCRIPTION_ID = "item-create-description";
const TITLE = "Dodaj rzecz";
const MODES: { mode: ListingMode; icon: string; hint: string }[] = [
  { mode: "GIFT", icon: "🎁", hint: "Za darmo" },
  { mode: "SWAP", icon: "🔁", hint: "Na inną rzecz" },
  { mode: "POINTS", icon: "⭐", hint: "Kupujący płaci punktami" },
];
const CONDITION_HINTS: Record<ItemCondition, string> = {
  NEW: "Nieużywany, często z metką",
  LIKE_NEW: "Używany chwilę, bez śladów",
  GOOD: "Widać, że używany, wszystko działa",
  FAIR: "Wyraźne ślady, drobne braki",
  POOR: "Do naprawy lub na części",
};

/** The typed POINTS price, tied to the category and condition it was typed
 * for: a change of either drops it, so the stepper restarts at the new
 * suggestion. */
interface PriceText {
  key: string;
  text: string;
}

/** The bottom bar's one line: what is missing, else what „Wystaw” does. */
function summaryOf({
  missing,
  photoMissing,
  priceInvalid,
  mode,
  name,
  price,
}: {
  missing: string[];
  photoMissing: boolean;
  priceInvalid: boolean;
  mode: ListingMode;
  name: string;
  price: number | null | undefined;
}): string {
  if (missing.length > 0) {
    const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} i ${missing.at(-1)}` : missing[0];
    return `Uzupełnij ${list}`;
  }
  if (photoMissing) return "Dodaj zdjęcie, aby wystawić za punkty";
  if (priceInvalid) return "Popraw cenę w punktach";
  if (mode === "GIFT") return `Oddasz za darmo: ${name}`;
  if (mode === "SWAP") return `Wymienisz na inną rzecz: ${name}`;
  return `Za ${price} pkt: ${name}`;
}

/** `/add/product`: adds an item to the caller's own inventory on a
 * `FormScreen` — photos, „Co dodajesz?” (name, optional description),
 * „Szczegóły” (category and condition rows opening sheets), the required
 * pickup place and „Jak chcesz ją przekazać?” (Oddam / Zamienię / Za punkty
 * with the price) — offered at once by the bottom bar's „Wystaw” or saved
 * with „Zapisz jako wersję roboczą”, then replaced by the new item's page
 * (handed what could not be saved). On a wide screen the photos sit in a
 * column of their own. The typed values and photos live in AppDataContext
 * (`itemDraft`, `itemPhotos`), so the place sheet's trip to /places/new keeps
 * them; they are cleared only after a successful create, together with
 * `itemCreated`, the item a failed POINTS offer left behind (the fields stay
 * locked on it and a retry only repeats the offer). */
export function ItemCreateView() {
  const navigate = useAppNavigate();
  const {
    ownSlug,
    items,
    refreshItems,
    itemDraft: value,
    setItemDraft: setValue,
    itemPhotos: photos,
    setItemPhotos: setPhotos,
    itemCreated,
    setItemCreated,
  } = useAppData();
  const { createItem } = useCreateItem(itemCreated, setItemCreated);
  const places = useMyLocations();
  const { data: locations, loading: locationsLoading } = places;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [mode, setMode] = useState<ListingMode>("GIFT");
  const [priceText, setPriceText] = useState<PriceText | null>(null);
  const [conditionOpen, setConditionOpen] = useState(false);
  const points = useItemPointsPreview(value.category_id || null, value.condition);

  // Suggest a place only on an untouched draft: never over the user's choice.
  const suggestion = locationsLoading ? null : prefillLocationId(items, locations.map((l) => l.id));
  const untouched = value.location_id === null && isUntouchedItemQuickAddValue(value, photos);
  useEffect(() => {
    if (!untouched || suggestion === null) return;
    setValue((prev) => (prev.location_id === null ? { ...prev, location_id: suggestion } : prev));
  }, [untouched, suggestion, setValue]);

  const locationId = liveLocationId(value.location_id, places);
  const missing = [
    value.name.trim() === "" && "nazwę",
    value.category_id === "" && "kategorię",
    locationId === null && "miejsce odbioru",
  ].filter((part): part is string => part !== false);
  const fieldsMissing = missing.length > 0;
  const canSubmit = !busy && !fieldsMissing;

  // After a failed POINTS PUT the item exists: its fields stay fixed, only the offer is retried.
  const locked = itemCreated !== null;
  const fieldsDisabled = busy || locked;
  const isPoints = mode === "POINTS";
  const priceKey = `${value.category_id}|${value.condition}`;
  const suggestedPrice = points.data;
  // The untyped default is the suggestion fitted into the bounds as the server
  // fits it, so it is valid under any config.
  const defaultPrice =
    suggestedPrice === null ? "" : String(points.bounds ? clampPointsPrice(suggestedPrice, points.bounds) : suggestedPrice);
  const priceRaw = priceText !== null && priceText.key === priceKey ? priceText.text : defaultPrice;
  const price = points.bounds ? parsePointsPrice(priceRaw, points.bounds) : undefined;
  const priceInvalid = isPoints && typeof price !== "number";
  const photoMissing = isPoints && photos.length === 0;
  const primaryBlocked = fieldsMissing || photoMissing || priceInvalid;
  let primaryLabel = "Wystaw";
  if (isPoints) primaryLabel = typeof price === "number" ? `Wystaw za ${price} pkt` : "Wystaw za punkty";
  const summary = summaryOf({ missing, photoMissing, priceInvalid, mode, name: value.name.trim(), price });

  function offerFor(listing: boolean): CreateItemOffer | null {
    if (!listing) return { mode: null };
    if (mode !== "POINTS") return { mode };
    return typeof price === "number" && !photoMissing ? { mode, pointsPrice: price } : null;
  }

  async function submit(listing: boolean) {
    const offer = offerFor(listing);
    if (!canSubmit || locationId === null || offer === null) {
      setAttempted(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { item, failedPhotos, failedDescription } = await createItem(
        { ...value, location_id: locationId },
        photos,
        offer,
      );
      const notice = new URLSearchParams();
      if (failedPhotos > 0) notice.set(PHOTOS_FAILED_PARAM, String(failedPhotos));
      if (failedDescription) notice.set(DESCRIPTION_FAILED_PARAM, "1");
      const query = notice.toString();
      setValue(createEmptyItemQuickAddValue());
      setPhotos([]);
      setItemCreated(null);
      // The next create's place suggestion reads the newest item.
      void refreshItems();
      navigate(itemPagePath(ownSlug, item.id) + (query ? `?${query}` : ""), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się dodać rzeczy.");
      setBusy(false);
    }
  }

  return (
    <FormScreen title={TITLE} backTo={viewPath("add")} backLabel="Wróć do Dodaj" wide>
      {/* No submit button: implicit Enter submission from the name input must do nothing. */}
      <form
        onSubmit={(e) => e.preventDefault()}
        className="flex flex-1 flex-col gap-3.5 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-5"
      >
        <div className="lg:sticky lg:top-[76px]">
          <NewPhotosField files={photos} onChange={setPhotos} disabled={fieldsDisabled} />
        </div>

        <div className="flex flex-1 flex-col gap-3.5 lg:self-stretch">
          <FormCard title="Co dodajesz?" headingId="item-create-what">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={NAME_ID} className="text-[13px] font-extrabold text-ink-soft">
                Nazwa
              </label>
              <input
                id={NAME_ID}
                className={`${INPUT_CLASS} min-h-13 text-[17px] font-bold`}
                placeholder="np. Rowerek biegowy"
                value={value.name}
                onChange={(e) => setValue({ ...value, name: e.target.value })}
                disabled={fieldsDisabled}
                aria-invalid={attempted && value.name.trim() === "" ? true : undefined}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-extrabold text-ink-soft">
                <label htmlFor={DESCRIPTION_ID}>Opis</label> <span className="font-semibold">(opcjonalnie)</span>
              </span>
              <textarea
                id={DESCRIPTION_ID}
                className={`${INPUT_CLASS} resize-y py-3 text-[15px] leading-normal`}
                rows={3}
                maxLength={PRODUCT_DESCRIPTION_MAX}
                placeholder="Rozmiar, wady, co jest w zestawie"
                value={value.description}
                onChange={(e) => setValue({ ...value, description: e.target.value })}
                disabled={fieldsDisabled}
              />
            </div>
          </FormCard>

          {/* `contents`: the cards stay in the column; a locked form disables every control in them. */}
          <fieldset disabled={fieldsDisabled} className="contents">
            <SheetRowsCard title="Szczegóły" headingId="item-create-details">
              <CategoryTreePicker
                labelledBy={CATEGORY_LABEL_ID}
                value={value.category_id || null}
                onChange={(id) => setValue({ ...value, category_id: id ?? "" })}
                disabled={fieldsDisabled}
                renderTrigger={({ selectedName, open }) => (
                  <SheetRow
                    icon="🏷️"
                    iconClass="bg-accent-soft"
                    label="Kategoria"
                    labelId={CATEGORY_LABEL_ID}
                    hint="Np. wózki albo rowerki"
                    value={selectedName ?? "Wybierz"}
                    warn={attempted && !selectedName}
                    onOpen={open}
                  />
                )}
              />
              <SheetRow
                icon="✨"
                iconClass="bg-primary-soft"
                label="Stan"
                hint="Jak bardzo jest używana"
                value={CONDITION_LABELS[value.condition]}
                onOpen={() => setConditionOpen(true)}
              />
            </SheetRowsCard>

            <FormCard title="Gdzie można odebrać?" headingId="item-create-where" note="Kupujący zobaczą tylko miejscowość.">
              <PlaceField
                value={locationId}
                onChange={(id) => setValue((prev) => ({ ...prev, location_id: id }))}
                idPrefix={PLACE_ID}
                invalid={attempted && locationId === null}
                errorText="Wybierz miejsce odbioru."
              />
            </FormCard>
          </fieldset>

          <FormCard title="Jak chcesz ją przekazać?" headingId="item-create-how">
            <div role="group" aria-label="Tryb oferty" className="grid grid-cols-3 gap-2">
              {MODES.map((option) => {
                const on = mode === option.mode;
                const hintId = `item-create-mode-${option.mode}`;
                const labelId = `${hintId}-label`;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    aria-pressed={on}
                    aria-labelledby={labelId}
                    aria-describedby={hintId}
                    disabled={busy}
                    onClick={() => setMode(option.mode)}
                    className={`flex min-h-26 flex-col items-center justify-center gap-0.5 rounded-[18px] px-1.5 py-2 text-center text-ink disabled:opacity-60 ${FOCUS_RING} ${
                      on
                        ? option.mode === "POINTS"
                          ? "border-2 border-orange bg-accent-soft"
                          : "border-2 border-primary bg-primary-soft"
                        : "border-[1.5px] border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <span aria-hidden="true" className="text-xl">
                      {option.icon}
                    </span>
                    <span id={labelId} className="text-[14.5px] font-extrabold">
                      {EXCHANGE_MODE_LABELS[option.mode]}
                    </span>
                    <span id={hintId} className="text-[11.5px] leading-tight text-ink-soft">
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>
            {isPoints &&
              (points.bounds && suggestedPrice !== null ? (
                <PointsPriceStepper
                  id={PRICE_ID}
                  value={priceRaw}
                  onChange={(text) => setPriceText({ key: priceKey, text })}
                  bounds={points.bounds}
                  suggestion={suggestedPrice}
                  disabled={busy}
                />
              ) : (
                <p aria-live="polite" className="text-[12.5px] text-ink-soft">
                  {pointsPlaceholder(Boolean(value.category_id), points.error !== null)}
                </p>
              ))}
            {isPoints &&
              (photoMissing ? (
                <p id={PHOTO_HINT_ID} className="rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-bold text-danger">
                  Dodaj przynajmniej jedno zdjęcie, aby wystawić za punkty.
                </p>
              ) : (
                <p className="rounded-[14px] bg-accent-soft px-3.5 py-2.5 text-[12.5px] font-semibold text-accent-fg">
                  Do oferty za punkty potrzebne jest co najmniej jedno Twoje zdjęcie.
                </p>
              ))}
            {!isPoints && <ItemPointsPreview categoryId={value.category_id || null} condition={value.condition} />}
            {locked && (
              <p className="text-[12.5px] text-ink-soft">
                Rzecz jest już zapisana jako wersja robocza w Moich rzeczach — możesz spróbować wystawić ją ponownie.
              </p>
            )}
          </FormCard>

          <FormSubmitBar
            label={primaryLabel}
            busy={busy}
            ready={!primaryBlocked}
            summary={summary}
            summaryId={SUMMARY_ID}
            error={error}
            tone={isPoints ? "orange" : "mint"}
            onClick={() => void submit(true)}
            secondary={
              <button
                type="button"
                disabled={busy}
                aria-disabled={!busy && fieldsMissing ? true : undefined}
                aria-describedby={fieldsMissing ? SUMMARY_ID : undefined}
                onClick={() => void submit(false)}
                className={`min-h-11 w-full rounded-full text-[14.5px] font-extrabold text-primary-fg disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${FOCUS_RING}`}
              >
                Zapisz jako wersję roboczą
              </button>
            }
          />
        </div>
      </form>

      {conditionOpen && (
        <ModalSheet title="Stan rzeczy" onClose={() => setConditionOpen(false)}>
          <ul className="flex flex-col gap-2">
            {(Object.keys(CONDITION_LABELS) as ItemCondition[]).map((condition) => {
              const on = condition === value.condition;
              return (
                <li key={condition}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setValue({ ...value, condition });
                      setConditionOpen(false);
                    }}
                    className={`flex min-h-15 w-full flex-col justify-center rounded-2xl px-3.5 py-2 text-left ${FOCUS_RING} ${
                      on ? "border-2 border-primary bg-primary-soft" : "border-[1.5px] border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <span className="text-[15px] font-extrabold text-ink">{CONDITION_LABELS[condition]}</span>{" "}
                    <span className="text-[13px] text-ink-soft">{CONDITION_HINTS[condition]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </ModalSheet>
      )}
    </FormScreen>
  );
}

function pointsPlaceholder(hasCategory: boolean, failed: boolean): string {
  if (!hasCategory) return "Wybierz kategorię, aby zobaczyć cenę w punktach.";
  return failed ? "Nie udało się wyliczyć ceny w punktach." : "Liczę cenę w punktach…";
}

interface NewPhotosFieldProps {
  files: File[];
  onChange: (files: File[]) => void;
  disabled: boolean;
}

interface PhotoPreview {
  file: File;
  url: string;
}

/** Local previews of the picked files. The object URLs are created in the effect,
 * so a re-run effect (remount, StrictMode) never reuses a URL its cleanup revoked. */
function usePhotoPreviews(files: File[]): PhotoPreview[] {
  const [previews, setPreviews] = useState<PhotoPreview[]>([]);
  useEffect(() => {
    const next = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URLs are an external resource this effect owns
    setPreviews(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [files]);
  return previews;
}

/** Photos kept locally until the item is created, in the order added. */
function NewPhotosField({ files, onChange, disabled }: NewPhotosFieldProps) {
  const [error, setError] = useState<string | null>(null);
  const previews = usePhotoPreviews(files);

  function handleFiles(picked: File[]) {
    const invalid = picked.map(photoFileError).find((message) => message !== null);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    onChange([...files, ...picked].slice(0, MAX_PRODUCT_PHOTOS));
  }

  return (
    <section aria-labelledby="new-item-photos-heading" className="flex flex-col gap-3 rounded-3xl border border-line bg-paper p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="new-item-photos-heading" className="font-serif text-[19px] font-extrabold text-ink">
          Zdjęcia
        </h2>
        <span className="text-[13px] font-extrabold text-ink-soft">
          {files.length}/{MAX_PRODUCT_PHOTOS}
        </span>
      </div>
      <PhotoGalleryField
        photos={previews.map(({ url }) => ({ id: url, src: url }))}
        max={MAX_PRODUCT_PHOTOS}
        disabled={disabled}
        onFiles={handleFiles}
        onRemove={(url) => {
          const removed = previews.find((preview) => preview.url === url)?.file;
          onChange(files.filter((file) => file !== removed));
        }}
        variant="create"
      />
      {error && (
        <p role="alert" className="text-[12.5px] font-semibold text-danger">
          {error}
        </p>
      )}
      {files.length > 0 && <p className="text-[12.5px] text-ink-soft">Pierwsze zdjęcie jest okładką.</p>}
    </section>
  );
}
