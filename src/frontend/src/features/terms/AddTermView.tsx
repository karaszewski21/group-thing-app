import { useEffect, useState } from "react";
import type { GroupResponse } from "../../api/groups";
import { Link } from "../../routing/navigation";
import { DayTiles, TimeBox } from "../../components/shared/DayTiles";
import { FormCard, FormScreen, FormSubmitBar } from "../../components/shared/FormScreen";
import { CapacitySheetBody, EntrySheetBody } from "../../components/shared/GuestSheets";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { PlaceField } from "../../components/shared/PlaceField";
import { SheetRow, SheetRowsCard } from "../../components/shared/SheetRows";
import { useAppData } from "../panel/appDataStore";
import { useAttendanceRules } from "../../hooks/useAttendanceRules";
import { useMyLocations } from "../../hooks/useMyLocations";
import { ScenePicker } from "../scenes/ScenePicker";
import { AttendancePointsPicker } from "./components/AttendancePointsPicker";
import { parseCapacity, parsePayment, parsePrice } from "../../utils/appHelpers";
import { TERM_PAYMENT_PREFILL_HINT } from "./termDraft";
import { viewPath } from "../../routing/paths";
import dayjs from "../../utils/dayjs";

const TITLE = "Nowy termin";
const DESCRIPTION_MAX = 2000;
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CHOICE = `flex min-h-15 w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left ${FOCUS_RING}`;
const CHOICE_ON = "border-2 border-primary bg-primary-soft";
const CHOICE_OFF = "border-[1.5px] border-line bg-paper hover:border-line-strong";
const SHEET_DONE = `mt-4 min-h-13 w-full rounded-full bg-mint text-base font-extrabold text-white ${FOCUS_RING}`;

type Sheet = "group" | "capacity" | "entry" | "points" | null;

