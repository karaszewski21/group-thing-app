import { useEffect, useRef, useState } from "react";
import { FormCard, FormScreen, FormSubmitBar } from "../../components/shared/FormScreen";
import { CapacitySheetBody, EntrySheetBody } from "../../components/shared/GuestSheets";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { PlaceChoices } from "../../components/shared/PlaceChoices";
import { placeOptions } from "../../components/shared/placeOptions";
import { SheetRow, SheetRowsCard } from "../../components/shared/SheetRows";
import { useMyLocations } from "../../hooks/useMyLocations";
import { useMyPlan } from "../../hooks/useMyPlan";
import { useMyScenes } from "../../hooks/useMyScenes";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { Link, useNavigationState } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import {
  parseCapacity,
  parsePayment,
  parsePrice,
  sceneEditPath,
  type PickedLocationState,
  type PickedSceneState,
} from "../../utils/appHelpers";
import { useAppData } from "../panel/appDataStore";
import { ScenePicker } from "../scenes/ScenePicker";
import { seatCountLabel } from "../scenes/sceneLayout";
import { GroupTextFields, isDescriptionTooLong } from "./GroupFormFields";
import { GroupScene } from "./GroupScene";
import { VisibilityChoices } from "./GroupSettings";
import { groupLimitMessage } from "./groupLimit";

const TITLE = "Nowa grupa";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CHOICE = `flex min-h-15 w-full flex-col justify-center rounded-2xl px-3.5 py-2 text-left ${FOCUS}`;
const CHOICE_ON = "border-2 border-primary bg-primary-soft";
const CHOICE_OFF = "border-[1.5px] border-line bg-paper hover:border-line-strong";
const SHEET_DONE = `mt-4 min-h-13 w-full rounded-full bg-mint text-base font-extrabold text-white ${FOCUS}`;
/** The picker names „+ Utwórz”/„Edytuj” in the scene sheet and „+ Nowe miejsce” come back with. */
const SCENE_PICKER = "new-group-scene";
const PLACE_PICKER = "new-group-place";

type Sheet = "scene" | "place" | "capacity" | "entry" | null;
type Returned = Partial<PickedSceneState & PickedLocationState>;

