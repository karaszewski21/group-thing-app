import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { GroupResponse, GroupVisibility } from "../../api/groups";
import { serverMessageOr } from "../../api/problem";
import { CapacitySheetBody, EntrySheetBody } from "../../components/shared/GuestSheets";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { PlaceChoices } from "../../components/shared/PlaceChoices";
import { placeOptions } from "../../components/shared/placeOptions";
import { useMyLocations } from "../../hooks/useMyLocations";
import { useMyScenes } from "../../hooks/useMyScenes";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { capacityText, formatPrice, parseCapacity, parsePayment, parsePrice, priceText } from "../../utils/appHelpers";
import { pluralPl } from "../../utils/plural";
import { ScenePicker } from "../scenes/ScenePicker";
import { seatCountLabel } from "../scenes/sceneLayout";
import { descriptionRequestValue, GroupTextFields, isDescriptionTooLong } from "./GroupFormFields";
import { GroupScene } from "./GroupScene";
import { PLACE_PICKER, SCENE_PICKER, type GroupPatch, type GroupSheet } from "./groupSheets";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CHOICE = `flex min-h-15 w-full flex-col justify-center rounded-2xl px-3.5 py-2 text-left ${FOCUS}`;
const CHOICE_ON = "border-2 border-primary bg-primary-soft";
const CHOICE_OFF = "border-[1.5px] border-line bg-paper hover:border-line-strong";

const ICONS = {
  text: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  place: (
    <>
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  capacity: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.1.8 3.5 2.7 3.5 5.4" />
    </>
  ),
  entry: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  visibility: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
} as const;

/** „Ustawienia grupy”: one row per setting with its current value; a tap opens its sheet. */
export function GroupSettingsCard({ group, onOpen }: { group: GroupResponse; onOpen: (sheet: GroupSheet) => void }) {
  const capacity = group.default_capacity;
  const place = group.default_location;
  const rows: { sheet: keyof typeof ICONS; label: string; value: string }[] = [
    { sheet: "text", label: "Nazwa i opis", value: group.name },
    {
      sheet: "place",
      label: "Miejsce",
      value: place ? `${place.label}${place.deleted_at === null ? "" : " (usunięte)"}` : "Nie ustawiono",
    },
    {
      sheet: "capacity",
      label: "Ile osób",
      value: capacity == null ? "Bez limitu" : `do ${capacity} ${pluralPl(capacity, "osoby", "osób", "osób")}`,
    },
    {
      sheet: "entry",
      label: "Wstęp",
      value: group.default_price ? `${formatPrice(group.default_price)} za termin` : "Za darmo",
    },
    {
      sheet: "visibility",
      label: "Kto może dołączyć",
      value: group.visibility === "PRIVATE" ? "Tylko osoby z kodem" : "Każdy",
    },
  ];
  return (
    <section aria-labelledby="group-settings-title" className="overflow-hidden rounded-3xl border border-line bg-paper">
      <div className="px-4 pt-4 pb-3">
        <h2 id="group-settings-title" className="font-serif text-[19px] font-extrabold text-ink">
          Ustawienia grupy
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-soft">Nowe terminy przejmą stąd miejsce, limit osób i cenę.</p>
      </div>
      {rows.map(({ sheet, label, value }) => (
        <button
          key={sheet}
          type="button"
          aria-haspopup="dialog"
          onClick={() => onOpen(sheet)}
          className={`flex min-h-15 w-full items-center gap-3 border-t border-line/60 px-4 py-2 text-left hover:bg-cream ${FOCUS} focus-visible:-outline-offset-2`}
        >
          <span
            aria-hidden="true"
            className="flex size-10 flex-none items-center justify-center rounded-[14px] bg-primary-soft text-primary-fg"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-5"
            >
              {ICONS[sheet]}
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-ink-soft">{label}</span>{" "}
            <span className="block text-[15px] font-extrabold wrap-break-word text-ink">{value}</span>
          </span>
          <span aria-hidden="true" className="flex-none text-lg text-ink-soft">
            ›
          </span>
        </button>
      ))}
    </section>
  );
}

interface SheetProps {
  group: GroupResponse;
  onSave: (patch: GroupPatch) => Promise<void>;
  onClose: () => void;
}

/** The sheet of one setting. `returned` is the place or scene just created
 * on another page, already picked when the sheet opens. */
