import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  MAX_TOTAL,
  MIN_TOTAL,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SEAT_SIZE_MAX,
  SEAT_SIZE_MIN,
  addSlot,
  arrangeSeats,
  moveBy,
  overlaps,
  removeSeat,
  seatCountLabel,
  setRest,
  setTotal,
  type BackgroundFit,
  type SceneLayout,
  type ScenePoint,
  type SeatArrangement,
} from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload } from "../domain";
import type { SaveTiming } from "../hooks/useSceneAutosave";
import { FitControls, Slider } from "./FitControls";
import { Stage, type HandleId } from "./Stage";
import { StepCard } from "./StepCard";

/** The own scene's three steps: one open at a time. */
export type OwnStep = "photo" | "layout" | "meta";

const OWN_STEPS: OwnStep[] = ["photo", "layout", "meta"];

const NEXT_LABELS: Record<OwnStep, string> = {
  photo: "Dalej: miejsca",
  layout: "Dalej: opis",
  meta: "",
};

/** „Wielkość kółek”: three sizes inside SEAT_SIZE_MIN..SEAT_SIZE_MAX. */
const SEAT_SIZES: [string, number][] = [
  ["Małe", 4.5],
  ["Średnie", 6],
  ["Duże", 8],
];

const ARRANGEMENTS: [SeatArrangement, string, string][] = [
  ["circle", "Koło", "◯"],
  ["semicircle", "Półkole", "◠"],
  ["rows", "Rzędy", "☰"],
];

/** As many people get their own seat when the total grows; the rest go to „+N”. */
const AUTO_SEATS = 12;

/** The even arrangement the seats stand in now, or null when set by hand. */
function arrangementOf(layout: SceneLayout): SeatArrangement | null {
  const seats = JSON.stringify(layout.seats);
  return ARRANGEMENTS.find(([arrangement]) => JSON.stringify(arrangeSeats(layout, arrangement).seats) === seats)?.[0] ?? null;
}

/** "1 osoba", "3 osoby", "12 osób". */
function peopleLabel(n: number): string {
  const tens = n % 100;
  const units = n % 10;
  if (n === 1) return "1 osoba";
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? `${n} osoby` : `${n} osób`;
}

function sizeWord(size: number): string {
  if (size < 5.25) return "małe";
  if (size >= 7) return "duże";
  return "średnie";
}

