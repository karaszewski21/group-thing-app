import { useState, type ReactNode } from "react";
import type { ExchangeMode } from "../../api/groups";
import type { Locality } from "../../api/locations";
import type { WantCreateRequest, WantResponse, WantUpdateRequest } from "../../api/wants";
import { CategoryTreePicker } from "../../components/shared/CategoryTreePicker";
import { FormCard, FormScreen, FormSubmitBar } from "../../components/shared/FormScreen";
import { LocalityCombobox } from "../../components/shared/LocalityCombobox";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { RadiusChips } from "../../components/shared/RadiusChips";
import { SheetRow, SheetRowsCard } from "../../components/shared/SheetRows";
import { useLocality } from "../../hooks/useLocality";
import { useWants, WantWriteError } from "../../hooks/useWants";
import { Link, Navigate, useAppNavigate, useAppParams, useAppSearchParams } from "../../routing/navigation";
import { viewPath, wantPath } from "../../routing/paths";
import {
  NAME_MAX,
  NAME_MIN,
  NOTE_MAX,
  initialFromPrefill,
  initialFromWant,
  resolveWantFormView,
  searchBackPath,
  textLength,
} from "./wantFormViewState";
import { WantNotFound } from "./WantNotFound";

const NAME_HEADING_ID = "want-name-heading";
const NAME_TIP_ID = "want-name-tip";
const NAME_COUNT_ID = "want-name-count";
const NAME_ERROR_ID = "want-name-error";
const NOTE_HEADING_ID = "want-note-heading";
const NOTE_COUNT_ID = "want-note-count";
const NOTE_ERROR_ID = "want-note-error";
const CATEGORY_LABEL_ID = "want-category-label";
const SUMMARY_ID = "want-summary";

const NEW_TITLE = "Szukam rzeczy";
const EDIT_TITLE = "Edytuj poszukiwanie";
const ANY_CATEGORY = "Dowolna kategoria";
const NAME_ERROR = `Nazwa musi mieć od ${NAME_MIN} do ${NAME_MAX} znaków.`;
const NOTE_ERROR = `Notatka może mieć najwyżej ${NOTE_MAX} znaków.`;
/** Counters show only this close to the limit. */
const COUNT_FROM = 0.85;

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const ERROR_CLASS = "text-[13px] font-bold text-danger";
const HINT_CLASS = "text-[12.5px] text-ink-soft";
const INPUT_CLASS = `w-full rounded-2xl border-[1.5px] border-line bg-cream px-3.5 text-ink placeholder:text-ink-soft aria-[invalid=true]:border-danger ${FOCUS_RING}`;

/** How the searcher wants to get the item, said from their side. */
const MODES: readonly { value: ExchangeMode | null; label: string; hint: string }[] = [
  { value: null, label: "Obojętnie", hint: "Pokażemy każdą pasującą rzecz" },
  { value: "GIFT", label: "Za darmo", hint: "Ktoś oddaje rzecz" },
  { value: "SWAP", label: "Zamiana", hint: "Za coś od Ciebie" },
  { value: "POINTS", label: "Za punkty", hint: "Płacisz punktami z konta" },
];

/** `/add/wanted` (create, optionally prefilled from the query string) and
 * `/wanted/:id/edit` (the route param `id`): one form for a want. A saved
 * want replaces the form with its match list. */
