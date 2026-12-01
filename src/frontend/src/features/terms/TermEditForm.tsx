import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  createNeededItem,
  deleteNeededItem,
  updateNeededItem,
  updateTerm,
  type NeededItemResponse,
  type TermResponse,
  type UpdateNeededItemRequest,
  type UpdateTermRequest,
} from "../../api/terms";
import { serverMessageOr } from "../../api/problem";
import { CapacityField, Field, INPUT_CLASS, PaidFields } from "../../components/shared/appComponents";
import { parseCapacity, parsePayment } from "../../utils/appHelpers";
import { LocationPicker } from "../../components/shared/LocationPicker";
import { TERM_ATTENDANCE_KEY, useTermAttendance } from "../../hooks/useTermAttendance";
import { CustomSceneSummary } from "../scenes/CustomSceneSummary";
import { SceneCustomizeControls } from "../scenes/SceneCustomizeControls";
import { ScenePicker, type SceneSource } from "../scenes/ScenePicker";
import { AttendancePointsPicker } from "./components/AttendancePointsPicker";
import { SAVED_SCENE_PICK, toLocalInput, type ScenePick, type TermEditDraft } from "./termDraft";

/** The "Edytuj termin" form shown on `/terms/:termId/edit` (`TermEditView`).
 * The term fields live in the host's draft (AppDataContext `termEdit`), so the
 * place picker's trip to /places/new keeps them; "Zapisz" sends only what
 * differs from `term`. `term`/`neededItems` come as props from the host, which
 * passes fresh values after each `load({ silent: true })` — so every
 * needed-item mutation calls `onChanged()`. Needed-item sub-CRUD is non-optimistic (await, then
 * refresh); a rejected delete keeps the row and shows an inline message. A
 * needed item is a plain name plus an optional refinement. */

const inputClass = `${INPUT_CLASS} w-full`;
const rowInputClass =
  "w-full min-w-0 rounded-lg border-[1.5px] border-line bg-cream px-2.5 py-2 text-[12.5px] text-ink";
const rowSaveBtn =
  "flex-none rounded-[9px] bg-mint px-3 py-1.5 text-[11.5px] font-extrabold text-white disabled:opacity-60";
const rowCancelBtn =
  "flex-none rounded-[9px] border border-line px-2.5 py-1.5 text-[11.5px] font-extrabold text-ink-soft";
const rowIconBtn =
  "flex-none rounded-[9px] px-2.5 py-1.5 text-[11.5px] font-extrabold text-ink-soft transition-colors hover:bg-cream hover:text-ink";

interface NeededItemDraft {
  name: string;
  description: string;
}

const EMPTY_DRAFT: NeededItemDraft = { name: "", description: "" };

interface TermEditFormProps {
  term: TermResponse;
  draft: TermEditDraft;
  onDraftChange: (draft: TermEditDraft) => void;
  neededItems: NeededItemResponse[];
  /** The term's group, which names the scene picker's "Jak w grupie" option. */
  group?: SceneSource | null;
  /** `() => void load({ silent: true })` on the host — refreshes the props. */
  onChanged: () => void;
  /** After "Zapisz" or "Anuluj" — `saved` is false when nothing was saved. */
  onDone: (saved: boolean) => void;
}

const GROUP_PICK: ScenePick = { kind: "group" };
const COPY_ON_WRITE_NOTE =
  "Pierwsza zmiana skopiuje scenę grupy do terminu: układ, tło z przyciemnieniem i awatar. Potem termin zmienia się niezależnie.";

interface TermSceneSectionProps {
  term: TermResponse;
  group: SceneSource | null;
  pick: ScenePick;
  onPick: (pick: ScenePick) => void;
}

/** „Wygląd spotkania” of "Edytuj termin": „Jak w grupie”, a customized term
 * as „Ten termin”, the templates, „Dostosuj” (while a `scene.editor` plugin
 * is enabled) and „Przywróć szablon”. While `pick` is `saved` the picker
 * shows the refreshed saved scene, so the editor's changes and a restore
 * show here without becoming a pick. „Jak w grupie” on a customized term and
 * a template change on its own layout ask first and are sent with "Zapisz";
 * a restore asks and is saved at once. Closing the editor drops an unsaved
 * pick, so „Zapisz” never undoes the editor's changes. */
