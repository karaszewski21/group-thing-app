import { useEffect, useRef, useState, type FormEvent } from "react";
import { Field, INPUT_CLASS } from "../../components/shared/appComponents";
import { FormStepSection } from "../../components/shared/FormStepSection";
import { LocationPicker } from "../../components/shared/LocationPicker";
import { PhotoGalleryField } from "../../components/shared/PhotoGalleryField";
import { QuickDayChips } from "../../components/shared/QuickDayChips";
import dayjs from "../../utils/dayjs";
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_NAME_MAX,
  bannerFileError,
  charCount,
  validateEventDraft,
  type EventDraft,
  type EventDraftErrors,
} from "./eventDraft";

const ERROR_CLASS = "text-[12.5px] font-semibold text-danger";
const SUBMIT_HINT_ID = "event-submit-hint";

/** Wires an input to its inline error: `aria-invalid` plus `aria-describedby`. */
function errorProps(message: string | undefined, errorId: string) {
  return message ? { "aria-invalid": true, "aria-describedby": errorId } : {};
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className={ERROR_CLASS}>
      {message}
    </p>
  );
}

interface EventFormProps {
  draft: EventDraft;
  onDraftChange: (draft: EventDraft) => void;
  /** The optional banner picker; left out on the edit page. */
  banner?: { value: File | null; onChange: (file: File | null) => void };
  /** An edited event's `starts_at`, kept valid even once it has passed. */
  savedStart?: string;
  placeIdPrefix: string;
  submitLabel: string;
  /** Errors of untouched fields too — set by a submit attempt. */
  showErrors: boolean;
  onInvalidSubmit: () => void;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
}

/** The event fields shared by `/add/event` and `/events/:id/edit`, in four
 * numbered sections and the save button; inline errors show once a field is
 * touched or a submit was attempted. */
