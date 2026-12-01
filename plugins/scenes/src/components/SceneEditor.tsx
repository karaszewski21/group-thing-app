import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  MAX_TOTAL,
  MIN_TOTAL,
  SEAT_SIZE_MAX,
  SEAT_SIZE_MIN,
  addSlot,
  moveBy,
  overlaps,
  removeSeat,
  seatCountLabel,
  setRest,
  setTotal,
  type BackgroundFit,
  type SceneLayout,
  type ScenePoint,
} from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import type { SaveTiming } from "../hooks/useSceneAutosave";
import { FitControls, Slider } from "./FitControls";
import { Stage, type HandleId } from "./Stage";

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

function selectionText(selected: HandleId | null, variant: Variant): string {
  if (selected === null) return "Przeciągnij miejsce albo kliknij je, żeby zaznaczyć. Kliknięcie w tło odznacza.";
  const suffix = variant === "owner" ? " Przeciągnij albo użyj strzałek. Ctrl+Z cofa." : "";
  if (selected === "organizer") return `Zaznaczono miejsce organizatora.${suffix}`;
  if (selected === "rest") return `Zaznaczono punkt reszty.${suffix}`;
  return `Zaznaczono miejsce ${selected + 1}.${suffix}`;
}

function isTextTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && (target.type === "text" || target.type === "search"))
  );
}

/** "template": the admin template editor; "owner": the organizer's `/customize` page. */
type Variant = "template" | "owner";

interface SceneEditorProps {
  value: SceneValue;
  onChange: (next: SceneValue, timing: SaveTiming) => void;
  /** The background image URL that `value.fit` frames, or null for none. */
  background: string | null;
  dark: boolean;
  /** Shown when `background` is null: an image with its own fixed framing, not pannable. */
  fallbackBackground?: { url: string; fit: BackgroundFit | null } | null;
  /** The dim over `background` (0–60). */
  dim?: number;
  /** The „Dopasowanie” sliders; false where the page frames the background itself. */
  showFit?: boolean;
  variant?: Variant;
  /** Rendered first in the side panel (the phone tabs). */
  panelStart?: ReactNode;
  /** Added to the seat sections (to hide them under another phone tab). */
  layoutClassName?: string;
  /** More panel sections after the seat sections. */
  children?: ReactNode;
}

/** Seats, background framing and an undo history of the last 20 changes. */
export function SceneEditor({
  value,
  onChange,
  background,
  dark,
  fallbackBackground = null,
  dim = 0,
  showFit = true,
  variant = "template",
  panelStart,
  layoutClassName = "",
  children,
}: SceneEditorProps) {
  const { layout } = value;
  const owner = variant === "owner";
  const sectionClass = `group ${layoutClassName}`.trim();
  const shown = background ? { url: background, fit: value.fit, pannable: true } : fallbackBackground && { ...fallbackBackground, pannable: false };
  const [history, setHistory] = useState<SceneValue[]>([]);
  const [selected, setSelected] = useState<HandleId | null>(null);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [savedCount, setSavedCount] = useState(layout.total);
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
    return { ...layout, seats: layout.seats.map((p, i) => (i === id ? point : p)) };
  }

  function remove(index: number) {
    if (layout.seats.length <= 1) return;
    const next = removeSeat(layout, index);
    setSelected(Math.min(index, next.seats.length - 1));
    changeLayout(next, "now");
  }

  function add() {
    const next = addSlot(layout);
    if (next === layout) return;
    setSelected(next.seats.length - 1);
    changeLayout(next, "now");
  }

  const seatsOnStage = layout.seats.length;
  const pairs = overlaps(layout);
  const canRemove = typeof selected === "number" && seatsOnStage > 1;

  return (
    <div className={owner ? "editor editor--owner" : "editor"}>
      <div className="editor-stage">
        <div className="toggle" role="group" aria-label="Widok sceny">
          <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>
            Edycja
          </button>
          <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>
            Podgląd
          </button>
        </div>
        <Stage
          layout={layout}
          fit={shown ? shown.fit : null}
          background={shown ? shown.url : null}
          pannable={shown ? shown.pannable : false}
          dim={background ? dim : 0}
          dark={dark}
          view={view}
          savedCount={savedCount}
          selected={selected}
          onSelect={setSelected}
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
        <p className="hint" aria-live="polite">
          {view === "edit" ? selectionText(selected, variant) : "Podgląd z przykładowymi rodzinami."}
        </p>
        {view === "preview" && (
          <Slider
            label="Zapisanych w podglądzie"
            value={savedCount}
            min={0}
            max={layout.total + 10}
            step={1}
            display={String(savedCount)}
            onChange={setSavedCount}
          />
        )}
        <p className="warning" aria-live="polite">
          {pairs.length > 0 && `Nachodzą na siebie: ${pairs.map(([a, b]) => `${a} i ${b}`).join(", ")}`}
        </p>
      </div>

      <div className="editor-panel">
        {panelStart}
        <section className={sectionClass} aria-labelledby="step-seats">
          <h3 id="step-seats" className="step">
            {owner ? "Układ" : <><span>1</span> Układ miejsc</>}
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
              {background
                ? "Przeciągnij obraz na scenie albo użyj suwaków, żeby ważny element trafił pod miejsca."
                : "Najpierw wgraj tło."}
            </p>
            <FitControls
              fit={value.fit}
              disabled={!background}
              onChange={(fit, key) => commit({ ...value, fit }, "debounced", key)}
            />
          </section>
        )}

        <section className={sectionClass} aria-labelledby="step-manual">
          <h3 id="step-manual" className="step">
            {owner ? "Miejsca ręcznie" : <><span>4</span> Miejsca ręcznie</>}
          </h3>
          <p className="hint">
            Przeciągnij kółka tam, gdzie na obrazie są maty, krzesła albo koce. Numer to kolejność zapełniania. Zaznaczone
            miejsce przesuniesz też strzałkami, a z Shift szybciej.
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
