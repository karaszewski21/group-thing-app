import { useState } from "react";
import type { BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload, type SceneAvatar, type SceneImage as SceneImageUrls } from "../domain";
import { SceneImage } from "./Stage";

interface AvatarSectionProps {
  /** The template name, shown in the term-tile preview. */
  name: string;
  background: SceneImageUrls | null;
  /** The background's current (possibly unsaved) framing. */
  fit: BackgroundFit | null;
  /** The uploaded avatar, or null when the avatar comes from the background. */
  uploaded: SceneAvatar | null;
  title?: string;
  uploadLabel?: string;
  /** Added to the section (to hide it under another phone tab). */
  className?: string;
  /** The own scene's card: only the term-tile preview, in plain words. */
  compact?: boolean;
  onUpload: (file: File) => void;
  onUseBackground: () => void;
}

function Avatar({ src, fit, className }: { src: string | null; fit: BackgroundFit | null; className: string }) {
  return (
    <div className={`avatar ${className}`}>
      {src ? <SceneImage key={src} src={src} fit={fit} /> : <span className="avatar-brand">G</span>}
    </div>
  );
}

/** The 4:5 scene avatar shown on term tiles and group cards. */
export function AvatarSection({
  name,
  background,
  fit,
  uploaded,
  title = "Awatar",
  uploadLabel = "Wgraj inny awatar",
  className = "",
  compact = false,
  onUpload,
  onUseBackground,
}: AvatarSectionProps) {
  const [error, setError] = useState<string | null>(null);
  const src = uploaded?.thumb_url ?? background?.thumb_url ?? null;
  const avatarFit = uploaded ? null : fit;
  const tilePreview = (
    <div className="tile-preview" role="group" aria-label="Podgląd kafelka terminu">
      <Avatar src={src} fit={avatarFit} className="avatar--tile" />
      <div>
        <b>{name.trim() || "Scena"}</b>
        <span className="hint">sob., 10:00 · 8 osób</span>
      </div>
    </div>
  );

  return (
    <section className={`${compact ? "card" : "group"} ${className}`.trim()} aria-labelledby="avatar-title">
      <h3 id="avatar-title" className={compact ? "card-title" : "step"}>
        {title}
      </h3>
      {compact ? (
        <>
          <p className="hint">{uploaded ? "Na kaflu terminu jest Twój obrazek." : "Na kaflu terminu jest kadr ze zdjęcia sceny."}</p>
          {tilePreview}
        </>
      ) : (
        <>
          <p className="hint">
            {uploaded
              ? "Awatar jest wgrany osobno."
              : background
                ? "Awatar to tło sceny w obecnym kadrze."
                : "Bez tła i awatara kafelki pokazują awatar systemowy."}
          </p>
          <div className="avatar-previews">
            <Avatar src={src} fit={avatarFit} className="avatar--tile" />
            <Avatar src={src} fit={avatarFit} className="avatar--card" />
            {tilePreview}
          </div>
        </>
      )}
      <div className="btns">
        <label className="outline-button file">
          {uploadLabel}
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
        {uploaded && (
          <button type="button" className="outline-button" onClick={onUseBackground}>
            {compact ? "Użyj kadru ze zdjęcia" : "Użyj tła sceny"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </section>
  );
}