export function EventForm({
  draft,
  onDraftChange,
  banner,
  savedStart,
  placeIdPrefix,
  submitLabel,
  showErrors,
  onInvalidSubmit,
  busy,
  error,
  onSubmit,
}: EventFormProps) {
  const [touched, setTouched] = useState<Partial<Record<keyof EventDraftErrors, boolean>>>({});
  const errorRef = useRef<HTMLParagraphElement>(null);
  const now = dayjs();
  const today = now.format("YYYY-MM-DD");
  const errors = validateEventDraft(draft, now, savedStart);
  const invalid = Object.keys(errors).length > 0;
  const bannerUrl = useBannerPreview(banner?.value ?? null);
  const visible = (field: keyof EventDraftErrors) => (showErrors || touched[field] ? errors[field] : undefined);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function set<K extends keyof EventDraft>(key: K, value: EventDraft[K]) {
    onDraftChange({ ...draft, [key]: value });
  }

  function touch(field: keyof EventDraftErrors) {
    setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (invalid) {
      onInvalidSubmit();
      return;
    }
    onSubmit();
  }

  const nameError = visible("name");
  const startError = visible("start");
  const endError = visible("end");
  const descriptionError = visible("description");
  const locationError = visible("location");

  return (
    <form noValidate onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <FormStepSection step={1} headingId="event-form-step-1" title="Co to za wydarzenie?">
            {banner && <BannerField preview={bannerUrl} onChange={banner.onChange} disabled={busy} />}
            <Field label="Nazwa" required htmlFor="event-name">
              <input
                id="event-name"
                value={draft.name}
                maxLength={EVENT_NAME_MAX}
                placeholder="Np. Piknik w parku"
                {...errorProps(nameError, "event-name-error")}
                onChange={(e) => set("name", e.target.value)}
                onBlur={() => touch("name")}
                className={INPUT_CLASS}
              />
              <FieldError id="event-name-error" message={nameError} />
            </Field>
          </FormStepSection>

          <FormStepSection step={2} headingId="event-form-step-2" title="Kiedy?">
            <QuickDayChips value={draft.date} onPick={(date) => set("date", date)} />
            <Field label="Data" required htmlFor="event-date">
              <input
                id="event-date"
                type="date"
                aria-label="Data początku"
                min={savedStart && savedStart.slice(0, 10) < today ? undefined : today}
                value={draft.date}
                {...errorProps(startError, "event-start-error")}
                onChange={(e) => set("date", e.target.value)}
                onBlur={() => {
                  if (draft.startTime !== "") touch("start");
                }}
                className={`${INPUT_CLASS} min-w-0`}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Od" required htmlFor="event-start-time">
                <input
                  id="event-start-time"
                  type="time"
                  aria-label="Godzina początku"
                  value={draft.startTime}
                  {...errorProps(startError, "event-start-error")}
                  onChange={(e) => set("startTime", e.target.value)}
                  onBlur={() => touch("start")}
                  className={`${INPUT_CLASS} min-w-0`}
                />
              </Field>
              <Field label="Do (opcjonalnie)" htmlFor="event-end">
                <input
                  id="event-end"
                  type="time"
                  aria-label="Godzina końca (opcjonalnie)"
                  value={draft.endTime}
                  {...errorProps(endError, "event-end-error")}
                  onChange={(e) => set("endTime", e.target.value)}
                  onBlur={() => touch("end")}
                  className={`${INPUT_CLASS} min-w-0`}
                />
              </Field>
            </div>
            <FieldError id="event-start-error" message={startError} />
            <FieldError id="event-end-error" message={endError} />
          </FormStepSection>

          <FormStepSection step={3} headingId="event-form-step-3" title="Gdzie?">
            {/* The picker names itself through its aria-label; the Field label is visible copy. */}
            <Field label="Miejsce" required labelId={`${placeIdPrefix}-label`}>
              <LocationPicker
                value={draft.locationId}
                onChange={(id) => {
                  touch("location");
                  set("locationId", id);
                }}
                label="Miejsce"
                idPrefix={placeIdPrefix}
                required
                invalid={locationError !== undefined}
                errorText={locationError}
              />
            </Field>
          </FormStepSection>

          <FormStepSection step={4} headingId="event-form-step-4" title="Opis" optional>
            <Field label="Opis" htmlFor="event-description">
              <textarea
                id="event-description"
                rows={4}
                value={draft.description}
                maxLength={EVENT_DESCRIPTION_MAX}
                placeholder="Co planujecie, co warto zabrać"
                aria-invalid={descriptionError ? true : undefined}
                aria-describedby={
                  descriptionError ? "event-description-counter event-description-error" : "event-description-counter"
                }
                onChange={(e) => set("description", e.target.value)}
                onBlur={() => touch("description")}
                className={INPUT_CLASS}
              />
              <p id="event-description-counter" className="text-right text-[11.5px] text-ink-soft">
                {charCount(draft.description)} / {EVENT_DESCRIPTION_MAX}
              </p>
              <FieldError id="event-description-error" message={descriptionError} />
            </Field>
          </FormStepSection>
        </div>

        <div>
          {error && (
            <p
              ref={errorRef}
              role="alert"
              tabIndex={-1}
              className="mb-3 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger"
            >
              {error}
            </p>
          )}
          {/* Invalid input keeps the button focusable (aria-disabled) so the hint reaches
              keyboard and screen-reader users; only a running save disables it natively. */}
          <button
            type="submit"
            disabled={busy}
            aria-disabled={!busy && invalid ? true : undefined}
            aria-describedby={invalid ? SUBMIT_HINT_ID : undefined}
            className="min-h-14 w-full rounded-full bg-mint px-5 text-[17px] font-extrabold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          >
            {busy ? "Zapisywanie…" : submitLabel}
          </button>
          {invalid && (
            <p id={SUBMIT_HINT_ID} className="mt-2.5 px-2 text-center text-[12.5px] leading-snug text-ink-soft">
              Uzupełnij nazwę, datę, godzinę początku i miejsce, aby zapisać.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

/** A local preview of the picked banner. The object URL is created in the effect,
 * so a re-run effect (remount, StrictMode) never reuses a URL its cleanup revoked. */
function useBannerPreview(file: File | null): string | null {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is an external resource this effect owns
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview && preview.file === file ? preview.url : null;
}

/** Optional banner in the shared photo slider (a single wide photo). An
 * invalid file is refused here and the previous choice is kept. */
function BannerField({
  preview,
  onChange,
  disabled,
}: {
  preview: string | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);

  function pick([file]: File[]) {
    if (!file) return;
    const invalid = bannerFileError(file);
    setError(invalid);
    if (!invalid) onChange(file);
  }

  return (
    <section aria-labelledby="event-banner-heading" className="flex flex-col gap-1.5">
      <PhotoGalleryField
        photos={preview ? [{ id: preview, src: preview }] : []}
        max={1}
        disabled={disabled}
        onFiles={pick}
        onRemove={() => {
          setError(null);
          onChange(null);
        }}
        noun="baner"
        addLabel="Dodaj baner"
        variant="create"
      />
      <p className="text-[11.5px] text-ink-soft">JPG, PNG lub WebP, do 5 MB</p>
      {error && (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      )}
    </section>
  );
}
