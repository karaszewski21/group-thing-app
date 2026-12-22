import type { GroupVisibility } from "../../api/groups";
import { CapacityField, Field, INPUT_CLASS, PaidFields } from "../../components/shared/appComponents";
import { LocationPicker, type FallbackLocation } from "../../components/shared/LocationPicker";
import { ScenePicker, type SceneSource } from "../scenes/ScenePicker";

const DESCRIPTION_MAX = 500;
const DESCRIPTION_HINT = "Widoczny na stronie terminów grupy i w wyszukiwarce. Bez linków i danych kontaktowych.";
const DESCRIPTION_ERROR = `Opis może mieć najwyżej ${DESCRIPTION_MAX} znaków.`;

/** Code points after trim, as the server counts them (an emoji is one). */
function descriptionLength(description: string): number {
  return [...description.trim()].length;
}

// eslint-disable-next-line react-refresh/only-export-components -- the hosts and AppDataContext share the form's own rule
export function isDescriptionTooLong(description: string): boolean {
  return descriptionLength(description) > DESCRIPTION_MAX;
}

/** The request value: trimmed, a blank description is `null`. */
// eslint-disable-next-line react-refresh/only-export-components -- the hosts and AppDataContext share the form's own rule
export function descriptionRequestValue(description: string): string | null {
  return description.trim() || null;
}

const PLACE_LABEL = "Stałe miejsce spotkań (opcjonalnie)";
const CAPACITY_LABEL = "Ile miejsc (opcjonalnie)";

export interface GroupFormValue {
  name: string;
  visibility: GroupVisibility;
  /** Raw textarea text; `descriptionRequestValue` turns it into the request value. */
  description: string;
  defaultLocationId: string | null;
  /** Raw input text; `parseCapacity` turns it into the request value. */
  defaultCapacity: string;
  /** Raw input texts; `parsePayment` turns them into the request values. */
  defaultPrice: string;
  defaultPaymentUrl: string;
  /** The picked scene template; `null` = the admin default. Sent by the edit form only. */
  sceneTemplateId: string | null;
}

interface GroupFormFieldsProps {
  value: GroupFormValue;
  onChange: (next: GroupFormValue) => void;
  idPrefix: string;
  fallbackLocation?: FallbackLocation | null;
  /** The saved group being edited: shows "Scena spotkań" (the edit form only). */
  savedScene?: SceneSource;
}

/** The group fields shared by the add and edit group pages, always in one
 * order: name, description, (scene), visibility, place, capacity, price,
 * payment link. */
export function GroupFormFields({ value, onChange, idPrefix, fallbackLocation, savedScene }: GroupFormFieldsProps) {
  function set(patch: Partial<GroupFormValue>) {
    onChange({ ...value, ...patch });
  }
  return (
    <div className="grid grid-cols-1 gap-3">
      <GroupTextFields
        name={value.name}
        description={value.description}
        onName={(name) => set({ name })}
        onDescription={(description) => set({ description })}
        idPrefix={idPrefix}
      />
      {savedScene && (
        <ScenePicker
          variant="group"
          value={value.sceneTemplateId}
          onChange={(sceneTemplateId) => set({ sceneTemplateId })}
          idPrefix={idPrefix}
          saved={savedScene}
        />
      )}
      <Field label="Widoczność grupy">
        <select
          aria-label="Widoczność grupy"
          value={value.visibility}
          onChange={(e) => set({ visibility: e.target.value as GroupVisibility })}
          className={INPUT_CLASS}
        >
          <option value="PUBLIC">Publiczna</option>
          <option value="PRIVATE">Prywatna — (dostęp z kodem)</option>
        </select>
      </Field>
      <Field label={PLACE_LABEL}>
        <LocationPicker
          value={value.defaultLocationId}
          onChange={(defaultLocationId) => set({ defaultLocationId })}
          label={PLACE_LABEL}
          noneLabel="Brak stałego miejsca"
          idPrefix={`${idPrefix}-place`}
          fallbackLocation={fallbackLocation}
        />
      </Field>
      <CapacityField
        label={CAPACITY_LABEL}
        value={value.defaultCapacity}
        onChange={(defaultCapacity) => set({ defaultCapacity })}
      />
      <PaidFields
        priceLabel="Cena domyślna (zł)"
        value={{ price: value.defaultPrice, paymentUrl: value.defaultPaymentUrl }}
        onChange={({ price, paymentUrl }) => set({ defaultPrice: price, defaultPaymentUrl: paymentUrl })}
        paymentUrlHint="Bez linku uczestnicy płacą na miejscu."
      />
    </div>
  );
}

/** The group's name and description with its character count. */
export function GroupTextFields({
  name,
  description,
  onName,
  onDescription,
  idPrefix,
}: {
  name: string;
  description: string;
  onName: (name: string) => void;
  onDescription: (description: string) => void;
  idPrefix: string;
}) {
  const descriptionId = `${idPrefix}-description`;
  const countId = `${descriptionId}-count`;
  const hintId = `${descriptionId}-hint`;
  const errorId = `${descriptionId}-error`;
  const descriptionInvalid = isDescriptionTooLong(description);

  return (
    <>
      <Field label="Nazwa grupy">
        <input
          aria-label="Nazwa grupy"
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="np. Nutki dla starszaków"
          className={INPUT_CLASS}
        />
      </Field>
      <Field label="Opis" htmlFor={descriptionId}>
        <textarea
          id={descriptionId}
          value={description}
          onChange={(e) => onDescription(e.target.value)}
          rows={4}
          aria-invalid={descriptionInvalid || undefined}
          aria-describedby={descriptionInvalid ? `${countId} ${errorId}` : `${countId} ${hintId}`}
          className={`${INPUT_CLASS} resize-y aria-[invalid=true]:border-danger`}
        />
        <p id={countId} className={`text-right text-[12px] ${descriptionInvalid ? "font-extrabold text-danger" : "text-ink-soft"}`}>
          {descriptionLength(description)} / {DESCRIPTION_MAX}
        </p>
        {descriptionInvalid ? (
          <p id={errorId} role="alert" className="text-[12.5px] font-semibold text-danger">
            {DESCRIPTION_ERROR}
          </p>
        ) : (
          <p id={hintId} className="text-[12.5px] text-ink-soft">
            {DESCRIPTION_HINT}
          </p>
        )}
      </Field>
    </>
  );
}