function PhotoIcon() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** A new own scene without a background: start by choosing the photo, or go on without one. */
function StartWithPhoto({ busy, onUpload, onSkip }: { busy: boolean; onUpload: (file: File) => void; onSkip: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="stage-start">
      <span className="stage-start-icon" aria-hidden="true">
        <PhotoIcon />
      </span>
      <h3>Zdjęcie miejsca spotkań</h3>
      <p>Sala, boisko, podwórko albo stół — potem ustawisz na nim miejsca dla gości.</p>
      {busy ? (
        <p role="status" className="row-label">
          Wgrywanie zdjęcia…
        </p>
      ) : (
        <label className="big-button file">
          Zrób lub wybierz zdjęcie
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              const problem = validateUpload(file);
              setError(problem);
              if (!problem) onUpload(file);
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <button type="button" className="link-button" onClick={onSkip}>
        Zacznij bez zdjęcia
      </button>
    </div>
  );
}

export interface SceneValue {
  layout: SceneLayout;
  fit: BackgroundFit | null;
}

const UNDO_STEPS = 20;

function parseWhole(raw: string): number | null {
  return /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

/** A whole-number text field that keeps the typed text and reports only valid values. */
export function NumberField({
  label,
  value,
  min,
  max,
  error,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  error: string;
  onCommit: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(String(value));
  }
  const parsed = parseWhole(text);
  const invalid = parsed === null || parsed < min || parsed > max;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="tc-input"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          const next = parseWhole(raw);
          if (next !== null && next >= min && next <= max && next !== value) onCommit(next);
        }}
      />
      {invalid && (
        <p id={`${id}-error`} role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** − value ＋: a whole number typed or stepped, reported only when valid. */
function Stepper({
  label,
  hint,
  value,
  min,
  max,
  error,
  onCommit,
}: {
  label: string;
  /** A line under the label, which sits beside the stepper. */
  hint: string;
  value: number;
  min: number;
  max: number;
  error: string;
  onCommit: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(String(value));
  }
  const parsed = parseWhole(text);
  const current = parsed !== null && parsed >= min && parsed <= max ? parsed : null;
  const invalid = current === null;

  function step(delta: number) {
    const next = Math.min(max, Math.max(min, (current ?? value) + delta));
    setText(String(next));
    if (next !== value) onCommit(next);
  }

  return (
    <div className="field field--row">
      <div>
        <label htmlFor={id} className="row-label">
          {label}
        </label>
        <p className="hint">{hint}</p>
      </div>
      <div className="stepper">
        <button type="button" aria-label={`${label}: mniej`} disabled={current !== null && current <= min} onClick={() => step(-1)}>
          −
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={text}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onChange={(event) => {
            const raw = event.target.value;
            setText(raw);
            const next = parseWhole(raw);
            if (next !== null && next >= min && next <= max && next !== value) onCommit(next);
          }}
        />
        <button type="button" aria-label={`${label}: więcej`} disabled={current !== null && current >= max} onClick={() => step(1)}>
          ＋
        </button>
      </div>
      {invalid && (
        <p id={`${id}-error`} role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function selectionText(selected: HandleId | null): string {
  if (selected === null) return "Przeciągnij miejsce albo kliknij je, żeby zaznaczyć. Kliknięcie w tło odznacza.";
  if (selected === "organizer") return "Zaznaczono miejsce organizatora.";
  if (selected === "rest") return "Zaznaczono punkt reszty.";
  return `Zaznaczono miejsce ${selected + 1}.`;
}

function isTextTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && (target.type === "text" || target.type === "search"))
  );
}

/** "template": the admin template editor; "own": a user's own scene (`/mine/:id`). */
type Variant = "template" | "own";

interface SceneEditorProps {
  value: SceneValue;
  onChange: (next: SceneValue, timing: SaveTiming) => void;
  /** The background image URL that `value.fit` frames, or null for none. */
  background: string | null;
  dark: boolean;
  /** The „Dopasowanie” sliders; false where the page frames the background itself. */
  showFit?: boolean;
  variant?: Variant;
  /** The own scene's step 1 fields („Zdjęcie”) and its one-line summary. */
  photoStep?: ReactNode;
  photoSummary?: string;
  /** The own scene's step 3 fields („Nazwa i kafel”) and its one-line summary. */
  metaStep?: ReactNode;
  metaSummary?: string;
  /** The own scene's caption under the organizer. */
  organizerRole?: string;
  /** The own scene's open step; without it every step is open. */
  steps?: { current: OwnStep; onChange: (step: OwnStep) => void };
  /** The own scene without a background starts by asking for one. */
  onUploadBackground?: (file: File) => void;
  /** A save or upload is under way (the first photo shows „Wgrywanie zdjęcia…”). */
  saving?: boolean;
  /** More panel sections after the seat sections (the admin editor). */
  children?: ReactNode;
}

/** Seats, background framing and an undo history of the last 20 changes. */
export function SceneEditor({
  value,
  onChange,
  background,
  dark,
  showFit = true,
  variant = "template",
  photoStep,
  photoSummary = "",
  metaStep,
  metaSummary = "",
  organizerRole,
  steps,
  onUploadBackground,
  saving = false,
  children,
}: SceneEditorProps) {
  const { layout } = value;
  const own = variant === "own";
  const [history, setHistory] = useState<SceneValue[]>([]);
  const [selected, setSelected] = useState<HandleId | null>(null);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [savedCount, setSavedCount] = useState(layout.total);
  const [withoutPhoto, setWithoutPhoto] = useState(false);
  /** „Ręcznie” picked while the seats still stand in an even arrangement. */
  const [manual, setManual] = useState(false);
  const ids = useId();
  const lastKey = useRef<string | null>(null);
  const dragCount = useRef(0);

  /** Applies a change; consecutive changes with the same `key` (one drag, one slider) are one undo step. */
  function commit(next: SceneValue, timing: SaveTiming, key: string | null = null) {
    if (key === null || key !== lastKey.current) setHistory((past) => [...past, value].slice(-UNDO_STEPS));
    lastKey.current = key;
    onChange(next, timing);
  }

  const changeLayout = (next: SceneLayout, timing: SaveTiming, key: string | null = null) =>
    commit({ ...value, layout: next }, timing, key);

  const arrangement = own && !manual ? arrangementOf(layout) : null;
  /** Seats set out evenly stay so when their number changes. */
  const rearranged = (next: SceneLayout) => (arrangement ? arrangeSeats(next, arrangement) : next);

  function undo() {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    lastKey.current = null;
    setSelected(null);
    onChange(previous, "now");
  }

  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z" || event.shiftKey) return;
      if (isTextTarget(event.target)) return;
      event.preventDefault();
      undoRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function pointOf(id: HandleId): ScenePoint {
    if (id === "organizer") return layout.organizer;
    if (id === "rest") return layout.rest_point;
    return layout.seats[id];
  }

  function placed(id: HandleId, point: ScenePoint): SceneLayout {
    if (id === "organizer") return { ...layout, organizer: point };
    if (id === "rest") return { ...layout, rest_point: point };
    return {
      ...layout,
      seats: layout.seats.map((p, i) => (i === id ? point : p)),
    };
  }

  function remove(index: number) {
    if (layout.seats.length <= 1) return;
    const next = rearranged(removeSeat(layout, index));
    setSelected(Math.min(index, next.seats.length - 1));
    changeLayout(next, "now");
  }

  function add() {
    if (layout.rest === 0) return;
    const next = rearranged(addSlot(layout));
    setSelected(next.seats.length - 1);
    changeLayout(next, "now");
  }

  /** While everyone has a seat, a larger total adds seats too, up to `AUTO_SEATS`. */
  function changeOwnTotal(total: number) {
    let next = setTotal(layout, total);
    if (layout.rest === 0 && total > layout.total) next = setRest(next, Math.max(0, total - Math.max(AUTO_SEATS, layout.seats.length)));
    changeLayout(rearranged(next), "debounced", "total");
  }

  const seatsOnStage = layout.seats.length;
  // The own scene draws no rest point while everyone has a seat.
  const pairs = overlaps(layout).filter((pair) => !own || layout.rest > 0 || !pair.includes("reszta"));
  const canRemove = typeof selected === "number" && seatsOnStage > 1;

  const viewToggle = (
    <div className="toggle" role="group" aria-label="Widok sceny">
      <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>
        Edycja
      </button>
      <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>
        Podgląd
      </button>
    </div>
  );
  const stage = (
    <Stage
      layout={layout}
      fit={value.fit}
      background={background}
      dark={dark}
      view={view}
      savedCount={savedCount}
      organizerRole={organizerRole}
      restCount={own ? layout.rest : undefined}
      selected={selected}
      onSelect={(id) => {
        setSelected(id);
        if (typeof id === "number") steps?.onChange("layout");
      }}
      onDragStart={() => {
        dragCount.current += 1;
      }}
      onPoint={(id, point) => {
        const current = pointOf(id);
        changeLayout(placed(id, moveBy(current, point[0] - current[0], point[1] - current[1])), "debounced", `drag-${dragCount.current}`);
      }}
      onFit={(next) => commit({ ...value, fit: next }, "debounced", `drag-${dragCount.current}`)}
      onDragEnd={(moved) => {
        lastKey.current = null;
        if (moved) onChange(value, "now");
      }}
      onNudge={(id, dx, dy) => changeLayout(placed(id, moveBy(pointOf(id), dx, dy)), "debounced")}
      onDelete={remove}
    />
  );
  const previewSlider = view === "preview" && (
    <Slider
      label="Zapisanych w podglądzie"
      value={savedCount}
      min={0}
      max={layout.total + 10}
      step={1}
      display={String(savedCount)}
      onChange={setSavedCount}
    />
  );
  const warning = (
    <p className="warning" aria-live="polite">
      {pairs.length > 0 && `Nachodzą na siebie: ${pairs.map(([a, b]) => `${a} i ${b}`).join(", ")}`}
    </p>
  );

  if (own) {
    const seat = typeof selected === "number" && view === "edit" && selected < seatsOnStage ? selected : null;
    const seatPoint = seat === null ? null : layout.seats[seat];
    const asking = view === "edit" && !background && !withoutPhoto && onUploadBackground !== undefined;
    const full = layout.rest === 0;
    const stepIndex = steps ? OWN_STEPS.indexOf(steps.current) : -1;
    const isOpen = (step: OwnStep) => !steps || steps.current === step;
    const openStep = (step: OwnStep) => {
      if (asking && step !== "photo") return;
      setSelected(null);
      steps?.onChange(step);
    };
    const nextOf = (step: OwnStep) =>
      steps && step !== "meta" && !asking ? { label: NEXT_LABELS[step], onClick: () => openStep(OWN_STEPS[OWN_STEPS.indexOf(step) + 1]) } : undefined;
    return (
      <div className={`editor editor--own${steps ? " editor--steps" : ""}`}>
        <div className="editor-stage editor-stage--own">
          <div className="stage-frame">
            {stage}
            {asking ? (
              <StartWithPhoto busy={saving} onUpload={onUploadBackground} onSkip={() => setWithoutPhoto(true)} />
            ) : (
              <>
                <button
                  type="button"
                  className="stage-tool stage-tool--preview"
                  aria-pressed={view === "preview"}
                  onClick={() => {
                    setSelected(null);
                    setView(view === "preview" ? "edit" : "preview");
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  Podgląd
                </button>
                <button
                  type="button"
                  className="stage-tool stage-tool--undo"
                  aria-label="Cofnij"
                  title="Cofnij (Ctrl+Z)"
                  onClick={undo}
                  disabled={history.length === 0}
                >
                  <svg
                    aria-hidden="true"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 14L4 9l5-5" />
                    <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
                  </svg>
                </button>
              </>
            )}
            {seat !== null && seatPoint && (
              <div
                role="group"
                aria-label={`Miejsce ${seat + 1}`}
                className={`seat-pop${seatPoint[1] < SCENE_HEIGHT * 0.3 ? " seat-pop--below" : ""}`}
                style={{
                  left: `${Math.min(78, Math.max(22, (seatPoint[0] / SCENE_WIDTH) * 100))}%`,
                  top: `${(seatPoint[1] / SCENE_HEIGHT) * 100}%`,
                }}
              >
                <span>Miejsce {seat + 1}</span>
                <button type="button" onClick={() => remove(seat)} disabled={!canRemove}>
                  <span aria-hidden="true">✕</span> Usuń
                </button>
              </div>
            )}
          </div>
          {view === "edit" && !asking && isOpen("layout") && (
            <p className="stage-hint">
              {seat === null ? "Dotknij kółka, żeby je przesunąć. Gwiazdka to organizator." : "Przeciągnij kółko albo usuń je przyciskiem."}
            </p>
          )}
          {view === "edit" && background && steps?.current === "photo" && (
            <p className="stage-hint">Przeciągnij zdjęcie, żeby ważna część trafiła pod miejsca.</p>
          )}
          {warning}
        </div>

        <div className="editor-panel">
          {view === "preview" ? (
            <section className="card preview-card" aria-labelledby="preview-title">
              <h3 id="preview-title" className="card-title">
                Tak zobaczą to goście
              </h3>
              <p className="hint">Przykładowe rodziny zajmują miejsca po kolei. Kółka bez zdjęcia to wolne miejsca.</p>
              <Slider
                label="Zapisanych osób"
                value={Math.min(savedCount, layout.total)}
                min={0}
                max={layout.total}
                step={1}
                display={`${Math.min(savedCount, layout.total)} z ${layout.total}`}
                onChange={setSavedCount}
              />
              <button type="button" className="big-button big-button--dark" onClick={() => setView("edit")}>
                Wróć do edycji
              </button>
            </section>
          ) : (
            <>
              <StepCard
                number={1}
                title="Zdjęcie"
                summary={background ? photoSummary : asking ? "Dodaj zdjęcie albo zacznij bez niego" : "Bez zdjęcia"}
                open={isOpen("photo")}
                done={!asking && stepIndex > 0}
                onOpen={steps && (() => openStep("photo"))}
                next={nextOf("photo")}
              >
                {asking ? (
                  <ul className="photo-tips">
                    <li>Widok z góry albo z boku — tak, żeby było widać, gdzie siadają goście.</li>
                    <li>Pionowe zdjęcie wypełni scenę najlepiej.</li>
                    <li>JPG, PNG lub WebP, do 15 MB.</li>
                  </ul>
                ) : (
                  photoStep
                )}
              </StepCard>
              <StepCard
                number={2}
                title="Miejsca dla gości"
                summary={`${peopleLabel(layout.total)} · ${ARRANGEMENTS.find(([id]) => id === arrangement)?.[1].toLowerCase() ?? "ręcznie"}`}
                open={isOpen("layout")}
                done={!asking && stepIndex > 1}
                locked={asking}
                onOpen={steps && (() => openStep("layout"))}
                next={nextOf("layout")}
              >
                <Stepper
                  label="Ile osób może przyjść?"
                  hint="Bez organizatora"
                  value={layout.total}
                  min={MIN_TOTAL}
                  max={MAX_TOTAL}
                  error="Liczba osób musi być od 1 do 100."
                  onCommit={changeOwnTotal}
                />
                {full ? (
                  <p className="seats-status seats-status--full" aria-live="polite">
                    <span aria-hidden="true">✓</span> Każdy ma swoje kółko na zdjęciu
                  </p>
                ) : (
                  <div className="seats-status">
                    <p aria-live="polite">
                      <b>{seatsOnStage} na zdjęciu</b>, pozostali {layout.rest} w kółku „+{layout.rest}” w rogu
                    </p>
                    <button type="button" className="pill-button pill-button--primary" onClick={add}>
                      <span aria-hidden="true">＋</span> Kółko
                    </button>
                  </div>
                )}
                <div className="field">
                  <span id={`${ids}-arrange`} className="row-label">
                    Ułożenie
                  </span>
                  <div className="arrange" role="radiogroup" aria-labelledby={`${ids}-arrange`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={arrangement === null}
                      onClick={() => {
                        setSelected(null);
                        setManual(true);
                      }}
                    >
                      <span aria-hidden="true">✋</span>
                      Ręcznie
                    </button>
                    {ARRANGEMENTS.map(([id, label, icon]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={arrangement === id}
                        onClick={() => {
                          setSelected(null);
                          setManual(false);
                          if (arrangementOf(layout) !== id) changeLayout(arrangeSeats(layout, id), "now");
                        }}
                      >
                        <span aria-hidden="true">{icon}</span>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span id={`${ids}-size`} className="row-label">
                    Wielkość kółek
                  </span>
                  <div className="segmented" role="radiogroup" aria-labelledby={`${ids}-size`}>
                    {SEAT_SIZES.map(([label, size]) => (
                      <button
                        key={label}
                        type="button"
                        role="radio"
                        aria-checked={sizeWord(layout.seat_size) === sizeWord(size)}
                        onClick={() => changeLayout({ ...layout, seat_size: size }, "now")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </StepCard>
              <StepCard
                number={3}
                title="Nazwa i kafel"
                summary={metaSummary}
                open={isOpen("meta")}
                done={false}
                locked={asking}
                onOpen={steps && (() => openStep("meta"))}
              >
                {metaStep}
              </StepCard>
            </>
          )}
        </div>

        {steps && view === "edit" && !asking && (
          <nav className="step-bar" aria-label="Kroki">
            {stepIndex > 0 && (
              <button type="button" className="outline-button" onClick={() => openStep(OWN_STEPS[stepIndex - 1])}>
                Wstecz
              </button>
            )}
            {stepIndex < OWN_STEPS.length - 1 && (
              <button type="button" className="big-button" onClick={() => openStep(OWN_STEPS[stepIndex + 1])}>
                {NEXT_LABELS[steps.current]}
              </button>
            )}
          </nav>
        )}
      </div>
    );
  }

  return (
    <div className="editor">
      <div className="editor-stage">
        {viewToggle}
        {stage}
        <p className="hint" aria-live="polite">
          {view === "edit" ? selectionText(selected) : "Podgląd z przykładowymi rodzinami."}
        </p>
        {previewSlider}
        {warning}
      </div>

      <div className="editor-panel">
        <section className="group" aria-labelledby="step-seats">
          <h3 id="step-seats" className="step">
            <span>1</span> Układ miejsc
          </h3>
          <div className="fields">
            <NumberField
              label="Liczba osób"
              value={layout.total}
              min={MIN_TOTAL}
              max={MAX_TOTAL}
              error="Liczba osób musi być od 1 do 100."
              onCommit={(n) => changeLayout(setTotal(layout, n), "debounced", "total")}
            />
            <NumberField
              label="Reszta"
              value={layout.rest}
              min={0}
              max={layout.total - 1}
              error="Reszta musi być od 0 do liczby osób minus 1."
              onCommit={(n) => changeLayout(setRest(layout, n), "debounced", "rest")}
            />
          </div>
          <Slider
            label="Rozmiar awatarów"
            value={layout.seat_size}
            min={SEAT_SIZE_MIN}
            max={SEAT_SIZE_MAX}
            step={0.1}
            display={layout.seat_size.toFixed(1).replace(".", ",")}
            onChange={(size) => changeLayout({ ...layout, seat_size: size }, "debounced", "seat_size")}
          />
          <Slider
            label="Miejsca ↔ reszta"
            value={seatsOnStage}
            min={1}
            max={layout.total}
            step={1}
            display={String(seatsOnStage)}
            onChange={(seats) => changeLayout(setRest(layout, layout.total - seats), "debounced", "split")}
          />
          <p className="summary" aria-live="polite">
            {seatCountLabel(seatsOnStage)} na scenie + reszta {layout.rest} = {layout.total} osób
          </p>
        </section>

        {showFit && (
          <section className="group" aria-labelledby="step-fit">
            <h3 id="step-fit" className="step">
              <span>3</span> Dopasowanie
            </h3>
            <p className="hint">
              {background ? "Przeciągnij obraz na scenie albo użyj suwaków, żeby ważny element trafił pod miejsca." : "Najpierw wgraj tło."}
            </p>
            <FitControls fit={value.fit} disabled={!background} onChange={(fit, key) => commit({ ...value, fit }, "debounced", key)} />
          </section>
        )}

        <section className="group" aria-labelledby="step-manual">
          <h3 id="step-manual" className="step">
            <span>4</span> Miejsca ręcznie
          </h3>
          <p className="hint">
            Przeciągnij kółka tam, gdzie na obrazie są maty, krzesła albo koce. Numer to kolejność zapełniania. Zaznaczone miejsce
            przesuniesz też strzałkami, a z Shift szybciej.
          </p>
          <div className="btns">
            <button type="button" className="tc-ghost-button" onClick={add} disabled={layout.rest === 0}>
              + Dodaj miejsce
            </button>
            <button
              type="button"
              className="tc-ghost-button tc-ghost-button--danger"
              onClick={() => typeof selected === "number" && remove(selected)}
              disabled={!canRemove}
            >
              Usuń zaznaczone
            </button>
            <button type="button" className="tc-ghost-button" onClick={undo} disabled={history.length === 0}>
              Cofnij
            </button>
          </div>
          {layout.rest === 0 && <p className="hint">Nowe miejsce bierze osobę z reszty. Zwiększ resztę albo liczbę osób.</p>}
        </section>
        {children}
      </div>
    </div>
  );
}