/** Joins Polish list words: „ceny”, „liczbę osób i wstęp”. */
function joinPl(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} i ${words[words.length - 1]}`;
}

/** `/groups/new`: a new group on its own screen („Załóż grupę” links from
 * Start, /add and /add/term lead here too): the scene on top, „O grupie”,
 * „Kto może dołączyć?” and the defaults for new terms (place, how many
 * people, entry), each in its own sheet, then the stuck „Dodaj grupę” bar.
 * The form state survives the trips to the scene editor and /places/new,
 * because it and the save (which then goes back to "Moje grupy") live in
 * AppDataContext. */
export function GroupCreateView() {
  const { groupForm, setGroupForm, addGroupError, busy, handleAddGroup } = useAppData();
  const [sheet, setSheet] = useState<Sheet>(null);
  // „Płatne” picked before a price is typed; a typed price or link also means paid.
  const [paidPicked, setPaidPicked] = useState(false);
  const { data: locations, loading: locationsLoading, error: locationsError } = useMyLocations();
  const { data: plan } = useMyPlan();

  const set = (patch: Partial<typeof groupForm>) => setGroupForm({ ...groupForm, ...patch });

  // Back from the scene editor or /places/new with what was made there, picked once.
  const returned = useNavigationState<Returned>(
    (state) => state.pickedScene?.picker === SCENE_PICKER || state.pickedLocation?.picker === PLACE_PICKER,
  );
  const handledReturn = useRef<Returned | null>(null);
  useEffect(() => {
    if (!returned || handledReturn.current === returned) return;
    handledReturn.current = returned;
    if (returned.pickedScene) setGroupForm((form) => ({ ...form, sceneTemplateId: returned.pickedScene!.sceneId }));
    const locationId = returned.pickedLocation?.locationId;
    if (locationId) setGroupForm((form) => ({ ...form, defaultLocationId: locationId }));
  }, [returned, setGroupForm]);

  const capacity = parseCapacity(groupForm.defaultCapacity);
  const payment = parsePayment(groupForm.defaultPrice, groupForm.defaultPaymentUrl);
  const paid = paidPicked || groupForm.defaultPrice.trim() !== "" || groupForm.defaultPaymentUrl.trim() !== "";
  const priceMissing = paid && parsePrice(groupForm.defaultPrice) === null;
  const place = locations.find((l) => l.id === groupForm.defaultLocationId) ?? null;

  const missing = [!groupForm.name.trim() && "nazwy grupy", priceMissing && "ceny"].filter(
    (word): word is string => typeof word === "string",
  );
  const toFix = [
    isDescriptionTooLong(groupForm.description) && "opis",
    capacity === undefined && "liczbę osób",
    payment === undefined && !priceMissing && "wstęp",
  ].filter((word): word is string => typeof word === "string");
  const ready = missing.length === 0 && toFix.length === 0;
  const atLimit = plan !== null && plan.usage.groups >= plan.limits.groups;
  const summary =
    missing.length > 0
      ? `Brakuje: ${joinPl(missing)}`
      : toFix.length > 0
        ? `Popraw: ${joinPl(toFix)}`
        : plan === null
          ? groupForm.name.trim()
          : atLimit
            ? groupLimitMessage(plan.usage.groups, plan.limits.groups, plan.name)
            : `To będzie Twoja ${plan.usage.groups + 1}. grupa z ${plan.limits.groups} w planie ${plan.name}`;

  const closeSheet = () => setSheet(null);

  return (
    <FormScreen title={TITLE} backTo={viewPath("groups")} backLabel="Wróć do Moje grupy" wide>
      <div className="flex flex-1 flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-6">
        <SceneHero sceneId={groupForm.sceneTemplateId} onChange={() => setSheet("scene")} />

        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <FormCard title="O grupie" headingId="new-group-about">
            <GroupTextFields
              name={groupForm.name}
              description={groupForm.description}
              onName={(name) => set({ name })}
              onDescription={(description) => set({ description })}
              idPrefix="new-group"
            />
          </FormCard>

          <FormCard title="Kto może dołączyć?" headingId="new-group-who">
            <VisibilityChoices value={groupForm.visibility} onChange={(visibility) => set({ visibility })} />
          </FormCard>

          <SheetRowsCard
            title="Dla nowych terminów"
            headingId="new-group-terms"
            note="Każdy termin przejmie to na start. W terminie możesz to zmienić."
          >
            <SheetRow
              icon="📍"
              iconClass="bg-primary-soft"
              label="Stałe miejsce"
              hint={place ? "Miejsce spotkań grupy" : "Wybierzesz w każdym terminie"}
              value={place ? place.label : "Brak"}
              onOpen={() => setSheet("place")}
            />
            <SheetRow
              icon="👥"
              iconClass="bg-cream"
              label="Ile osób?"
              hint="Limit zapisów na termin"
              value={capacity === undefined ? "Do poprawy" : capacity === null ? "Bez limitu" : `do ${capacity} os.`}
              warn={capacity === undefined}
              onOpen={() => setSheet("capacity")}
            />
            <SheetRow
              icon="💳"
              iconClass="bg-accent-soft"
              label="Wstęp"
              hint={!paid ? "Nikt nic nie płaci" : payment?.payment_url ? "Płatność przez link" : "Płatność na miejscu"}
              value={
                priceMissing
                  ? "Podaj cenę"
                  : payment === undefined
                    ? "Do poprawy"
                    : payment.price !== null
                      ? `${payment.price.replace(".", ",")} zł`
                      : "Za darmo"
              }
              warn={payment === undefined || priceMissing}
              onOpen={() => setSheet("entry")}
            />
          </SheetRowsCard>

          <FormSubmitBar
            label="Dodaj grupę"
            busy={busy}
            ready={ready}
            summary={summary}
            error={addGroupError}
            summaryId="new-group-summary"
            onClick={() => {
              if (ready && !busy) void handleAddGroup();
            }}
          />
        </div>
      </div>

      {sheet === "scene" && (
        <ModalSheet title="Scena spotkań" onClose={closeSheet}>
          <ScenePicker
            variant="group"
            value={groupForm.sceneTemplateId}
            onChange={(sceneTemplateId) => set({ sceneTemplateId })}
            idPrefix={SCENE_PICKER}
          />
          <button type="button" onClick={closeSheet} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}

      {sheet === "place" && (
        <ModalSheet title="Stałe miejsce" onClose={closeSheet}>
          <div className="flex flex-col gap-3">
            {locationsError && (
              <p role="alert" className="text-[13px] font-semibold text-danger">
                {locationsError}
              </p>
            )}
            {locationsLoading ? (
              <p className="text-[13px] text-ink-soft">Ładowanie miejsc…</p>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={groupForm.defaultLocationId === null}
                  onClick={() => {
                    set({ defaultLocationId: null });
                    closeSheet();
                  }}
                  className={`${CHOICE} ${groupForm.defaultLocationId === null ? CHOICE_ON : CHOICE_OFF}`}
                >
                  <span className="text-[15px] font-extrabold text-ink">Brak stałego miejsca</span>{" "}
                  <span className="text-[13px] text-ink-soft">Miejsce wybierzesz w każdym terminie</span>
                </button>
                <PlaceChoices
                  options={placeOptions(locations)}
                  value={groupForm.defaultLocationId}
                  onPick={(defaultLocationId) => {
                    set({ defaultLocationId });
                    closeSheet();
                  }}
                  idPrefix={PLACE_PICKER}
                />
              </>
            )}
          </div>
        </ModalSheet>
      )}

      {sheet === "capacity" && (
        <ModalSheet title="Ile osób?" onClose={closeSheet}>
          <CapacitySheetBody value={groupForm.defaultCapacity} onChange={(defaultCapacity) => set({ defaultCapacity })} />
          <button type="button" onClick={closeSheet} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}

      {sheet === "entry" && (
        <ModalSheet title="Wstęp" onClose={closeSheet}>
          <EntrySheetBody
            paid={paid}
            price={groupForm.defaultPrice}
            paymentUrl={groupForm.defaultPaymentUrl}
            onFree={() => {
              setPaidPicked(false);
              set({ defaultPrice: "", defaultPaymentUrl: "" });
            }}
            onPaid={() => setPaidPicked(true)}
            onPrice={(defaultPrice) => set({ defaultPrice })}
            onPaymentUrl={(defaultPaymentUrl) => set({ defaultPaymentUrl })}
            note="Bez linku uczestnicy płacą na miejscu. Każdy nowy termin weźmie tę cenę."
          />
          <button type="button" onClick={closeSheet} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}
    </FormScreen>
  );
}

/** The picked scene on top — edge to edge on a phone, a card beside the form
 * on a wide screen — with „Zmień scenę” and, for one of the user's own
 * scenes, „Edytuj scenę”, which comes back here with the form kept. `null`
 * shows the admin default. */
function SceneHero({ sceneId, onChange }: { sceneId: string | null; onChange: () => void }) {
  const templates = useSceneTemplates().data;
  const mine = useMyScenes().data.scenes;
  const shownId = sceneId ?? templates.default_template_id;
  const scene = [...mine, ...templates.templates].find((candidate) => candidate.id === shownId) ?? null;
  const own = mine.find((candidate) => candidate.id === sceneId && !candidate.blocked) ?? null;
  return (
    <section
      aria-labelledby="new-group-scene-title"
      className="-mx-4 -mt-3.5 bg-accent-soft px-4 pt-3 pb-4 lg:sticky lg:top-20 lg:mx-0 lg:mt-0 lg:rounded-[28px] lg:p-5"
    >
      <p className="text-center text-[13px] font-bold text-ink-soft">Tak będą wyglądać Twoje spotkania</p>
      <div className="mx-auto my-3 w-52 max-w-full lg:w-full">
        <GroupScene group={{ scene }} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-[15px] font-extrabold wrap-break-word text-ink">
          <span id="new-group-scene-title" className="block text-[13px] font-semibold text-ink-soft">
            Scena spotkań{own && " · Twoja"}
          </span>{" "}
          {scene ? `${scene.name} · ${seatCountLabel(scene.layout.seats.length)}` : "Bez sceny"}
        </p>
        <div className="flex flex-wrap gap-2">
          {own && (
            <Link
              to={sceneEditPath(own.id, viewPath("groups/new"))}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-[15px] font-extrabold text-on-primary no-underline shadow-md ${FOCUS}`}
            >
              <span aria-hidden="true">✏️</span>
              Edytuj scenę
            </Link>
          )}
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onChange}
            className={`min-h-11 flex-none rounded-full bg-paper px-4 text-[15px] font-extrabold text-ink shadow-md ${FOCUS}`}
          >
            Zmień scenę
          </button>
        </div>
      </div>
    </section>
  );
}
