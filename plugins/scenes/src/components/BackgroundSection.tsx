import { useState, type ReactNode } from "react";
import type { BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload, type SceneImage as SceneImageUrls } from "../domain";
import { FitControls } from "./FitControls";
import { SceneImage } from "./Stage";

interface BackgroundSectionProps {
  background: SceneImageUrls | null;
  fit: BackgroundFit | null;
  onUpload: (file: File) => void;
  onFit: (next: BackgroundFit, key: "zoom" | "x" | "y") => void;
  /** More controls at the end (the „Przyciemnij zdjęcie” switch). */
  children?: ReactNode;
}

/** The own scene's photo step: choose or replace it, zoom it (dragging it on the stage moves it). */
export function BackgroundSection({ background, fit, onUpload, onFit, children }: BackgroundSectionProps) {
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <div className="media-row">
        <div className="media-thumb" aria-hidden="true">
          {background && <SceneImage key={background.thumb_url} src={background.thumb_url} fit={fit} />}
        </div>
        <div className="media-row-body">
          <label className="outline-button file">
            {background ? "Zmień zdjęcie" : "Dodaj zdjęcie"}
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
          <p className="hint">JPG, PNG lub WebP, do 15 MB.</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {background && (
        <FitControls fit={fit} layout="zoom" onChange={onFit} />
      )}
      {children}
    </>
  );
}