export function GroupSettingSheet({
  sheet,
  returned,
  ...props
}: SheetProps & { sheet: GroupSheet; returned: string | null }) {
  switch (sheet) {
    case "scene":
      return <SceneSheet {...props} returned={returned} />;
    case "text":
      return <TextSheet {...props} />;
    case "place":
      return <PlaceSheet {...props} returned={returned} />;
    case "capacity":
      return <CapacitySheet {...props} />;
    case "entry":
      return <EntrySheet {...props} />;
    case "visibility":
      return <VisibilitySheet {...props} />;
  }
}

/** The common sheet frame: the fields, a server error and the save button.
 * `blocked` says why the fields cannot be saved yet. */
function SettingSheet({
  title,
  saveLabel = "Zapisz",
  blocked = null,
  patch,
  onSave,
  onClose,
  children,
}: {
  title: string;
  saveLabel?: string;
  blocked?: string | null;
  /** Read only while `blocked` is null. */
  patch: () => GroupPatch;
  onSave: SheetProps["onSave"];
  onClose: () => void;
  children: ReactNode;
}) {
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || blocked !== null) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(patch());
    } catch (err) {
      setError(serverMessageOr(err, "Nie udało się zapisać zmian — spróbuj ponownie"));
      setBusy(false);
      return;
    }
    onClose();
  }

  return (
    <ModalSheet title={title} onClose={onClose}>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        {children}
        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft px-3.5 py-3 text-sm font-bold text-danger">
            {error}
          </p>
        )}
        <div className="sticky bottom-0 -mx-5 -mb-5 bg-paper px-5 pt-2 pb-5">
          {blocked && (
            <p id={hintId} className="mb-2 text-center text-[13px] text-ink-soft">
              {blocked}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            aria-disabled={blocked !== null || undefined}
            aria-describedby={blocked ? hintId : undefined}
            className={`min-h-13 w-full rounded-full bg-primary text-base font-extrabold text-on-primary disabled:opacity-60 aria-disabled:opacity-50 ${FOCUS}`}
          >
            {busy ? "Zapisywanie…" : saveLabel}
          </button>
        </div>
      </form>
    </ModalSheet>
  );
}

function SceneSheet({ group, returned, onSave, onClose }: SheetProps & { returned: string | null }) {
  const [sceneId, setSceneId] = useState(returned ?? group.scene_template_id);
  const templates = useSceneTemplates().data;
  const { scenes } = useMyScenes().data;
  const shownId = sceneId ?? templates.default_template_id;
  const scene =
    [...scenes, ...templates.templates].find((candidate) => candidate.id === shownId) ??
    (sceneId === group.scene_template_id ? group.scene : null);

  return (
    <SettingSheet
      title="Scena grupy"
      saveLabel="Ustaw tę scenę"
      patch={() => ({ scene_template_id: sceneId })}
      onSave={onSave}
      onClose={onClose}
    >
      <div className="flex items-center gap-4 rounded-3xl bg-cream p-3">
        <div className="w-28 flex-none">
          <GroupScene group={{ scene }} />
        </div>
        <div className="min-w-0">
          <p className="font-serif text-xl font-extrabold wrap-break-word text-ink">{scene?.name ?? "Bez sceny"}</p>
          {scene && (
            <p className="text-[13px] font-extrabold text-primary-fg">{seatCountLabel(scene.layout.seats.length)}</p>
          )}
          <p className="mt-1.5 text-[13px] text-ink-soft">Terminy z własną sceną zostają bez zmian.</p>
        </div>
      </div>
      <ScenePicker variant="group" value={sceneId} onChange={setSceneId} idPrefix={SCENE_PICKER} saved={group} />
    </SettingSheet>
  );
}

function TextSheet({ group, onSave, onClose }: SheetProps) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description ?? "");
  const blocked = !name.trim() ? "Podaj nazwę grupy." : isDescriptionTooLong(description) ? "Skróć opis." : null;
  return (
    <SettingSheet
      title="Nazwa i opis"
      blocked={blocked}
      patch={() => ({ name: name.trim(), description: descriptionRequestValue(description) })}
      onSave={onSave}
      onClose={onClose}
    >
      <GroupTextFields
        name={name}
        description={description}
        onName={setName}
        onDescription={setDescription}
        idPrefix="group-text"
      />
    </SettingSheet>
  );
}

