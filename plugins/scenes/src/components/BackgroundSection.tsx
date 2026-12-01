import { useId, useState } from "react";
import type { BackgroundFit } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { validateUpload, type OwnerMedia } from "../domain";
import { ModerationTag } from "./AvatarSection";
import { FitControls, Slider } from "./FitControls";

const DIM_MAX = 60;

interface BackgroundSectionProps {
  /** The own background in any moderation status, or null for none. */
  image: OwnerMedia | null;
  /** The file name of this session's upload; „Własne tło” otherwise. */
  fileName: string | null;
  fit: BackgroundFit | null;
  dim: number;
  /** Added to the section (to hide it under another phone tab). */
  className?: string;
  onUpload: (file: File) => void;
  onRemove: () => void;
  onFit: (next: BackgroundFit, key: "zoom" | "x" | "y") => void;
  onDim: (dim: number) => void;
}

function statusText(image: OwnerMedia): string | null {
  if (image.status === "APPROVED") return "Widoczne od razu. Admin może je odrzucić.";
  if (image.status === "REJECTED") return "Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.";
  return null;
}

/** The organizer's own scene background: upload, replace, delete, crop and
 * dim; crop and dim only while the background is not rejected. */
export function BackgroundSection({
  image,
  fileName,
  fit,
  dim,
  className = "",
  onUpload,
  onRemove,
  onFit,
  onDim,
}: BackgroundSectionProps) {
  const [error, setError] = useState<string | null>(null);
  const dimHintId = useId();

  const fileInput = (label: string) => (
    <label className="outline-button file">
      {label}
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
  );

  const text = image ? statusText(image) : null;
  // A rejected background is not shown, so its crop and dim would change nothing.
  const adjustable = image !== null && image.status !== "REJECTED";

  return (
    <section className={`group ${className}`.trim()} aria-labelledby="background-title">
      <h3 id="background-title" className="step">
        Tło
      </h3>
      {image ? (
        <>
          <div className="media-row">
            <div className="avatar avatar--thumb">
              <img className="media-thumb" src={image.thumb_url} alt="" />
            </div>
            <div className="media-status">
              <b>{fileName ?? "Własne tło"}</b> <ModerationTag status={image.status} />
              {text && <p className="hint">{text}</p>}
            </div>
          </div>
          <div className="btns">
            {fileInput("Zmień zdjęcie")}
            <button type="button" className="outline-button outline-button--danger" onClick={onRemove}>
              Usuń tło
            </button>
          </div>
        </>
      ) : (
        <>
          {fileInput("Wgraj tło")}
          <p className="hint">JPG, PNG lub WebP, do 15 MB. Bez własnego tła scena pokazuje tło szablonu.</p>
        </>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {adjustable && (
        <>
          <FitControls fit={fit} layout="toggle" onChange={onFit} />
          <Slider
            label="Przyciemnienie"
            value={dim}
            min={0}
            max={DIM_MAX}
            step={1}
            display={`${dim}%`}
            describedBy={dimHintId}
            onChange={onDim}
          />
          <p id={dimHintId} className="hint">
            0–60%. Przy przyciemnieniu miejsca dostają jasną podkładkę.
          </p>
        </>
      )}
    </section>
  );
}
