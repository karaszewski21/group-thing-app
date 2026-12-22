import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import {
  OFFSET_RANGE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  boxToPercent,
  imageBox,
  seatFamilies,
  type BackgroundFit,
  type SceneLayout,
  type ScenePoint,
} from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";

/** A seat index, the organizer or the rest point. */
export type HandleId = number | "organizer" | "rest";

interface NaturalSize {
  width: number;
  height: number;
}

/** A background framed by `imageBox` once its natural size is known; centred cover before that. */
export function SceneImage({
  src,
  fit,
  onNaturalSize,
}: {
  src: string;
  fit: BackgroundFit | null;
  onNaturalSize?: (size: NaturalSize) => void;
}) {
  const [natural, setNatural] = useState<NaturalSize | null>(null);
  const style: CSSProperties = natural
    ? (() => {
        const box = boxToPercent(imageBox(natural.width, natural.height, fit));
        return { left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` };
      })()
    : { inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  return (
    <img
      className="scene-image"
      src={src}
      alt=""
      draggable={false}
      style={style}
      onLoad={(event) => {
        const size = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
        if (size.width > 0 && size.height > 0) {
          setNatural(size);
          onNaturalSize?.(size);
        }
      }}
    />
  );
}

const SAMPLE_COLORS = ["#1b8168", "#c2571a", "#5b5fc7", "#b23b6b", "#2f7fa8", "#7a6a1f"];

interface SampleFamily {
  initial: string;
  color: string;
  sharesItem: boolean;
}

function sampleFamilies(count: number): SampleFamily[] {
  return Array.from({ length: count }, (_, i) => ({
    initial: String.fromCharCode(65 + (i % 26)),
    color: SAMPLE_COLORS[i % SAMPLE_COLORS.length],
    sharesItem: i % 4 === 1,
  }));
}

function at(point: ScenePoint, seatSize: number, scale = 1): CSSProperties {
  return {
    left: `${(point[0] / SCENE_WIDTH) * 100}%`,
    top: `${(point[1] / SCENE_HEIGHT) * 100}%`,
    width: `${((2 * seatSize * scale) / SCENE_WIDTH) * 100}%`,
  };
}

const handleKey = (id: HandleId) => String(id);

function handleLabel(id: HandleId): string {
  if (id === "organizer") return "Miejsce organizatora";
  if (id === "rest") return "Punkt reszty";
  return `Miejsce ${id + 1}`;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Drag =
  | { kind: "point"; id: HandleId; moved: boolean }
  | { kind: "pan"; x: number; y: number; fit: BackgroundFit; overflowX: number; overflowY: number; moved: boolean };

interface StageProps {
  layout: SceneLayout;
  fit: BackgroundFit | null;
  background: string | null;
  dark: boolean;
  /** "edit": draggable handles; "preview": sample families; "thumb": a static list thumbnail. */
  view: "edit" | "preview" | "thumb";
  /** Preview only: how many sample families have signed up. */
  savedCount?: number;
  /** The caption under the organizer („gospodarz”); none when blank. */
  organizerRole?: string;
  /** Draws the rest handle as „+N”, and not at all for 0; without it the handle is a plain „+”. */
  restCount?: number;
  selected?: HandleId | null;
  onSelect?: (id: HandleId | null) => void;
  onDragStart?: () => void;
  /** A dragged handle's pointer position in scene units, not yet clamped. */
  onPoint?: (id: HandleId, point: ScenePoint) => void;
  onFit?: (fit: BackgroundFit) => void;
  onDragEnd?: (moved: boolean) => void;
  onNudge?: (id: HandleId, dx: number, dy: number) => void;
  onDelete?: (index: number) => void;
}

/** The 4:5 scene built from `sceneLayout.ts`: background, seats, organizer and rest point. */
export function Stage(props: StageProps) {
  const { layout, fit, background, dark, view, savedCount = 0, organizerRole = "", restCount, selected = null } = props;
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const [natural, setNatural] = useState<NaturalSize | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // A removed handle takes its focus with it; give it to the newly selected one.
  useEffect(() => {
    if (selected === null || document.activeElement !== document.body) return;
    handles.current.get(handleKey(selected))?.focus({ preventScroll: true });
  }, [selected, layout.seats.length]);

  const classes = ["stage", dark ? "stage--dark" : "", drag ? "stage--dragging" : "", view === "edit" && background ? "stage--pannable" : ""];

  function scenePoint(event: PointerEvent): ScenePoint {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) / rect.width) * SCENE_WIDTH,
      ((event.clientY - rect.top) / rect.height) * SCENE_HEIGHT,
    ];
  }

  function capture(event: PointerEvent<HTMLDivElement>) {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Not every environment supports pointer capture; the drag still works inside the stage.
    }
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (view !== "edit") return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    if (target) {
      event.preventDefault();
      const raw = target.dataset.handle ?? "";
      const id: HandleId = raw === "organizer" || raw === "rest" ? raw : Number(raw);
      target.focus({ preventScroll: true });
      props.onSelect?.(id);
      props.onDragStart?.();
      setDrag({ kind: "point", id, moved: false });
      capture(event);
      return;
    }
    props.onSelect?.(null);
    if (!background || !natural) return;
    const box = imageBox(natural.width, natural.height, fit);
    setDrag({
      kind: "pan",
      x: event.clientX,
      y: event.clientY,
      fit: fit ?? { zoom: 1, x: 0, y: 0 },
      overflowX: box.width - SCENE_WIDTH,
      overflowY: box.height - SCENE_HEIGHT,
      moved: false,
    });
    props.onDragStart?.();
    capture(event);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    if (drag.kind === "point") {
      props.onPoint?.(drag.id, scenePoint(event));
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = ((event.clientX - drag.x) / rect.width) * SCENE_WIDTH;
    const dy = ((event.clientY - drag.y) / rect.height) * SCENE_HEIGHT;
    const shift = (start: number, delta: number, overflow: number) =>
      overflow > 0 ? Math.max(OFFSET_RANGE.min, Math.min(OFFSET_RANGE.max, start + (2 * delta) / overflow)) : start;
    props.onFit?.({
      zoom: drag.fit.zoom,
      x: Math.round(shift(drag.fit.x, dx, drag.overflowX) * 100) / 100,
      y: Math.round(shift(drag.fit.y, dy, drag.overflowY) * 100) / 100,
    });
  }

  function endDrag() {
    if (!drag) return;
    setDrag(null);
    props.onDragEnd?.(drag.moved);
  }

  function onHandleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: HandleId) {
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      const step = event.shiftKey ? 5 : 1;
      props.onSelect?.(id);
      props.onNudge?.(id, arrow[0] * step, arrow[1] * step);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onSelect?.(selected === id ? null : id);
    } else if ((event.key === "Delete" || event.key === "Backspace") && typeof id === "number") {
      event.preventDefault();
      props.onDelete?.(id);
    }
  }

  // The caption goes above the star when a seat stands where it would be.
  const [organizerX, organizerY] = layout.organizer;
  const captionAbove =
    organizerY > 24 &&
    layout.seats.some(([x, y]) => Math.abs(x - organizerX) < 14 + layout.seat_size && y > organizerY && y - organizerY < 18 + layout.seat_size);
  const roleCaption = organizerRole.trim() !== "" && (
    <span className={`organizer-role${captionAbove ? " organizer-role--above" : ""}`} aria-hidden="true">
      {organizerRole.trim()}
    </span>
  );

  function handle(id: HandleId, point: ScenePoint, text: string, variant: string) {
    const key = handleKey(id);
    const pressed = selected === id;
    return (
      <button
        key={key}
        ref={(el) => {
          if (el) handles.current.set(key, el);
          else handles.current.delete(key);
        }}
        type="button"
        data-handle={key}
        className={`handle handle--${variant}${pressed ? " handle--selected" : ""}`}
        style={at(point, layout.seat_size)}
        aria-pressed={pressed}
        aria-label={`${handleLabel(id)}. Przeciągnij albo przesuń strzałkami${typeof id === "number" ? ". Delete usuwa" : ""}`}
        onKeyDown={(event) => onHandleKeyDown(event, id)}
      >
        <span aria-hidden="true">{text}</span>
        {id === "organizer" && roleCaption}
      </button>
    );
  }

  const families = view === "preview" ? seatFamilies(sampleFamilies(savedCount), layout.seats.length) : null;

  return (
    <div
      className={classes.filter(Boolean).join(" ")}
      role={view === "edit" ? "group" : undefined}
      aria-label={view === "edit" ? `Edycja miejsc, ${layout.seats.length} na scenie` : undefined}
      aria-hidden={view === "thumb" ? true : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {background ? (
        <SceneImage key={background} src={background} fit={fit} onNaturalSize={setNatural} />
      ) : (
        <div className="stage-empty" />
      )}

      {view === "edit" && (
        <>
          {handle("organizer", layout.organizer, "★", "organizer")}
          {layout.seats.map((point, index) => handle(index, point, String(index + 1), "seat"))}
          {restCount !== 0 && handle("rest", layout.rest_point, `+${restCount ?? ""}`, "rest")}
        </>
      )}

      {view === "thumb" && (
        <>
          {layout.seats.map((point, index) => (
            <span key={index} className="dot dot--ghost" style={at(point, layout.seat_size, 0.82)} />
          ))}
          <span className="dot dot--organizer" style={at(layout.organizer, layout.seat_size)} />
        </>
      )}

      {families && (
        <>
          {layout.seats.map((point, index) => {
            const family = families.seated[index];
            if (!family) return <span key={index} className="dot dot--ghost" style={at(point, layout.seat_size, 0.82)} />;
            return (
              <span key={index} className="dot dot--family" style={{ ...at(point, layout.seat_size), background: family.color }}>
                {family.initial}
                {family.sharesItem && <i className="dot-marker" />}
              </span>
            );
          })}
          {families.rest > 0 && (
            <span className="dot dot--rest" style={at(layout.rest_point, layout.seat_size)}>
              +{families.rest}
            </span>
          )}
          <span className="dot dot--organizer" style={at(layout.organizer, layout.seat_size)}>
            ★{roleCaption}
          </span>
        </>
      )}
    </div>
  );
}
