import { useState, type ReactNode } from "react";
import { Switch } from "../../components/shared/appComponents";

const SAVE_FAILED = "Nie udało się zapisać zmiany. Spróbuj ponownie.";

/** One mail switch on `/settings`, with an optional icon tile and, for the
 * main switch, a larger title. A change shows at once and is saved by
 * `onSave`; when that rejects, the switch goes back and the message (the
 * server's Polish copy, else a fallback) is shown below the row. */
export function EmailCategoryToggle({
  label,
  hint,
  checked,
  disabled,
  onSave,
  icon,
  main = false,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onSave: (enabled: boolean) => Promise<unknown>;
  icon?: ReactNode;
  main?: boolean;
}) {
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (disabled || saving !== null) return;
    const next = !checked;
    setSaving(next);
    setError(null);
    try {
      await onSave(next);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : SAVE_FAILED);
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 py-3.5">
        {icon && (
          <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-xl text-lg">
            {icon}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <strong className={main ? "font-serif text-lg leading-tight font-extrabold text-ink" : "text-[15.5px] font-extrabold text-ink"}>
            {label}
          </strong>
          <small className="text-[13px] leading-snug text-ink-soft">{hint}</small>
        </div>
        <Switch checked={saving ?? checked} label={label} onChange={() => void toggle()} disabled={disabled} />
      </div>
      {error && (
        <p role="alert" className="mb-3 rounded-2xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}
