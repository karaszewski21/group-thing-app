import { Pencil } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useOwnerPageEditing } from "./ownerPageEditing";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { RichTextEditor } from "./RichTextEditor";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const MAX_NAME_LENGTH = 255;
const MAX_ABOUT_LENGTH = 1000;
const SAVE_FALLBACK = "Nie udało się zapisać. Spróbuj ponownie.";

/** The owner's small pencil next to a text, with a 44 px hit area; `light`
 * over a photo or a colored band. */
function EditButton({ label, onClick, light = false }: { label: string; onClick: () => void; light?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      onClick={onClick}
      className={`relative flex h-8 w-8 flex-none items-center justify-center rounded-full text-primary-fg after:absolute after:-inset-1.5 after:content-[''] ${
        light ? "bg-paper/95 shadow-md hover:bg-paper" : "bg-primary-soft hover:bg-line"
      } ${FOCUS_RING}`}
    >
      <Pencil aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.2} />
    </button>
  );
}

interface TextEditSheetProps {
  /** The sheet's title and the field's name. */
  label: string;
  hint?: string;
  initial: string;
  multiline: boolean;
  /** An empty value is refused ("Podaj nazwę."). */
  required: boolean;
  maxLength: number;
  /** Rejects with a Polish message; the sheet then stays open. */
  onSave: (value: string) => Promise<void>;
  onClose: () => void;
}

/** The sheet the owner's ✏️ opens, like 📷 and "Zmień design" (on a wide
 * screen a panel on the right): the field under the title, the hint, then
 * "Anuluj" and "Zapisz". A multiline one is the description with its
 * formatting toolbar and the character count. */
export function TextEditSheet({ label, hint, initial, multiline, required, maxLength, onSave, onClose }: TextEditSheetProps) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const empty = required && value.trim() === "";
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
    <ModalSheet title={label} size="side" onClose={() => (saving ? undefined : onClose())}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        aria-busy={saving}
        className="flex flex-col gap-2 font-sans text-ink"
      >
        <label htmlFor={fieldId} className="sr-only">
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
            className={`min-h-14 w-full rounded-2xl border-2 bg-paper px-3.5 font-serif text-[22px] font-bold text-ink outline-none ${
              empty ? "border-danger" : "border-primary"
            }`}
          />
        )}
        {(empty || error) && (
          <p id={errorId} role="alert" className="text-[13px] font-bold text-danger">
            {empty ? "Podaj nazwę." : error}
          </p>
        )}
        <p id={hintId} className="flex justify-between gap-3 text-[12.5px] text-ink-soft">
          <span>{hint}</span>
          {multiline && (
            <span className="flex-none">
              {value.length}/{maxLength}
            </span>
          )}
        </p>
        <div className="sticky -bottom-5 mt-2 -mb-5 flex gap-2.5 bg-paper pt-3 pb-5 lg:bottom-0 lg:mb-0 lg:pb-6">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className={`min-h-[52px] rounded-full border-[1.5px] border-line bg-paper px-5 text-[16px] font-extrabold text-ink disabled:opacity-50 ${FOCUS_RING}`}
          >
            Anuluj
          </button>
          <button
            type="submit"
            aria-disabled={empty || saving}
            aria-describedby={empty ? errorId : undefined}
            className={`min-h-[52px] flex-1 rounded-full bg-primary px-5 text-[16px] font-extrabold text-on-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ${FOCUS_RING}`}
          >
            {saving ? "Zapisywanie…" : "Zapisz"}
          </button>
        </div>
      </form>
    </ModalSheet>
  );
}

/** The page's name (`children`, the heading) with the owner's ✏️ right
 * after it, which opens the name's sheet. `className` lays out the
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
  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <div className="min-w-0">{children}</div>
      <EditButton label={editing.name.editLabel} light={light} onClick={() => setOpen(true)} />
      {open && (
        <TextEditSheet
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
      )}
    </div>
  );
}

/** The page's description (`children`) with the owner's ✏️, or for an
 * empty one the owner's "Dodaj opis"; either opens the description's sheet. */
export function EditableAbout({ value, className = "", children }: { value: string | null; className?: string; children: ReactNode }) {
  const editing = useOwnerPageEditing();
  const [open, setOpen] = useState(false);
  if (!editing) return <>{children}</>;
  const text = value?.trim() ?? "";
  const sheet = open && (
    <TextEditSheet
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
  if (!text) {
    return (
      <>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line bg-paper/85 px-4 text-[14px] font-extrabold text-primary-fg ${FOCUS_RING}`}
        >
          <Pencil aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
          {editing.about.addLabel}
        </button>
        {sheet}
      </>
    );
  }
  return (
    <div className={`flex items-start gap-2 ${className}`}>
      <div className="min-w-0 flex-1">{children}</div>
      <EditButton label={editing.about.editLabel} onClick={() => setOpen(true)} />
      {sheet}
    </div>
  );
}
