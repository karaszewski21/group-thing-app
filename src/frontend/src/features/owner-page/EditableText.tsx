import { Pencil } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useOwnerPageEditing } from "./ownerPageEditing";
import { RichTextEditor } from "./RichTextEditor";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const MAX_NAME_LENGTH = 255;
const MAX_ABOUT_LENGTH = 1000;
const SAVE_FALLBACK = "Nie udało się zapisać. Spróbuj ponownie.";

/** The owner's pencil next to a text; `light` over a photo or a colored band. */
function EditButton({ label, onClick, light = false }: { label: string; onClick: () => void; light?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex h-10 w-10 flex-none items-center justify-center rounded-full text-primary-fg ${
        light ? "bg-paper/95 shadow-md hover:bg-paper" : "bg-primary-soft hover:bg-line"
      } ${FOCUS_RING}`}
    >
      <Pencil aria-hidden="true" className="h-[17px] w-[17px]" strokeWidth={2.2} />
    </button>
  );
}

interface InlineEditorProps {
  label: string;
  hint?: string;
  initial: string;
  multiline: boolean;
  /** An empty value is refused ("Podaj nazwę."). */
  required: boolean;
  maxLength: number;
  /** Rejects with a Polish message; the editor then stays open. */
  onSave: (value: string) => Promise<void>;
  onClose: () => void;
}

/** A field in place of the text with "Anuluj" and "Zapisz"; a multiline one
 * is the description with its formatting toolbar. It sits on a paper card,
 * so it reads the same on a photo or a colored band. */
function InlineEditor({ label, hint, initial, multiline, required, maxLength, onSave, onClose }: InlineEditorProps) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const empty = required && value.trim() === "";
  const field = `w-full rounded-2xl border-2 bg-paper px-3.5 text-ink outline-none ${empty ? "border-danger" : "border-primary"}`;
  const describedBy = [empty || error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;

  async function save() {
    if (empty || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(value.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : SAVE_FALLBACK);
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) {
          event.preventDefault();
          onClose();
        }
      }}
      className="w-full rounded-3xl bg-paper p-3.5 text-left font-sans text-ink shadow-md"
    >
      <label htmlFor={fieldId} className="mb-1 block text-[13px] font-extrabold text-ink-soft">
        {label}
      </label>
      {multiline ? (
        <RichTextEditor
          id={fieldId}
          value={value}
          maxLength={maxLength}
          disabled={saving}
          describedBy={describedBy}
          onChange={setValue}
        />
      ) : (
        <input
          id={fieldId}
          autoFocus
          value={value}
          maxLength={maxLength}
          disabled={saving}
          aria-invalid={empty}
          aria-describedby={describedBy}
          onChange={(event) => setValue(event.target.value)}
          className={`${field} min-h-[52px] font-serif text-[20px] font-bold`}
        />
      )}
      {(empty || error) && (
        <p id={errorId} role="alert" className="mt-1.5 text-[13px] font-bold text-danger">
          {empty ? "Podaj nazwę." : error}
        </p>
      )}
      <p id={hintId} className="mt-1.5 text-[12.5px] text-ink-soft">
        {hint}
        {multiline && (
          <span className="float-right">
            {value.length}/{maxLength}
          </span>
        )}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          className={`min-h-11 rounded-full border-[1.5px] border-line bg-paper px-5 text-[14px] font-extrabold text-ink disabled:opacity-50 ${FOCUS_RING}`}
        >
          Anuluj
        </button>
        <button
          type="submit"
          aria-disabled={empty || saving}
          aria-describedby={empty ? errorId : undefined}
          className={`min-h-11 flex-1 rounded-full bg-primary px-5 text-[14px] font-extrabold text-on-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${FOCUS_RING}`}
        >
          {saving ? "Zapisywanie…" : "Zapisz"}
        </button>
      </div>
    </form>
  );
}

/** The page's name (`children`, the heading) with the owner's ✏️ right
 * after it; the name is then edited in place. `className` lays out the
 * heading and ✏️; `light` is for a name over a photo or a colored band. */
export function EditableName({
  value,
  className = "",
  light = false,
  children,
}: {
  value: string;
  className?: string;
  light?: boolean;
  children: ReactNode;
}) {
  const editing = useOwnerPageEditing();
  const [open, setOpen] = useState(false);
  if (!editing) return <>{children}</>;
  if (open) {
    return (
      <InlineEditor
        label={editing.name.label}
        hint={editing.name.hint}
        initial={value}
        multiline={false}
        required
        maxLength={MAX_NAME_LENGTH}
        onSave={async (name) => {
          await editing.name.save(name);
          setOpen(false);
          editing.notify("Zapisano nazwę");
        }}
        onClose={() => setOpen(false)}
      />
    );
  }
  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <div className="min-w-0">{children}</div>
      <EditButton label={editing.name.editLabel} light={light} onClick={() => setOpen(true)} />
    </div>
  );
}

/** The page's description (`children`) with the owner's ✏️, or for an
 * empty one the owner's "Dodaj opis"; it is then edited in place. */
export function EditableAbout({ value, className = "", children }: { value: string | null; className?: string; children: ReactNode }) {
  const editing = useOwnerPageEditing();
  const [open, setOpen] = useState(false);
  if (!editing) return <>{children}</>;
  const text = value?.trim() ?? "";
  if (open) {
    return (
      <InlineEditor
        label={editing.about.label}
        hint={editing.about.placeholder}
        initial={text}
        multiline
        required={false}
        maxLength={MAX_ABOUT_LENGTH}
        onSave={async (about) => {
          await editing.about.save(about || null);
          setOpen(false);
          editing.notify("Zapisano opis");
        }}
        onClose={() => setOpen(false)}
      />
    );
  }
  if (!text) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line bg-paper/85 px-4 text-[14px] font-extrabold text-primary-fg ${FOCUS_RING}`}
      >
        <Pencil aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
        {editing.about.addLabel}
      </button>
    );
  }
  return (
    <div className={`flex items-start gap-2 ${className}`}>
      <div className="min-w-0 flex-1">{children}</div>
      <EditButton label={editing.about.editLabel} onClick={() => setOpen(true)} />
    </div>
  );
}