function PlaceSheet({ group, returned, onSave, onClose }: SheetProps & { returned: string | null }) {
  const [placeId, setPlaceId] = useState(returned ?? group.default_location?.id ?? null);
  const { data: locations, loading, error } = useMyLocations();
  return (
    <SettingSheet
      title="Gdzie się spotykacie?"
      patch={() => ({ default_location_id: placeId })}
      onSave={onSave}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-[13px] text-ink-soft">Ładowanie miejsc…</p>
      ) : (
        <>
          <button
            type="button"
            aria-pressed={placeId === null}
            onClick={() => setPlaceId(null)}
            className={`${CHOICE} ${placeId === null ? CHOICE_ON : CHOICE_OFF}`}
          >
            <span className="text-[15px] font-extrabold text-ink">Brak stałego miejsca</span>
          </button>
          <PlaceChoices
            options={placeOptions(locations, group.default_location)}
            value={placeId}
            onPick={setPlaceId}
            idPrefix={PLACE_PICKER}
          />
        </>
      )}
    </SettingSheet>
  );
}

function CapacitySheet({ group, onSave, onClose }: SheetProps) {
  const [value, setValue] = useState(capacityText(group.default_capacity));
  const capacity = parseCapacity(value);
  return (
    <SettingSheet
      title="Ile osób?"
      blocked={capacity === undefined ? "Popraw liczbę osób." : null}
      patch={() => ({ default_capacity: capacity })}
      onSave={onSave}
      onClose={onClose}
    >
      <CapacitySheetBody value={value} onChange={setValue} />
    </SettingSheet>
  );
}

function EntrySheet({ group, onSave, onClose }: SheetProps) {
  const [price, setPrice] = useState(priceText(group.default_price));
  const [paymentUrl, setPaymentUrl] = useState(group.default_payment_url ?? "");
  const [paid, setPaid] = useState(group.default_price !== null);
  const payment = parsePayment(price, paymentUrl);
  const blocked =
    paid && parsePrice(price) === null
      ? "Wpisz cenę albo wybierz „Za darmo”."
      : payment === undefined
        ? "Popraw cenę albo link."
        : null;
  return (
    <SettingSheet
      title="Wstęp"
      blocked={blocked}
      patch={() => ({ default_price: payment?.price, default_payment_url: payment?.payment_url })}
      onSave={onSave}
      onClose={onClose}
    >
      <EntrySheetBody
        paid={paid}
        price={price}
        paymentUrl={paymentUrl}
        onFree={() => {
          setPaid(false);
          setPrice("");
          setPaymentUrl("");
        }}
        onPaid={() => setPaid(true)}
        onPrice={setPrice}
        onPaymentUrl={setPaymentUrl}
        note="Bez linku uczestnicy płacą na miejscu."
      />
    </SettingSheet>
  );
}

const VISIBILITY_CHOICES: { value: GroupVisibility; label: string; hint: string }[] = [
  { value: "PUBLIC", label: "Każdy", hint: "Grupa jest publiczna, widać ją w wyszukiwarce." },
  { value: "PRIVATE", label: "Tylko osoby z kodem", hint: "Grupa jest prywatna, a kod dajesz Ty." },
];

function VisibilitySheet({ group, onSave, onClose }: SheetProps) {
  const [visibility, setVisibility] = useState(group.visibility);
  return (
    <SettingSheet title="Kto może dołączyć?" patch={() => ({ visibility })} onSave={onSave} onClose={onClose}>
      <VisibilityChoices value={visibility} onChange={setVisibility} />
    </SettingSheet>
  );
}

/** „Każdy” or „Tylko osoby z kodem”, each with its hint: in the group page's
 * sheet and on the new-group form. */
export function VisibilityChoices({
  value,
  onChange,
}: {
  value: GroupVisibility;
  onChange: (visibility: GroupVisibility) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {VISIBILITY_CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={value === choice.value}
          onClick={() => onChange(choice.value)}
          className={`${CHOICE} ${value === choice.value ? CHOICE_ON : CHOICE_OFF}`}
        >
          <span className="text-[15px] font-extrabold text-ink">{choice.label}</span>{" "}
          <span className="text-[13px] text-ink-soft">{choice.hint}</span>
        </button>
      ))}
    </div>
  );
}
