import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { SCENE_CATEGORY_LABELS, type SceneCategory } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { AvatarSection } from "../components/AvatarSection";
import { NumberField, SceneEditor, type SceneValue } from "../components/SceneEditor";
import { ApiError, MESSAGES, getTemplate, templateAutosave, validateUpload, type SceneTemplate } from "../domain";
import { useSceneAutosave, type SaveTiming } from "../hooks/useSceneAutosave";

const NAME_MAX = 80;
const ROLE_MAX = 40;
const SORT_MAX = 999;

const charCount = (value: string) => [...value].length;

function nameError(name: string): string | null {
  const length = charCount(name.trim());
  return length < 1 || length > NAME_MAX ? "Nazwa sceny musi mieć od 1 do 80 znaków." : null;
}

function roleError(role: string | null): string | null {
  return charCount((role ?? "").trim()) > ROLE_MAX ? "Rola organizatora może mieć najwyżej 40 znaków." : null;
}

type PageState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; template: SceneTemplate };

export function TemplateEditPage() {
  const { id = "" } = useParams<{ id: string }>();
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    let active = true;
    getTemplate(id).then(
      (template) => active && setState({ kind: "ready", template }),
      (error: unknown) =>
        active &&
        setState({ kind: "error", message: error instanceof ApiError ? error.message : MESSAGES.templateLoadFailed }),
    );
    return () => {
      active = false;
    };
  }, [id, loads]);

  const reload = () => {
    setState({ kind: "loading" });
    setLoads((n) => n + 1);
  };

  return (
    <main className="page">
      <Link to="/" className="back">
        ← Sceny
      </Link>
      {state.kind === "loading" && <p className="hint">Wczytywanie…</p>}
      {state.kind === "error" && (
        <p role="alert" className="tc-error">
          {state.message}
        </p>
      )}
      {state.kind === "ready" && <TemplateEditor key={loads} initial={state.template} onReload={reload} />}
    </main>
  );
}

function Switch({
  label,
  checked,
  disabled,
  hint,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  hint?: string;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

function TemplateEditor({ initial, onReload }: { initial: SceneTemplate; onReload: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const nameId = useId();
  const roleId = useId();
  const categoryId = useId();

  const onMedia = useCallback((saved: SceneTemplate) => {
    setDraft((current) => ({
      ...current,
      background: saved.background,
      background_fit: saved.background_fit,
      avatar: saved.avatar,
      avatar_uploaded: saved.avatar_uploaded,
    }));
  }, []);
  const adapter = useMemo(() => templateAutosave(initial.id), [initial.id]);
  const autosave = useSceneAutosave({ initial, token: initial.updated_at, adapter, onMedia });

  function update(patch: Partial<SceneTemplate>, timing: SaveTiming) {
    const next = { ...draft, ...patch };
    setDraft(next);
    // An invalid text stays on screen with its error; it is sent once fixed.
    if (nameError(next.name) === null && roleError(next.organizer_role) === null) autosave.save(next, timing);
  }

  const scene: SceneValue = { layout: draft.layout, fit: draft.background_fit };
  const name = nameError(draft.name);
  const role = roleError(draft.organizer_role);

  return (
    <div className="edit">
      <header className="page-head">
        <h1>{draft.name.trim() || "Scena"}</h1>
        <div className="save-status" aria-live="polite">
          {autosave.message && <span>{autosave.message}</span>}
          {autosave.status === "error" && (
            <button type="button" className="tc-ghost-button" onClick={autosave.retry}>
              Ponów
            </button>
          )}
          {autosave.status === "conflict" && (
            <button type="button" className="tc-ghost-button" onClick={onReload}>
              Odśwież
            </button>
          )}
        </div>
      </header>

      <section className="group meta" aria-label="Dane szablonu">
        <div className="field">
          <label htmlFor={nameId}>Nazwa</label>
          <input
            id={nameId}
            className="tc-input"
            type="text"
            value={draft.name}
            aria-invalid={name !== null}
            aria-describedby={name ? `${nameId}-error` : undefined}
            onChange={(event) => update({ name: event.target.value }, "debounced")}
          />
          {name && (
            <p id={`${nameId}-error`} role="alert" className="field-error">
              {name}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={categoryId}>Kategoria</label>
          <select
            id={categoryId}
            className="tc-select"
            value={draft.category}
            onChange={(event) => update({ category: event.target.value as SceneCategory }, "now")}
          >
            {SCENE_CATEGORY_LABELS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={roleId}>Rola organizatora</label>
          <input
            id={roleId}
            className="tc-input"
            type="text"
            placeholder="np. prowadzący"
            value={draft.organizer_role ?? ""}
            aria-invalid={role !== null}
            aria-describedby={role ? `${roleId}-error` : undefined}
            onChange={(event) => update({ organizer_role: event.target.value }, "debounced")}
          />
          {role && (
            <p id={`${roleId}-error`} role="alert" className="field-error">
              {role}
            </p>
          )}
        </div>
        <NumberField
          label="Kolejność"
          value={draft.sort_order}
          min={0}
          max={SORT_MAX}
          error="Kolejność musi być liczbą od 0 do 999."
          onCommit={(sort_order) => update({ sort_order }, "debounced")}
        />
        <Switch
          label="Opublikowany"
          checked={draft.is_published}
          disabled={draft.is_default}
          hint={draft.is_default ? "To domyślna scena. Najpierw wybierz inną w ustawieniach." : undefined}
          onChange={(is_published) => update({ is_published }, "now")}
        />
        <Switch label="Ciemne tło" checked={draft.dark} onChange={(dark) => update({ dark }, "now")} />
        <div className="field">
          <label className="tc-primary-button file">
            Wgraj tło
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                const problem = validateUpload(file);
                setBackgroundError(problem);
                if (!problem) autosave.upload("background", file);
              }}
            />
          </label>
          <p className="hint">JPG, PNG lub WebP, do 15 MB. Nowe tło zeruje kadrowanie.</p>
          {backgroundError && (
            <p role="alert" className="field-error">
              {backgroundError}
            </p>
          )}
        </div>
      </section>

      <SceneEditor
        value={scene}
        onChange={(next, timing) => update({ layout: next.layout, background_fit: next.fit }, timing)}
        background={draft.background?.url ?? null}
        dark={draft.dark}
      />

      <AvatarSection
        name={draft.name}
        background={draft.background}
        fit={draft.background_fit}
        uploaded={draft.avatar_uploaded ? draft.avatar : null}
        onUpload={(file) => autosave.upload("avatar", file)}
        onUseBackground={() => autosave.clear("avatar")}
      />
    </div>
  );
}