function TermSceneSection({ term, group, pick, onPick }: TermSceneSectionProps) {
  const value = pick.kind === "template" ? pick.id : pick.kind === "group" ? null : term.scene_template_id;

  return (
    <SceneCustomizeControls
      target="term"
      id={term.id}
      editorTitle=""
      inheritsUntilLoaded={term.scene_template_id === null}
      inheritedCustomizeLabel="🎨 Dostosuj dla tego terminu"
      customizeLabel="🎨 Dostosuj scenę"
      inheritedNote={COPY_ON_WRITE_NOTE}
      onEditorClosed={() => onPick(SAVED_SCENE_PICK)}
    >
      {({ customScene, actions, replacesOwnLayout, confirmTemplate, confirmChange }) => {
        const customized = customScene !== null;

        function change(id: string | null) {
          if (id === null) {
            if (pick.kind === "group") return;
            // A term without its own scene already is as in the group: nothing to send.
            if (customized) {
              confirmChange({
                title: "Wrócić do sceny grupy?",
                body: "Ten termin straci własny układ miejsc, własne tło i własny awatar sceny. Obrazy zostaną usunięte.",
                confirmLabel: "Jak w grupie",
                fallbackError: "Nie udało się wybrać sceny grupy.",
                apply: () => onPick(GROUP_PICK),
              });
            } else {
              onPick(term.scene_template_id === null ? SAVED_SCENE_PICK : GROUP_PICK);
            }
            return;
          }
          if (!customized && id === term.scene_template_id) onPick(SAVED_SCENE_PICK);
          // Asked once: after a confirmed change the own layout is already given up.
          else if (pick.kind === "saved" && replacesOwnLayout) confirmTemplate(id, () => onPick({ kind: "template", id }));
          else onPick({ kind: "template", id });
        }

        return (
          <ScenePicker
            variant="term"
            value={value}
            onChange={change}
            idPrefix={`edit-term-${term.id}`}
            saved={term}
            group={group}
            editing
            customOption={
              customScene
                ? {
                    content: <CustomSceneSummary scene={customScene} target="term" />,
                    checked: pick.kind === "saved",
                    onSelect: () => onPick(SAVED_SCENE_PICK),
                  }
                : undefined
            }
            actions={actions}
          />
        );
      }}
    </SceneCustomizeControls>
  );
}

function NeededItemFields({
  value,
  onChange,
  namePrefix,
}: {
  value: NeededItemDraft;
  onChange: (v: NeededItemDraft) => void;
  namePrefix: string;
}) {
  return (
    <>
      <input
        aria-label={`Nazwa ${namePrefix}`}
        value={value.name}
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        placeholder="np. Termos"
        className={rowInputClass}
      />
      <input
        aria-label={`Doprecyzowanie ${namePrefix}`}
        value={value.description}
        onChange={(e) => onChange({ ...value, description: e.target.value })}
        placeholder="Doprecyzowanie (opcjonalnie)"
        className={rowInputClass}
      />
    </>
  );
}

