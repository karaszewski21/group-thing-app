import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import type { MediaFrame } from "../../api/media";
import { CENTERED_FRAME, coverFrameStyle, dragFrame, hiddenPixels, MAX_ZOOM, MIN_ZOOM } from "../../utils/coverFrame";
import type { CoverShape } from "./ownerPageEditing";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const BUTTON = `min-h-[52px] flex-1 rounded-2xl px-4 text-[15px] font-extrabold disabled:opacity-60 ${FOCUS_RING}`;

const SLIDERS = [
  { key: "x", label: "Lewo – prawo", min: 0, max: 100 },
  { key: "y", label: "Góra – dół", min: 0, max: 100 },
  { key: "zoom", label: "Przybliżenie", min: MIN_ZOOM, max: MAX_ZOOM },
] as const;

interface CoverFrameEditorProps {
  imageUrl: string;
  frame: MediaFrame | null;
  /** The banner shapes the page can take; the first is edited at the start. */
  shapes: CoverShape[];
  busy: boolean;
  onSave: (frame: MediaFrame) => void;
  onCancel: () => void;
}

/** Sets which part of the banner photo is shown: drag it, or use the sliders
 * (the keyboard way). One frame serves every shape; picking a shape below
 * only changes which one is dragged. */
export function CoverFrameEditor({ imageUrl, frame, shapes, busy, onSave, onCancel }: CoverFrameEditorProps) {
  const [draft, setDraft] = useState<MediaFrame>(frame ?? CENTERED_FRAME);
  const [shape, setShape] = useState(shapes[0]);
  const [image, setImage] = useState({ width: 0, height: 0 });
  const drag = useRef<{ clientX: number; clientY: number; frame: MediaFrame } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();

  // The button that opened the editor is gone, so focus would fall out of the sheet.
  useEffect(() => rootRef.current?.focus(), []);

  const hidden = hiddenPixels(image, { width: shape.ratio, height: 1 }, draft.zoom);
  const wholeImage = image.width > 0 && hidden.width < 0.01 && hidden.height < 0.01;

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (busy || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { clientX: event.clientX, clientY: event.clientY, frame: draft };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (!from) return;
    const banner = event.currentTarget.getBoundingClientRect();
    setDraft(
      dragFrame(
        from.frame,
        event.clientX - from.clientX,
        event.clientY - from.clientY,
        hiddenPixels(image, banner, from.frame.zoom),
      ),
    );
  }

  function endDrag() {
    drag.current = null;
  }

  return (
    <div ref={rootRef} tabIndex={-1} aria-busy={busy} className="flex flex-col gap-3 font-sans outline-none">
      <p className="text-[13px] leading-snug text-ink-soft">
        Przesuń zdjęcie tak, żeby było widać to, co ważne.
        {shapes.length > 1 && " Kadr działa we wszystkich układach strony."}
      </p>
      <div
        data-testid="cover-frame-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{ aspectRatio: shape.ratio }}
        className="relative w-full cursor-grab touch-none overflow-hidden rounded-2xl bg-line select-none active:cursor-grabbing"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- CDN renditions, sized by the server */}
        <img
          src={imageUrl}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={(event) =>
            setImage({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
          }
          style={coverFrameStyle(draft)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      </div>
      <p role="status" className="text-[13px] font-bold text-ink-soft empty:hidden">
        {wholeImage &&
          (shapes.length > 1
            ? "Tu widać całe zdjęcie. Przybliż je albo wybierz niżej inny układ, żeby je przesunąć."
            : "Widać całe zdjęcie. Przybliż je, żeby je przesunąć.")}
      </p>

      {shapes.length > 1 && (
        <fieldset disabled={busy}>
          <legend className="mb-1.5 text-[13px] font-extrabold text-ink">Podgląd w układach</legend>
          <div className="grid grid-cols-3 items-end gap-2">
            {shapes.map((option) => (
              <label
                key={option.label}
                className="flex cursor-pointer flex-col gap-1 rounded-xl border-2 border-line p-1 text-center text-[12px] font-bold text-ink has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring"
              >
                <input
                  type="radio"
                  name={`${id}-shape`}
                  checked={option.label === shape.label}
                  onChange={() => setShape(option)}
                  className="sr-only"
                />
                <span style={{ aspectRatio: option.ratio }} className="relative block w-full overflow-hidden rounded-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element -- CDN renditions, sized by the server */}
                  <img
                    src={imageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={coverFrameStyle(draft)}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </span>
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {SLIDERS.map(({ key, label, min, max }) => (
        <label key={key} className="flex min-h-11 items-center gap-3 text-[13px] font-extrabold text-ink">
          <span className="w-24 shrink-0">{label}</span>
          <input
            type="range"
            min={min}
            max={max}
            value={draft[key]}
            disabled={busy}
            aria-valuetext={`${draft[key]}%`}
            onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
            className={`min-h-11 min-w-0 flex-1 accent-primary ${FOCUS_RING}`}
          />
        </label>
      ))}

      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className={`${BUTTON} bg-cream text-ink`}>
          Anuluj
        </button>
        <button type="button" disabled={busy} onClick={() => onSave(draft)} className={`${BUTTON} bg-primary text-on-primary`}>
          {busy ? "Zapisywanie…" : "Zapisz kadr"}
        </button>
      </div>
    </div>
  );
}