export function WantFormView() {
  const { id: wantId = null } = useAppParams();
  const [params] = useAppSearchParams();
  const { data: wants, loading, error, refetch, create, update } = useWants();
  const view = resolveWantFormView({ wantId, wants, loading, error });
  // One screen for every state, so loading → form keeps the top bar (and focus) in place.
  const prefill = initialFromPrefill(params);
  const back = wantId
    ? { to: wantPath(wantId), label: "Wróć do poszukiwania" }
    : prefill.fromSearch
      ? { to: searchBackPath(prefill), label: "Wróć do wyszukiwania" }
      : { to: viewPath("add"), label: "Wróć do Dodaj" };
  const screen = (children: ReactNode) => (
    <FormScreen title={wantId ? EDIT_TITLE : NEW_TITLE} backTo={back.to} backLabel={back.label}>
      {children}
    </FormScreen>
  );

  switch (view.kind) {
    case "loading":
      return screen(<p className="text-sm text-ink-soft">Ładowanie poszukiwania…</p>);
    case "error":
      return screen(
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2.5 text-sm font-bold text-danger">
            {view.message}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className={`min-h-12 rounded-full border-[1.5px] border-line bg-paper px-5 text-[15px] font-extrabold text-ink ${FOCUS_RING}`}
          >
            Spróbuj ponownie
          </button>
        </div>,
      );
    case "notFound":
      return <WantNotFound />;
    case "redirect":
      return <Navigate to={view.to} replace />;
    case "ready":
      return screen(<WantForm key={view.want?.id ?? "new"} want={view.want} create={create} update={update} />);
  }
}

