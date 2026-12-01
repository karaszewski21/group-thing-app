import { useId, useState } from "react";
import { OFFSET_RANGE, ZOOM_RANGE, type BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";

const NO_FIT: BackgroundFit = { zoom: 1, x: 0, y: 0 };

export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  disabled,
  describedBy,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  disabled?: boolean;
  describedBy?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="range">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id}>{display}</output>
    </div>
  );
}

interface FitControlsProps {
  fit: BackgroundFit | null;
  disabled?: boolean;
  /** "all": zoom and both offsets; "toggle": „Kadrowanie” picks one offset slider, then the zoom. */
  layout?: "all" | "toggle";
  /** `key` names the slider, so one slider's moves can be one undo step. */
  onChange: (next: BackgroundFit, key: "zoom" | "x" | "y") => void;
}

/** The background framing sliders: zoom and the horizontal and vertical offset. */
export function FitControls({ fit: value, disabled = false, layout = "all", onChange }: FitControlsProps) {
  const fit = value ?? NO_FIT;
  const [axis, setAxis] = useState<"x" | "y">("x");

  const offset = (key: "x" | "y") => (
    <Slider
      key={key}
      label={key === "x" ? "Poziomo" : "Pionowo"}
      value={fit[key]}
      min={OFFSET_RANGE.min}
      max={OFFSET_RANGE.max}
      step={0.01}
      display={String(Math.round(fit[key] * 100))}
      disabled={disabled}
      onChange={(next) => onChange({ ...fit, [key]: next }, key)}
    />
  );
  const zoom = (
    <Slider
      label="Powiększenie"
      value={fit.zoom}
      min={ZOOM_RANGE.min}
      max={ZOOM_RANGE.max}
      step={0.01}
      display={`${Math.round(fit.zoom * 100)}%`}
      disabled={disabled}
      onChange={(next) => onChange({ ...fit, zoom: next }, "zoom")}
    />
  );

  if (layout === "all") {
    return (
      <>
        {zoom}
        {offset("x")}
        {offset("y")}
      </>
    );
  }
  return (
    <>
      <div className="kv">
        <span>Kadrowanie</span>
        <div className="toggle toggle--small" role="group" aria-label="Kadrowanie">
          <button type="button" aria-pressed={axis === "x"} onClick={() => setAxis("x")}>
            Poziomo
          </button>
          <button type="button" aria-pressed={axis === "y"} onClick={() => setAxis("y")}>
            Pionowo
          </button>
        </div>
      </div>
      {offset(axis)}
      {zoom}
    </>
  );
}