/** Joins Polish list words: „dnia”, „dnia i godziny”, „dnia, godziny i miejsca”. */
function joinPl(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} i ${words[words.length - 1]}`;
}

/** `/add/term`: a new term in one of the user's groups, on its own screen:
 * the group, „Kiedy?”, „Gdzie?”, „Dla gości” (how many people, entry, points
 * — each in its own sheet) and the optional „Na stronie terminu” (scene,
 * description, things to bring), then the stuck „Dodaj termin” bar. The form
 * state and the save (which then goes to "Spotkania") live in AppDataContext. */
export function AddTermView() {
  const {
    myGroups,
    addTermError,
    termGroupId,
    termDate,
    termDescription,
    termLocationId,
    termCapacity,
    termPrice,
    termPaymentUrl,
    termAttendancePoints,
    termSceneTemplateId,
    neededDraft,
    draftNeededItem,
    busy,
    selectTermGroup,
    setTermDate,
    setTermDescription,
    setTermLocationId,
    setTermCapacity,
    setTermPrice,
    setTermPaymentUrl,
    setTermAttendancePoints,
    setTermSceneTemplateId,
    setDraftNeededItem,
    handleAddTerm,
    addDraftNeededItem,
    removeDraftNeededItem,
  } = useAppData();

  const [sheet, setSheet] = useState<Sheet>(null);
  // „Płatne” picked before a price is typed; a price or link from the group also means paid.
  const [paidPicked, setPaidPicked] = useState(false);
  const termGroup = myGroups.find((g) => g.id === termGroupId) ?? null;
  const { data: attendanceRules } = useAttendanceRules();
  const { data: myPlaces } = useMyLocations();
  const lowestLevel = attendanceRules?.levels[0] ?? null;
  const prefilledPayment = termGroup?.default_price != null || termGroup?.default_payment_url != null;
  // `termDate` is `YYYY-MM-DDTHH:mm`, typed in two fields; either half may still be empty.
  const [termDay = "", termTime = ""] = termDate.split("T");
  const capacity = parseCapacity(termCapacity);
  const payment = parsePayment(termPrice, termPaymentUrl);
  const paid = paidPicked || termPrice.trim() !== "" || termPaymentUrl.trim() !== "";
  const priceMissing = paid && parsePrice(termPrice) === null;

  // Entered by URL (not from a "Dodaj termin" button): start on the first group.
  useEffect(() => {
    if (!termGroupId && myGroups.length > 0) selectTermGroup(myGroups[0].id);
  }, [termGroupId, myGroups, selectTermGroup]);

  // Preselect the lowest allowed level once the rules are known.
  useEffect(() => {
    if (termAttendancePoints === null && lowestLevel !== null) setTermAttendancePoints(lowestLevel);
  }, [termAttendancePoints, lowestLevel, setTermAttendancePoints]);

  const missing = [
    !termGroupId && "grupy",
    !/^\d{4}-\d{2}-\d{2}$/.test(termDay) && "dnia",
    !/^\d{2}:\d{2}$/.test(termTime) && "godziny",
    !termLocationId && "miejsca",
    priceMissing && "ceny",
  ].filter((word): word is string => typeof word === "string");
  const toFix = [capacity === undefined && "liczbę osób", payment === undefined && "wstęp"].filter(
    (word): word is string => typeof word === "string",
  );
  const ready = missing.length === 0 && toFix.length === 0;
  const placeLabel =
    myPlaces.find((l) => l.id === termLocationId)?.label ??
    (termLocationId === termGroup?.default_location?.id ? termGroup?.default_location?.label : undefined);
  const dayLabel = dayjs(termDay).format("ddd D MMM").replace(".", "");
  const summary = !ready
    ? missing.length > 0
      ? `Brakuje: ${joinPl(missing)}`
      : `Popraw: ${joinPl(toFix)}`
    : [dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1), termTime, placeLabel].filter(Boolean).join(" · ");

  if (myGroups.length === 0) {
    return (
      <FormScreen title={TITLE} backTo={viewPath("add")} backLabel="Wróć do Dodaj">
        <div className="rounded-[22px] border border-line bg-paper p-5 text-sm text-ink-soft">
          <p>Termin dodasz w swojej grupie — najpierw ją załóż.</p>
          <Link
            to={viewPath("groups/new")}
            className="mt-3 inline-block rounded-full bg-primary px-4 py-2 text-sm font-extrabold text-on-primary"
          >
            Załóż grupę
          </Link>
        </div>
      </FormScreen>
    );
  }

  return (
    <FormScreen title={TITLE} backTo={viewPath("add")} backLabel="Wróć do Dodaj">
      <GroupRow group={termGroup} canChange={myGroups.length > 1} onOpen={() => setSheet("group")} />

      <FormCard title="Kiedy?" headingId="add-term-when">
        <DayTiles idPrefix="add-term" value={termDay} onChange={(day) => setTermDate(`${day}T${termTime}`)} />
        <TimeBox id="add-term-time" label="Godzina" value={termTime} onChange={(time) => setTermDate(`${termDay}T${time}`)} />
      </FormCard>

      <FormCard title="Gdzie?" headingId="add-term-where">
        <PlaceField
          value={termLocationId}
          onChange={setTermLocationId}
          idPrefix="add-term-place"
          fallbackLocation={termGroup?.default_location ?? null}
          tagged={termGroup?.default_location ? { id: termGroup.default_location.id, text: "Miejsce grupy" } : null}
        />
      </FormCard>

      <SheetRowsCard title="Dla gości" headingId="add-term-guests">
        <SheetRow
          icon="👥"
          iconClass="bg-primary-soft"
          label="Ile osób?"
          hint="Limit zapisów"
          value={capacity === undefined ? "Do poprawy" : capacity === null ? "Bez limitu" : `${capacity} os.`}
          warn={capacity === undefined}
          onOpen={() => setSheet("capacity")}
        />
        <SheetRow
          icon="💳"
          iconClass="bg-accent-soft"
          label="Wstęp"
          hint={paid ? "Goście płacą za udział" : "Nikt nic nie płaci"}
          value={
            payment === undefined
              ? "Do poprawy"
              : priceMissing
                ? "Podaj cenę"
                : payment.price !== null
                  ? `${payment.price.replace(".", ",")} zł`
                  : "Za darmo"
          }
          warn={payment === undefined || priceMissing}
          onOpen={() => setSheet("entry")}
        />
        {attendanceRules && (
          <SheetRow
            icon="⭐"
            iconClass="bg-[#FFF4D6]"
            label="Punkty za obecność"
            hint="Dla każdej obecnej osoby"
            value={termAttendancePoints ? `+${termAttendancePoints} pkt` : "Bez punktów"}
            onOpen={() => setSheet("points")}
          />
        )}
      </SheetRowsCard>

      <FormCard title="Na stronie terminu" headingId="add-term-page" note="Wszystko tutaj jest opcjonalne.">
        <ScenePicker
          variant="term"
          value={termSceneTemplateId}
          onChange={setTermSceneTemplateId}
          idPrefix="add-term"
          group={termGroup}
        />
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-extrabold text-ink">Opis</span>
          <textarea
            rows={3}
            maxLength={DESCRIPTION_MAX}
            value={termDescription}
            onChange={(e) => setTermDescription(e.target.value)}
            placeholder="Co będzie się działo? Np. jak wejść, w co się ubrać."
            className="rounded-2xl border-[1.5px] border-line bg-cream px-3.5 py-3 text-base text-ink"
          />
        </label>
        <NeededItems
          items={neededDraft.map((item) => (item.description ? `${item.name} — ${item.description}` : item.name))}
          newName={draftNeededItem.name}
          onNewName={(name) => setDraftNeededItem({ ...draftNeededItem, name })}
          onAdd={addDraftNeededItem}
          onRemove={removeDraftNeededItem}
        />
      </FormCard>

      <FormSubmitBar
        label="Dodaj termin"
        busy={busy}
        ready={ready}
        summary={summary}
        error={addTermError}
        summaryId="add-term-summary"
        onClick={() => {
          if (ready) void handleAddTerm();
        }}
      />

      {sheet === "group" && (
        <ModalSheet title="Dla której grupy?" onClose={() => setSheet(null)}>
          <ul className="flex flex-col gap-2">
            {myGroups.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  aria-pressed={g.id === termGroupId}
                  onClick={() => {
                    selectTermGroup(g.id);
                    setPaidPicked(false);
                    setSheet(null);
                  }}
                  className={`${CHOICE} ${g.id === termGroupId ? CHOICE_ON : CHOICE_OFF}`}
                >
                  <GroupBadge name={g.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold wrap-break-word text-ink">{g.name}</span>
                    {g.default_location && (
                      <span className="block truncate text-[12.5px] text-ink-soft">📍 {g.default_location.label}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </ModalSheet>
      )}

      {sheet === "capacity" && (
        <ModalSheet title="Ile osób?" onClose={() => setSheet(null)}>
          <CapacitySheetBody value={termCapacity} onChange={setTermCapacity} />
          <button type="button" onClick={() => setSheet(null)} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}

      {sheet === "entry" && (
        <ModalSheet title="Wstęp" onClose={() => setSheet(null)}>
          <EntrySheetBody
            paid={paid}
            price={termPrice}
            paymentUrl={termPaymentUrl}
            onFree={() => {
              setPaidPicked(false);
              setTermPrice("");
              setTermPaymentUrl("");
            }}
            onPaid={() => setPaidPicked(true)}
            onPrice={setTermPrice}
            onPaymentUrl={setTermPaymentUrl}
            note={prefilledPayment ? TERM_PAYMENT_PREFILL_HINT : undefined}
          />
          <button type="button" onClick={() => setSheet(null)} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}

      {sheet === "points" && attendanceRules && (
        <ModalSheet title="Punkty za obecność" onClose={() => setSheet(null)}>
          <AttendancePointsPicker
            allowedLevels={attendanceRules.levels}
            value={termAttendancePoints}
            onChange={setTermAttendancePoints}
            minPresent={attendanceRules.min_present}
          />
          <button type="button" onClick={() => setSheet(null)} className={SHEET_DONE}>
            Gotowe
          </button>
        </ModalSheet>
      )}
    </FormScreen>
  );
}

function GroupBadge({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-10.5 shrink-0 items-center justify-center rounded-[14px] bg-primary font-extrabold text-on-primary"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** The term's group in one row; „Zmień” opens the group sheet when there is a choice. */
function GroupRow({ group, canChange, onOpen }: { group: GroupResponse | null; canChange: boolean; onOpen: () => void }) {
  if (!group) return null;
  const body = (
    <>
      <GroupBadge name={group.name} />
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-bold text-ink-soft">Grupa</span>
        <span className="block truncate text-base font-extrabold text-ink">{group.name}</span>
      </span>
    </>
  );
  if (!canChange) {
    return <div className="flex min-h-16 items-center gap-3 rounded-[20px] border-[1.5px] border-line bg-paper px-3.5 py-2.5">{body}</div>;
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`flex min-h-16 items-center gap-3 rounded-[20px] border-[1.5px] border-line bg-paper px-3.5 py-2.5 text-left hover:border-line-strong ${FOCUS_RING}`}
    >
      {body}
      <span aria-hidden="true" className="flex-none text-sm font-extrabold text-primary-fg">
        Zmień
      </span>
      {" "}
      <span className="sr-only">(zmień grupę)</span>
    </button>
  );
}

/** „Co trzeba przynieść?”: the added things as removable chips, then a name
 * field with „Dodaj” (Enter adds too). */
function NeededItems({
  items,
  newName,
  onNewName,
  onAdd,
  onRemove,
}: {
  items: string[];
  newName: string;
  onNewName: (name: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const canAdd = newName.trim() !== "";
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p id="add-term-needs" className="text-[15px] font-extrabold text-ink">
          Co trzeba przynieść?
        </p>
        <p className="text-[13px] text-ink-soft">Goście zobaczą listę i mogą się zapisać na rzecz.</p>
      </div>
      {items.length > 0 && (
        <ul aria-labelledby="add-term-needs" className="flex flex-wrap gap-2">
          {items.map((name, index) => (
            <li
              key={`${index}-${name}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent-soft py-1 pr-1 pl-3.5 text-[14.5px] font-extrabold text-ink"
            >
              {name}
              <button
                type="button"
                aria-label={`Usuń: ${name}`}
                onClick={() => onRemove(index)}
                className={`flex size-9 items-center justify-center rounded-full bg-paper/70 text-[13px] text-accent-fg hover:bg-paper ${FOCUS_RING}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          aria-label="Nowa rzecz do przyniesienia"
          value={newName}
          onChange={(e) => onNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (canAdd) onAdd();
          }}
          placeholder="Np. termos, koc, piłka"
          className="min-h-12 min-w-0 flex-1 rounded-2xl border-[1.5px] border-line bg-cream px-3.5 text-base text-ink"
        />
        <button
          type="button"
          aria-disabled={!canAdd || undefined}
          onClick={() => {
            if (canAdd) onAdd();
          }}
          className={`min-h-12 flex-none rounded-full px-4.5 text-[15px] font-extrabold ${FOCUS_RING} ${
            canAdd ? "bg-mint text-white" : "border-[1.5px] border-line bg-paper text-ink-soft"
          }`}
        >
          Dodaj
        </button>
      </div>
    </div>
  );
}
