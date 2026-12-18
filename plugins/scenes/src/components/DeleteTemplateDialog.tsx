import { useEffect, useId, useRef, useState } from "react";
import { ApiError, MESSAGES, deleteTemplate, type SceneTemplate } from "../domain";

interface DeleteTemplateDialogProps {
  template: SceneTemplate;
  onDeleted: () => void;
  onClose: () => void;
}

/** Confirms and runs a template delete; a refusal is shown inline and the
 * dialog stays open. The native modal traps focus and returns it on close. */
export function DeleteTemplateDialog({ template, onDeleted, onClose }: DeleteTemplateDialogProps) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await deleteTemplate(template.id);
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : MESSAGES.templateDeleteFailed);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      className="confirm"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id={`${id}-title`}>Usunąć szablon?</h2>
      <p id={`${id}-body`}>
        Szablon „{template.name}” zniknie na stałe. Grupy i terminy, które go używają, pokażą scenę grupy albo scenę domyślną.
      </p>
      {error && (
        <p role="alert" className="tc-error">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button type="button" className="tc-ghost-button" onClick={onClose} disabled={busy}>
          Anuluj
        </button>
        <button type="button" className="tc-ghost-button tc-ghost-button--danger" onClick={() => void confirm()} disabled={busy}>
          {busy ? "Usuwanie…" : "Usuń"}
        </button>
      </div>
    </dialog>
  );
}
