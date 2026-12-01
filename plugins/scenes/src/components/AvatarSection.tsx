import { useState } from "react";
import type { BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload, type ModerationStatus, type SceneAvatar, type SceneImage as SceneImageUrls } from "../domain";
import { SceneImage } from "./Stage";

interface AvatarSectionProps {
  /** The template name, shown in the term-tile preview. */
  name: string;
  background: SceneImageUrls | null;
  /** The background's current (possibly unsaved) framing. */
  fit: BackgroundFit | null;
  /** The uploaded avatar, or null when the avatar comes from the background. */
  uploaded: SceneAvatar | null;
  /** The uploaded avatar's moderation status (organizer page only). */
  status?: ModerationStatus;
  title?: string;
  uploadLabel?: string;
  /** Added to the section (to hide it under another phone tab). */
  className?: string;
  onUpload: (file: File) => void;
  onUseBackground: () => void;
}

/** „Odrzucone” (danger) or „W weryfikacji” (warn); nothing for an approved image. */
export function ModerationTag({ status }: { status: ModerationStatus | undefined }) {
  if (status === "REJECTED") return <span className="tag tag--danger">Odrzucone</span>;
  if (status === "PENDING" || status === "NEEDS_REVIEW") return <span className="tag tag--warn">W weryfikacji</span>;
  return null;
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
  status,
  title = "Awatar",
  uploadLabel = "Wgraj inny awatar",
  className = "",
  onUpload,
  onUseBackground,
}: AvatarSectionProps) {
  const [error, setError] = useState<string | null>(null);
  const src = uploaded?.thumb_url ?? background?.thumb_url ?? null;
  const avatarFit = uploaded ? null : fit;

  return (
    <section className={`group ${className}`.trim()} aria-labelledby="avatar-title">
      <h3 id="avatar-title" className="step">
        {title}
      </h3>
      {uploaded && status && (
        <div className="media-status">
          <b>Własny awatar</b> <ModerationTag status={status} />
          {status === "REJECTED" && <p className="hint">Admin odrzucił ten obraz. Kafelki pokazują tło sceny. Wgraj inny.</p>}
        </div>
      )}
      <p className="hint">
        {uploaded
          ? "Awatar jest wgrany osobno."
          : background
            ? "Awatar to tło sceny w obecnym kadrze."
            : "Bez tła i awatara kafelki pokazują znak Gooo."}
      </p>
      <div className="avatar-previews">
        <Avatar src={src} fit={avatarFit} className="avatar--tile" />
        <Avatar src={src} fit={avatarFit} className="avatar--card" />
        <div className="tile-preview" role="group" aria-label="Podgląd kafelka terminu">
          <Avatar src={src} fit={avatarFit} className="avatar--tile" />
          <div>
            <b>{name.trim() || "Scena"}</b>
            <span className="hint">sob., 10:00 · 8 osób</span>
          </div>
        </div>
      </div>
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
            Użyj tła sceny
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
