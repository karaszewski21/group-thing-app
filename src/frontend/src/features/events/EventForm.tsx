import { useEffect, useState, type FormEvent } from "react";
import { DayTiles, TimeBox } from "../../components/shared/DayTiles";
import { FormCard, FormSubmitBar } from "../../components/shared/FormScreen";
import { PlaceField } from "../../components/shared/PlaceField";
import { useMyLocations } from "../../hooks/useMyLocations";
import dayjs from "../../utils/dayjs";
import {
  BANNER_TYPES,
  EVENT_DESCRIPTION_MAX,
  EVENT_NAME_MAX,
  bannerFileError,
  charCount,
  validateEventDraft,
  type EventDraft,
  type EventDraftErrors,
} from "./eventDraft";

const ERROR_CLASS = "text-[12.5px] font-semibold text-danger";
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
/** The description counter shows only this close to the limit. */
const COUNTER_FROM = EVENT_DESCRIPTION_MAX - 200;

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

/** Joins Polish list words: „nazwy”, „nazwy i dnia”, „nazwy, dnia i miejsca”. */
function joinPl(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} i ${words[words.length - 1]}`;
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

/** The event fields shared by `/add/event` and `/events/:id/edit`, as the
 * cards of a `FormScreen` — „Co to za wydarzenie?”, „Kiedy?”, „Gdzie?” and
 * the optional „Na stronie wydarzenia” — and the stuck submit bar; inline
 * errors show once a field is touched or a submit was attempted. */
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
  const [endOpen, setEndOpen] = useState(draft.endTime !== "");
  const { data: places } = useMyLocations();
  const now = dayjs();
  const today = now.format("YYYY-MM-DD");
  const errors = validateEventDraft(draft, now, savedStart);
  const invalid = Object.keys(errors).length > 0;
  const visible = (field: keyof EventDraftErrors) => (showErrors || touched[field] ? errors[field] : undefined);
  const showEnd = endOpen || draft.endTime !== "";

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
  const descriptionLength = charCount(draft.description);

  const missing = [
    draft.name.trim() === "" && "nazwy",
    draft.date === "" && "dnia",
    draft.startTime === "" && "godziny",
    draft.locationId === null && "miejsca",
  ].filter((word): word is string => typeof word === "string");
  const day = draft.date ? dayjs(draft.date).format("ddd D MMM").replace(".", "") : "";
  const hours = draft.endTime ? `${draft.startTime}–${draft.endTime}` : draft.startTime;
  const placeLabel = places.find((l) => l.id === draft.locationId)?.label;
  const summary = !invalid
    ? [day.charAt(0).toUpperCase() + day.slice(1), hours, placeLabel].filter(Boolean).join(" · ")
    : missing.length > 0
      ? `Brakuje: ${joinPl(missing)}`
      : "Popraw zaznaczone pola";

  return (
    <form noValidate onSubmit={submit} className="contents">
      <FormCard title="Co to za wydarzenie?" headingId="event-form-what">
        <input
          id="event-name"
          aria-label="Nazwa"
          value={draft.name}
          maxLength={EVENT_NAME_MAX}
          placeholder="Np. Piknik w parku"
          {...errorProps(nameError, "event-name-error")}
          onChange={(e) => set("name", e.target.value)}
          onBlur={() => touch("name")}
          className={`min-h-13 rounded-2xl border-[1.5px] bg-cream px-3.5 text-[17px] font-bold text-ink ${nameError ? "border-danger" : "border-line"}`}
        />
        <FieldError id="event-name-error" message={nameError} />
      </FormCard>

      <FormCard title="Kiedy?" headingId="event-form-when">
        <DayTiles
          idPrefix={placeIdPrefix}
          value={draft.date}
          onChange={(date) => set("date", date)}
          min={savedStart && savedStart.slice(0, 10) < today ? undefined : today}
          invalid={startError !== undefined}
          describedBy={startError ? "event-start-error" : undefined}
          onBlur={() => {
            if (draft.startTime !== "") touch("start");
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <TimeBox
            id="event-start-time"
            label="Od"
            ariaLabel="Godzina początku"
            value={draft.startTime}
            onChange={(time) => set("startTime", time)}
            invalid={startError !== undefined}
            describedBy={startError ? "event-start-error" : undefined}
            onBlur={() => touch("start")}
          />
          {showEnd ? (
            <div className="relative">
              <TimeBox
                id="event-end"
                label="Do"
                ariaLabel="Godzina końca"
                value={draft.endTime}
                onChange={(time) => set("endTime", time)}
                invalid={endError !== undefined}
                describedBy={endError ? "event-end-error" : undefined}
                onBlur={() => touch("end")}
              />
              <button
                type="button"
                aria-label="Usuń godzinę końca"
                onClick={() => {
                  setEndOpen(false);
                  set("endTime", "");
                }}
                className={`absolute top-1 right-1 flex size-9 items-center justify-center rounded-full text-sm text-ink-soft hover:bg-paper ${FOCUS_RING}`}
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEndOpen(true)}
              className={`min-h-15 rounded-2xl border-[1.5px] border-dashed border-line-strong bg-paper text-[14.5px] font-extrabold text-primary-fg ${FOCUS_RING}`}
            >
              + Godzina końca
            </button>
          )}
        </div>
        <FieldError id="event-start-error" message={startError} />
        <FieldError id="event-end-error" message={endError} />
      </FormCard>

      <FormCard title="Gdzie?" headingId="event-form-where">
        <PlaceField
          value={draft.locationId}
          onChange={(id) => {
            touch("location");
            set("locationId", id);
          }}
          idPrefix={placeIdPrefix}
          invalid={locationError !== undefined}
          errorText={locationError}
        />
      </FormCard>

      <FormCard title="Na stronie wydarzenia" headingId="event-form-page" note="Wszystko tutaj jest opcjonalne.">
        {banner && <BannerRow value={banner.value} onChange={banner.onChange} disabled={busy} />}
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-extrabold text-ink">Opis</span>
          <textarea
            id="event-description"
            rows={4}
            value={draft.description}
            maxLength={EVENT_DESCRIPTION_MAX}
            placeholder="Co będzie się działo? Np. co zabrać, jak dojść."
            aria-invalid={descriptionError ? true : undefined}
            aria-describedby={descriptionError ? "event-description-error" : undefined}
            onChange={(e) => set("description", e.target.value)}
            onBlur={() => touch("description")}
            className={`rounded-2xl border-[1.5px] bg-cream px-3.5 py-3 text-base text-ink ${descriptionError ? "border-danger" : "border-line"}`}
          />
        </label>
        {descriptionLength >= COUNTER_FROM && (
          <p className="text-right text-[11.5px] text-ink-soft">
            {descriptionLength} / {EVENT_DESCRIPTION_MAX}
          </p>
        )}
        <FieldError id="event-description-error" message={descriptionError} />
      </FormCard>

      <FormSubmitBar
        label={submitLabel}
        busy={busy}
        ready={!invalid}
        summary={summary}
        error={error}
        summaryId="event-submit-summary"
      />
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

/** The optional banner in one row: „Dodaj baner”, or the picked photo with
 * „Zmień” and „Usuń”. An invalid file is refused and the previous choice kept. */
function BannerRow({
  value,
  onChange,
  disabled,
}: {
  value: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const preview = useBannerPreview(value);

  const fileInput = (
    <input
      type="file"
      accept={BANNER_TYPES}
      disabled={disabled}
      className="sr-only"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        const invalid = bannerFileError(file);
        setError(invalid);
        if (!invalid) onChange(file);
      }}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      {value ? (
        <div className="flex items-center gap-3">
          {preview ? (
            <img src={preview} alt="" className="h-12 w-21 flex-none rounded-xl object-cover" />
          ) : (
            <span aria-hidden="true" className="h-12 w-21 flex-none rounded-xl bg-line" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-bold text-ink-soft">Baner</span>
            <span className="block truncate text-[15px] font-extrabold text-ink">{value.name}</span>
          </span>
          <label
            className={`flex min-h-11 flex-none cursor-pointer items-center rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring`}
          >
            Zmień{" "}
            <span className="sr-only">baner</span>
            {fileInput}
          </label>
          <button
            type="button"
            aria-label="Usuń baner"
            disabled={disabled}
            onClick={() => {
              setError(null);
              onChange(null);
            }}
            className={`flex size-11 flex-none items-center justify-center rounded-full text-ink-soft hover:bg-danger-soft hover:text-danger ${FOCUS_RING}`}
          >
            ✕
          </button>
        </div>
      ) : (
        <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-[18px] border-[1.5px] border-dashed border-line-strong bg-cream px-3.5 py-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring">
          <span aria-hidden="true" className="flex h-12 w-21 flex-none items-center justify-center rounded-xl bg-line text-ink-soft">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <circle cx="9" cy="10" r="1.8" />
              <path d="M21 16l-5-5-8 8" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold text-primary-fg">Dodaj baner</span>
            <span className="block text-[13px] text-ink-soft">Zdjęcie na górze strony. JPG, PNG lub WebP, do 5 MB.</span>
          </span>
          {fileInput}
        </label>
      )}
      {error && (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      )}
    </div>
  );
}