function WantForm({
  want,
  create,
  update,
}: {
  want: WantResponse | null;
  create: (request: WantCreateRequest) => Promise<WantResponse>;
  update: (id: string, request: WantUpdateRequest) => Promise<WantResponse>;
}) {
  const navigate = useAppNavigate();
  const [params] = useAppSearchParams();
  const [initial] = useState(() => (want ? initialFromWant(want) : initialFromPrefill(params)));
  const [name, setName] = useState(initial.name);
  // A name the form opened with is judged at once; a typed one after leaving the field.
  const [nameTouched, setNameTouched] = useState(initial.name !== "");
  const [note, setNote] = useState(initial.note);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [offerMode, setOfferMode] = useState<ExchangeMode | null>(initial.offerMode);
  // `undefined` until the user picks or clears: the locality the form opened with applies.
  const [pickedLocality, setPickedLocality] = useState<Locality | null | undefined>(undefined);
  const [radius, setRadius] = useState(initial.radius);
  const [sheet, setSheet] = useState<"where" | "mode" | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // A create refused with 409 is the active-wants cap: the error offers the way to the list.
  const [capReached, setCapReached] = useState(false);

  const openedLocality = useLocality(pickedLocality === undefined ? initial.localityId : null).data;
  const locality = pickedLocality === undefined ? openedLocality : pickedLocality;
  // The locality the form opened with is kept even before (or without) its details loading.
  const localityId = locality?.id ?? (pickedLocality === undefined ? initial.localityId : null);

  const nameLength = textLength(name);
  const noteLength = textLength(note);
  const nameInvalid = nameLength < NAME_MIN || nameLength > NAME_MAX;
  const showNameError = nameInvalid && nameLength > 0 && (nameTouched || nameLength > NAME_MAX);
  const noteInvalid = noteLength > NOTE_MAX;
  const ready = !nameInvalid && !noteInvalid;
  const showNameCount = nameLength >= NAME_MAX * COUNT_FROM;
  const showNoteCount = noteLength >= NOTE_MAX * COUNT_FROM;

  const mode = MODES.find((m) => m.value === offerMode) ?? MODES[0];
  const placeName = locality?.name ?? (localityId ? "Wybrana miejscowość" : null);
  const whereLabel = placeName ? `${placeName}${radius ? ` +${radius} km` : ""}` : "Cała Polska";
  const summary =
    nameLength === 0
      ? "Brakuje: nazwy rzeczy"
      : nameInvalid
        ? `Popraw nazwę (${NAME_MIN}–${NAME_MAX} znaków)`
        : noteInvalid
          ? `Skróć notatkę (do ${NOTE_MAX} znaków)`
          : [`„${name.trim()}”`, whereLabel, offerMode && mode.label.toLowerCase()].filter(Boolean).join(" · ");

  function changeLocality(next: Locality | null) {
    setPickedLocality(next);
    setRadius(null);
  }

  async function submit() {
    if (busy) return;
    if (!ready) {
      setNameTouched(true);
      return;
    }
    setBusy(true);
    setServerError(null);
    const request = {
      name: name.trim(),
      note: note.trim() || null,
      category_id: categoryId,
      offer_mode: offerMode,
      locality_id: localityId,
      radius_km: localityId ? radius : null,
    };
    try {
      const saved = want ? await update(want.id, request) : await create(request);
      navigate(wantPath(saved.id), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Nie udało się zapisać poszukiwania.");
      setCapReached(!want && err instanceof WantWriteError && err.status === 409);
      setBusy(false);
    }
  }

  return (
    <>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="contents"
      >
        <section aria-labelledby={NAME_HEADING_ID} className="flex flex-col gap-2.5 rounded-3xl border border-line bg-paper p-4 md:p-5">
          <div>
            <h2 id={NAME_HEADING_ID} className="font-serif text-[19px] font-extrabold text-ink">
              Czego szukasz?
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-soft">Damy znać, gdy ktoś doda pasującą rzecz.</p>
          </div>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setNameTouched(true)}
            placeholder="Np. kask rowerowy dla dziecka"
            autoComplete="off"
            aria-labelledby={NAME_HEADING_ID}
            aria-required="true"
            aria-invalid={showNameError || undefined}
            aria-describedby={[showNameError && NAME_ERROR_ID, NAME_TIP_ID, showNameCount && NAME_COUNT_ID]
              .filter(Boolean)
              .join(" ")}
            className={`${INPUT_CLASS} min-h-13 text-[17px] font-bold`}
          />
          {showNameError && (
            <p id={NAME_ERROR_ID} role="alert" className={ERROR_CLASS}>
              {NAME_ERROR}
            </p>
          )}
          <p id={NAME_TIP_ID} className={HINT_CLASS}>
            Krótko, jak w ogłoszeniu: 2–4 słowa działają najlepiej.
          </p>
          {showNameCount && (
            <p id={NAME_COUNT_ID} className={HINT_CLASS}>
              {nameLength}/{NAME_MAX} znaków
            </p>
          )}
        </section>

        <FormCard title="Gdzie?" headingId="want-where">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex size-10.5 flex-none items-center justify-center rounded-[14px] bg-primary-soft text-primary-fg">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                <circle cx="12" cy="9.5" r="2.5" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p id="want-where-title" className="text-base font-extrabold wrap-break-word text-ink">
                {placeName ? (radius ? `${placeName} i okolice` : placeName) : "Cała Polska"}
              </p>
              <p className="text-[13px] text-ink-soft">
                {placeName ? (radius ? `Do ${radius} km od miejscowości` : "Tylko ta miejscowość") : "Rzeczy z całego kraju"}
              </p>
            </div>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-describedby="want-where-title"
              onClick={() => setSheet("where")}
              className={`min-h-11 flex-none rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:border-line-strong ${FOCUS_RING}`}
            >
              Zmień{" "}
              <span className="sr-only">miejsce</span>
            </button>
          </div>
        </FormCard>

        <SheetRowsCard title="Zawęź" headingId="want-refine" note="Opcjonalne. Bez tego pokażemy więcej rzeczy.">
          <CategoryTreePicker
            labelledBy={CATEGORY_LABEL_ID}
            value={categoryId}
            onChange={setCategoryId}
            mode="any"
            allowRoot
            clearLabel={ANY_CATEGORY}
            renderTrigger={({ selectedName, open }) => (
              <SheetRow
                icon="🏷️"
                iconClass="bg-accent-soft"
                label="Kategoria"
                labelId={CATEGORY_LABEL_ID}
                hint="Np. zabawki albo rowery"
                value={selectedName ?? "Dowolna"}
                onOpen={open}
              />
            )}
          />
          <SheetRow
            icon="🤝"
            iconClass="bg-primary-soft"
            label="Jak chcesz dostać?"
            hint="Za darmo, zamiana albo punkty"
            value={mode.label}
            onOpen={() => setSheet("mode")}
          />
        </SheetRowsCard>

        <section aria-labelledby={NOTE_HEADING_ID} className="flex flex-col gap-2.5 rounded-3xl border border-line bg-paper p-4 md:p-5">
          <div>
            <h2 id={NOTE_HEADING_ID} className="font-serif text-[19px] font-extrabold text-ink">
              Notatka dla siebie
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-soft">Opcjonalna. Widzisz ją tylko Ty.</p>
          </div>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Rozmiar, kolor, do kiedy potrzebujesz"
            rows={3}
            aria-labelledby={NOTE_HEADING_ID}
            aria-invalid={noteInvalid || undefined}
            aria-describedby={[noteInvalid && NOTE_ERROR_ID, showNoteCount && NOTE_COUNT_ID].filter(Boolean).join(" ") || undefined}
            className={`${INPUT_CLASS} py-3 text-base`}
          />
          {noteInvalid && (
            <p id={NOTE_ERROR_ID} role="alert" className={ERROR_CLASS}>
              {NOTE_ERROR}
            </p>
          )}
          {showNoteCount && (
            <p id={NOTE_COUNT_ID} className={HINT_CLASS}>
              {noteLength}/{NOTE_MAX} znaków
            </p>
          )}
        </section>

        {want && (
          <Link
            to={wantPath(want.id)}
            className={`flex min-h-11 items-center self-center rounded-full px-4 text-[15px] font-extrabold text-primary-fg ${FOCUS_RING}`}
          >
            Anuluj
          </Link>
        )}

        <FormSubmitBar
          label={want ? "Zapisz zmiany" : "Zapisz poszukiwanie"}
          busy={busy}
          ready={ready}
          summary={summary}
          summaryId={SUMMARY_ID}
          error={serverError}
          errorAction={
            capReached && (
              <Link to={viewPath("wanted")} className={`rounded-sm underline ${FOCUS_RING}`}>
                Zobacz listę
              </Link>
            )
          }
          note={want ? "Po zmianie nazwy, miejsca lub filtrów szukamy od nowa." : undefined}
        />
      </form>

      {sheet === "where" && (
        <ModalSheet title="Gdzie szukać?" onClose={() => setSheet(null)}>
          <div className="flex flex-col gap-4">
            <LocalityCombobox
              idPrefix="want"
              value={locality}
              onChange={changeLocality}
              required={false}
              placeholder="Cała Polska — wpisz, aby zawęzić"
              labelClassName="text-sm font-extrabold text-ink-soft"
            />
            {locality && (
              <>
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-extrabold text-ink-soft">Jak daleko?</p>
                  <RadiusChips value={radius} onChange={setRadius} />
                </div>
                <button
                  type="button"
                  onClick={() => changeLocality(null)}
                  className={`min-h-12 rounded-full border-[1.5px] border-line bg-paper text-[15px] font-extrabold text-ink ${FOCUS_RING}`}
                >
                  Szukaj w całej Polsce
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSheet(null)}
              className={`min-h-13 rounded-full bg-mint text-base font-extrabold text-white ${FOCUS_RING}`}
            >
              Gotowe
            </button>
          </div>
        </ModalSheet>
      )}

      {sheet === "mode" && (
        <ModalSheet title="Jak chcesz dostać?" onClose={() => setSheet(null)}>
          <ul className="flex flex-col gap-2">
            {MODES.map((option) => {
              const on = option.value === offerMode;
              return (
                <li key={option.label}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setOfferMode(option.value);
                      setSheet(null);
                    }}
                    className={`flex min-h-15 w-full flex-col justify-center rounded-2xl px-3.5 py-2 text-left ${FOCUS_RING} ${
                      on ? "border-2 border-primary bg-primary-soft" : "border-[1.5px] border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <span className="text-[15px] font-extrabold text-ink">{option.label}</span>{" "}
                    <span className="text-[13px] text-ink-soft">{option.hint}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </ModalSheet>
      )}
    </>
  );
}
