import { useEffect, useState } from "react";
import { Link } from "../../routing/navigation";
import { NeededItemQuickAddForm } from "../../components/shared/NeededItemQuickAddForm";
import { LocationPicker } from "../../components/shared/LocationPicker";
import { CapacityField, Field, INPUT_CLASS, PaidFields } from "../../components/shared/appComponents";
import { FormStepCard, FormStepSection, StepNumber } from "../../components/shared/FormStepSection";
import { QuickDayChips } from "../../components/shared/QuickDayChips";
import { useAppData } from "../panel/appDataStore";
import { useAttendanceRules } from "../../hooks/useAttendanceRules";
import { ScenePicker } from "../scenes/ScenePicker";
import { AttendancePointsPicker } from "./components/AttendancePointsPicker";
import { parseCapacity, parsePayment } from "../../utils/appHelpers";
import { TERM_PAYMENT_PREFILL_HINT } from "./termDraft";
import { viewPath } from "../../routing/paths";

const TITLE = "Dodaj termin zajęć";

/** `/add/term`: a new term in one of the user's groups, in six numbered
 * cards (scene, group, when, where, places/entry/points, description and
 * needed items). The form state and the save (which then goes to
 * "Spotkania") live in AppDataContext. */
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

  // "Potrzebne rzeczy" is optional — collapsed behind a small button until
  // the organizer actually wants to add one (same pattern as TermEditForm).
  const [addingNeeded, setAddingNeeded] = useState(false);
  const termGroup = myGroups.find((g) => g.id === termGroupId) ?? null;
  const { data: attendanceRules } = useAttendanceRules();
  const lowestLevel = attendanceRules?.levels[0] ?? null;
  const prefilledPayment = termGroup?.default_price != null || termGroup?.default_payment_url != null;
  // `termDate` is `YYYY-MM-DDTHH:mm`, typed in two fields; either half may still be empty.
  const [termDay = "", termTime = ""] = termDate.split("T");
  const missing =
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(termDate) ||
    !termGroupId ||
    !termLocationId ||
    parseCapacity(termCapacity) === undefined ||
    parsePayment(termPrice, termPaymentUrl) === undefined;

  // Entered by URL (not from a "Dodaj termin" button): start on the first group.
  useEffect(() => {
    if (!termGroupId && myGroups.length > 0) selectTermGroup(myGroups[0].id);
  }, [termGroupId, myGroups, selectTermGroup]);

  // Preselect the lowest allowed level once the rules are known.
  useEffect(() => {
    if (termAttendancePoints === null && lowestLevel !== null) setTermAttendancePoints(lowestLevel);
  }, [termAttendancePoints, lowestLevel, setTermAttendancePoints]);

  return (
    <section aria-label={TITLE}>
      {myGroups.length === 0 ? (
        <div className="rounded-[22px] border border-line bg-paper p-5 text-sm text-ink-soft">
          <p>Termin dodasz w swojej grupie — najpierw ją załóż.</p>
          <Link
            to={viewPath("groups/new")}
            className="mt-3 inline-block rounded-full bg-primary px-4 py-2 text-sm font-extrabold text-on-primary"
          >
            Załóż grupę
          </Link>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-180 flex-col gap-4">
          <FormStepCard>
            <ScenePicker
              variant="term"
              value={termSceneTemplateId}
              onChange={setTermSceneTemplateId}
              idPrefix="add-term"
              group={termGroup}
              titlePrefix={<StepNumber step={1} />}
            />
          </FormStepCard>

          <FormStepSection step={2} title="Dla której grupy?" headingId="add-term-step-group">
            <div role="radiogroup" aria-label="Grupa" className="flex flex-col gap-2">
              {myGroups.map((g) => {
                const on = g.id === termGroupId;
                return (
                  <label
                    key={g.id}
                    className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-[18px] px-3.5 py-2.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring ${
                      on ? "border-2 border-primary bg-primary-soft" : "border-[1.5px] border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <input
                      type="radio"
                      name="add-term-group"
                      value={g.id}
                      checked={on}
                      onChange={() => selectTermGroup(g.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="flex size-10.5 shrink-0 items-center justify-center rounded-[14px] bg-primary font-extrabold text-on-primary"
                    >
                      {g.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold wrap-break-word text-ink">{g.name}</span>
                      {g.default_location && (
                        <span className="block truncate text-[12.5px] text-ink-soft">📍 {g.default_location.label}</span>
                      )}
                    </span>
                    {on && (
                      <span
                        aria-hidden="true"
                        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-extrabold text-on-primary"
                      >
                        ✓
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </FormStepSection>

          <FormStepSection step={3} title="Kiedy?" headingId="add-term-step-when">
            <QuickDayChips value={termDay} onPick={(day) => setTermDate(`${day}T${termTime}`)} />
            <div className="grid grid-cols-[1.4fr_1fr] gap-2.5">
              <Field label="Data" htmlFor="add-term-date">
                <input
                  id="add-term-date"
                  type="date"
                  value={termDay}
                  onChange={(e) => setTermDate(`${e.target.value}T${termTime}`)}
                  className={`${INPUT_CLASS} min-w-0`}
                />
              </Field>
              <Field label="Godzina" htmlFor="add-term-time">
                <input
                  id="add-term-time"
                  type="time"
                  value={termTime}
                  onChange={(e) => setTermDate(`${termDay}T${e.target.value}`)}
                  className={`${INPUT_CLASS} min-w-0`}
                />
              </Field>
            </div>
          </FormStepSection>

          <FormStepSection step={4} title="Gdzie?" headingId="add-term-step-where">
            <Field label="Miejsce">
              <LocationPicker
                value={termLocationId}
                onChange={setTermLocationId}
                label="Miejsce"
                idPrefix="add-term-place"
                required
                fallbackLocation={termGroup?.default_location ?? null}
              />
            </Field>
          </FormStepSection>

          <FormStepSection step={5} title="Miejsca, wstęp i punkty" headingId="add-term-step-entry">
            {prefilledPayment && <p className="text-sm text-ink-soft">{TERM_PAYMENT_PREFILL_HINT}</p>}
            <CapacityField label="Ile miejsc" value={termCapacity} onChange={setTermCapacity} />
            <PaidFields
              priceLabel="Cena (zł)"
              value={{ price: termPrice, paymentUrl: termPaymentUrl }}
              onChange={({ price, paymentUrl }) => {
                setTermPrice(price);
                setTermPaymentUrl(paymentUrl);
              }}
            />
            {attendanceRules && (
              <AttendancePointsPicker
                allowedLevels={attendanceRules.levels}
                value={termAttendancePoints}
                onChange={setTermAttendancePoints}
                minPresent={attendanceRules.min_present}
              />
            )}
          </FormStepSection>

          <FormStepSection step={6} title="Opis i potrzebne rzeczy" optional headingId="add-term-step-extra">
            <Field label="Krótki opis">
              <input
                aria-label="Opis (opcjonalnie)"
                value={termDescription}
                onChange={(e) => setTermDescription(e.target.value)}
                placeholder="Np. Park Sołacki · wstęp wolny"
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Potrzebne rzeczy">
              {neededDraft.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {neededDraft.map((item, index) => {
                    const name = item.description ? `${item.name} — ${item.description}` : item.name;
                    return (
                      <li
                        key={index}
                        className="inline-flex min-h-9 items-center gap-2 rounded-full bg-accent-soft py-1 pr-1.5 pl-3 text-[13.5px] font-bold text-ink"
                      >
                        {name}
                        <button
                          type="button"
                          aria-label={`Usuń: ${name}`}
                          onClick={() => removeDraftNeededItem(index)}
                          className="flex size-6.5 items-center justify-center rounded-full bg-paper/70 text-[12px] hover:bg-paper"
                        >
                          ✕
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {addingNeeded ? (
                <div className="mt-1.5 flex flex-col gap-1.5">
                  <NeededItemQuickAddForm value={draftNeededItem} onChange={setDraftNeededItem} />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={addDraftNeededItem}
                      disabled={!draftNeededItem.name.trim()}
                      className="rounded-full border border-line px-3 py-1.5 text-xs font-bold text-ink-soft disabled:opacity-50"
                    >
                      Dodaj rzecz
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingNeeded(false)}
                      className="rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft hover:bg-cream"
                    >
                      Zwiń
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingNeeded(true)}
                  className="inline-flex min-h-9 items-center self-start rounded-full border-[1.5px] border-dashed border-line-strong bg-cream px-3.5 text-[13.5px] font-extrabold text-primary-fg hover:border-primary"
                >
                  + Dodaj potrzebną rzecz
                </button>
              )}
            </Field>
          </FormStepSection>

          <div>
            {addTermError && (
              <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
                {addTermError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleAddTerm()}
              disabled={busy || missing}
              aria-describedby={missing ? "add-term-missing" : undefined}
              className="min-h-14 w-full rounded-full bg-mint px-5 text-[17px] font-extrabold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60"
            >
              Dodaj termin
            </button>
            {missing && (
              <p id="add-term-missing" className="mt-2.5 px-2 text-center text-[12.5px] leading-snug text-ink-soft">
                Wybierz grupę, datę, godzinę i miejsce, aby dodać termin.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