export function TermEditForm({ term, draft, onDraftChange, neededItems, group = null, onChanged, onDone }: TermEditFormProps) {
  const { occursOn, description, locationId } = draft;
  const capacity = parseCapacity(draft.capacity);
  const payment = parsePayment(draft.price, draft.paymentUrl);
  const invalid = !locationId || capacity === undefined || payment === undefined;
  const set = (patch: Partial<TermEditDraft>) => onDraftChange({ ...draft, ...patch });
  const queryClient = useQueryClient();
  const { attendance } = useTermAttendance(term.group_id, term.id);
  const attendancePoints = draft.attendancePoints ?? attendance?.attendance_points ?? null;
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editing, setEditing] = useState<({ id: string } & NeededItemDraft) | null>(null);
  const [adding, setAdding] = useState(false);
  const [newDraft, setNewDraft] = useState<NeededItemDraft>(EMPTY_DRAFT);
  const [itemsError, setItemsError] = useState<string | null>(null);

  async function saveTermFields() {
    if (capacity === undefined || !locationId || payment === undefined) return;
    const patch: UpdateTermRequest = {};
    if (occursOn && occursOn !== toLocalInput(term.occurs_on)) patch.occurs_on = occursOn;
    if (description !== (term.description ?? "")) patch.description = description;
    if (locationId !== (term.location?.id ?? null)) patch.location_id = locationId;
    if (capacity !== (term.capacity ?? null)) patch.capacity = capacity;
    // Both sides are canonical (decimal string, link as stored) or null, so an untouched form patches neither.
    if (payment.price !== term.price) patch.price = payment.price;
    if (payment.payment_url !== term.payment_url) patch.payment_url = payment.payment_url;
    if (attendance && attendancePoints !== null && attendancePoints !== attendance.attendance_points) {
      patch.attendance_points = attendancePoints;
    }
    // Only an explicit pick: the saved scene may have changed in the scene editor since the form opened.
    if (draft.scenePick.kind === "template") patch.scene_template_id = draft.scenePick.id;
    else if (draft.scenePick.kind === "group") patch.scene_template_id = null;
    if (Object.keys(patch).length === 0) {
      onDone(false);
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await updateTerm(term.id, patch);
    } catch (err) {
      setFormError(serverMessageOr(err, "Nie udało się zapisać zmian terminu — spróbuj ponownie"));
      setBusy(false);
      return;
    }
    if (patch.attendance_points !== undefined) {
      await queryClient.invalidateQueries({ queryKey: [TERM_ATTENDANCE_KEY] });
    }
    setBusy(false);
    onDraftChange({ ...draft, scenePick: SAVED_SCENE_PICK });
    onChanged();
    onDone(true);
  }

  function startEdit(item: NeededItemResponse) {
    setEditing({
      id: item.id,
      name: item.name,
      description: item.description ?? "",
    });
    setItemsError(null);
  }

  async function saveEdit() {
    if (!editing) return;
    const orig = neededItems.find((ni) => ni.id === editing.id);
    setBusy(true);
    setItemsError(null);
    try {
      const patch: UpdateNeededItemRequest = { description: editing.description.trim() };
      const name = editing.name.trim();
      if (name && name !== orig?.name) patch.name = name;
      await updateNeededItem(editing.id, patch);
      setEditing(null);
      onChanged();
    } catch (err) {
      setItemsError(serverMessageOr(err, "Nie udało się zapisać zmiany — spróbuj ponownie"));
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(id: string) {
    setBusy(true);
    setItemsError(null);
    try {
      await deleteNeededItem(id);
      onChanged();
    } catch {
      setItemsError("Nie udało się usunąć — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  async function addItem() {
    if (!newDraft.name.trim()) return;
    setBusy(true);
    setItemsError(null);
    try {
      await createNeededItem({
        term_id: term.id,
        name: newDraft.name.trim(),
        description: newDraft.description.trim() || undefined,
      });
      setAdding(false);
      setNewDraft(EMPTY_DRAFT);
      onChanged();
    } catch (err) {
      setItemsError(serverMessageOr(err, "Nie udało się dodać rzeczy — spróbuj ponownie"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-3">
        <Field label="Data i godzina">
          <input
            aria-label="Data i godzina"
            type="datetime-local"
            value={occursOn}
            onChange={(e) => set({ occursOn: e.target.value })}
            className={inputClass}
          />
        </Field>
        <Field label="Opis">
          <input
            aria-label="Opis"
            type="text"
            value={description}
            onChange={(e) => set({ description: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveTermFields();
            }}
            placeholder="17:00 · Park Sołacki · wstęp wolny"
            className={inputClass}
          />
        </Field>
        <Field label="Miejsce">
          <LocationPicker
            value={locationId}
            onChange={(id) => set({ locationId: id })}
            label="Miejsce"
            idPrefix={`edit-term-${term.id}-place`}
            required
            invalid={locationId === null}
            fallbackLocation={term.location}
          />
        </Field>
        <CapacityField
          label="Ile miejsc"
          value={draft.capacity}
          onChange={(text) => set({ capacity: text })}
          inputClassName={`${inputClass} w-28`}
        />
        <PaidFields
          priceLabel="Cena (zł)"
          value={{ price: draft.price, paymentUrl: draft.paymentUrl }}
          onChange={({ price, paymentUrl }) => set({ price, paymentUrl })}
        />
        {attendance && (
          <AttendancePointsPicker
            allowedLevels={attendance.allowed_levels}
            currentLevel={attendance.attendance_points}
            value={attendancePoints}
            onChange={(level) => set({ attendancePoints: level })}
            minPresent={attendance.min_present}
            closed={attendance.state === "CLOSED"}
          />
        )}
        <TermSceneSection term={term} group={group} pick={draft.scenePick} onPick={(scenePick) => set({ scenePick })} />
      </div>
      {formError && (
        <p role="alert" className="mt-2 text-[12.5px] font-semibold text-danger">
          {formError}
        </p>
      )}
      <button
        type="button"
        onClick={() => void saveTermFields()}
        disabled={busy || invalid}
        className="mt-3 w-full rounded-[13px] bg-mint px-5 py-3 text-[13.5px] font-extrabold text-white disabled:opacity-60"
      >
        Zapisz
      </button>
      <button
        type="button"
        onClick={() => onDone(false)}
        disabled={busy}
        className="mt-2 w-full rounded-[13px] border-[1.5px] border-line px-5 py-3 text-[13.5px] font-extrabold text-ink-soft disabled:opacity-60"
      >
        Anuluj
      </button>

      <h4 className="mb-1.5 mt-6 text-sm font-semibold text-ink">Potrzebne rzeczy</h4>
      {neededItems.length > 0 && (
        <ul className="flex flex-col">
          {neededItems.map((ni) => (
            <li
              key={ni.id}
              className="flex flex-wrap items-center gap-1.5 border-t border-line/60 py-2 text-[12.5px] first:border-t-0"
            >
              {editing?.id === ni.id ? (
                <div className="flex w-full flex-col gap-1.5">
                  <NeededItemFields
                    value={editing}
                    onChange={(v) => setEditing((s) => (s ? { ...s, ...v } : s))}
                    namePrefix="rzeczy"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void saveEdit()}
                      disabled={busy}
                      className={rowSaveBtn}
                    >
                      Zapisz
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className={rowCancelBtn}>
                      Anuluj
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <span className="min-w-0 flex-1 text-ink-soft">
                    {ni.name}
                    {ni.description ? ` — ${ni.description}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEdit(ni)}
                    aria-label="Edytuj potrzebną rzecz"
                    className={rowIconBtn}
                  >
                    Edytuj
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeItem(ni.id)}
                    aria-label="Usuń potrzebną rzecz"
                    className="flex-none rounded-[9px] px-2.5 py-1.5 text-[11.5px] font-extrabold text-danger transition-colors hover:bg-danger-soft"
                  >
                    Usuń
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="mt-2 flex w-full flex-col gap-1.5">
          <NeededItemFields
            value={newDraft}
            onChange={setNewDraft}
            namePrefix="nowej rzeczy"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void addItem()}
              disabled={busy || !newDraft.name.trim()}
              className={rowSaveBtn}
            >
              Dodaj
            </button>
            <button type="button" onClick={() => setAdding(false)} className={rowCancelBtn}>
              Anuluj
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setNewDraft(EMPTY_DRAFT);
            setItemsError(null);
          }}
          aria-label="Dodaj potrzebną rzecz"
          className="mt-2 rounded-[9px] px-1.5 py-1 text-[12px] font-bold text-ink-soft transition-colors hover:bg-cream hover:text-ink"
        >
          + Dodaj potrzebną rzecz
        </button>
      )}

      {itemsError && (
        <p role="alert" className="mt-2 text-[12.5px] font-semibold text-danger">
          {itemsError}
        </p>
      )}
    </>
  );
}
