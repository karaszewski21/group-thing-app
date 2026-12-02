import { useState, type ReactNode } from "react";
import type { BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload, type SceneImage } from "../domain";
import { FitControls } from "./FitControls";

interface BackgroundSectionProps {
  background: SceneImage | null;
  fit: BackgroundFit | null;
  /** Added to the section (to hide it under another phone tab). */
  className?: string;
  onUpload: (file: File) => void;
  onFit: (next: BackgroundFit, key: "zoom" | "x" | "y") => void;
  /** More controls after the hint (the „Ciemne tło” switch). */
  children?: ReactNode;
}

/** The own scene's background: upload or replace it, then crop it. */
export function BackgroundSection({ background, fit, className = "", onUpload, onFit, children }: BackgroundSectionProps) {
  const [error, setError] = useState<string | null>(null);

  return (
    <section className={`group ${className}`.trim()} aria-labelledby="background-title">
      <h3 id="background-title" className="step">
        Tło
      </h3>
      <div className="btns">
        <label className="outline-button file">
          {background ? "Zmień tło" : "Wgraj tło"}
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
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {background && <FitControls fit={fit} layout="toggle" onChange={onFit} />}
      <p className="hint">JPG, PNG lub WebP, do 15 MB.</p>
      {children}
    </section>
  );
}
