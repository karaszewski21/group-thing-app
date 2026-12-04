import { useCallback, useEffect, useId, useMemo, useState, type ComponentType } from "react";
import { Link, useParams } from "react-router-dom";
import { SCENE_CATEGORY_LABELS, type SceneCategory } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { AvatarSection } from "../components/AvatarSection";
import { BackgroundSection } from "../components/BackgroundSection";
import { NumberField, SceneEditor, type OwnTab, type SceneValue } from "../components/SceneEditor";
import {
  ApiError,
  MESSAGES,
  getOwnScene,
  getTemplate,
  ownSceneAutosave,
  templateAutosave,
  validateUpload,
  type EditableScene,
  type OwnScene,
  type SceneAutosaveAdapter,
  type SceneTemplate,
} from "../domain";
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

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

type Adapter<T> = SceneAutosaveAdapter<T, T, "avatar">;

interface EditorProps<T> {
  initial: T;
  adapter: (id: string) => Adapter<T>;
  onReload: () => void;
}

/** What differs between the admin template editor and a user's own scene. */
interface EditorMode<T extends EditableScene> {
  load: (id: string) => Promise<T>;
  loadFailed: string;
  adapter: (id: string) => Adapter<T>;
  /** Why the scene cannot be edited, or null. */
  locked: (scene: T) => string | null;
  /** „← Sceny”: the admin page has no host chrome around it. */
  backLink: boolean;
  /** The visible fields and their grouping. */
  Editor: ComponentType<EditorProps<T>>;
}

type PageState<T> = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; scene: T };

/** The scene editor: an admin template (`/templates/:id`) or the caller's own scene (`/mine/:id`). */
export function TemplateEditPage({ mode = "admin" }: { mode?: "admin" | "own" }) {
  return mode === "own" ? <EditPage mode={OWN_MODE} /> : <EditPage mode={ADMIN_MODE} />;
}

function EditPage<T extends EditableScene>({ mode }: { mode: EditorMode<T> }) {
  const { id = "" } = useParams<{ id: string }>();
  const [state, setState] = useState<PageState<T>>({ kind: "loading" });
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    let active = true;
    mode.load(id).then(
      (scene) => active && setState({ kind: "ready", scene }),
      (error: unknown) =>
        active &&
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : mode.loadFailed,
        }),
    );
    return () => {
      active = false;
    };
  }, [id, loads, mode]);

  const reload = () => {
    setState({ kind: "loading" });
    setLoads((n) => n + 1);
  };

  const locked = state.kind === "ready" ? mode.locked(state.scene) : null;
  const Editor = mode.Editor;

  return (
    <main className="page">
      {mode.backLink && (
        <Link to="/" className="back">
          ← Sceny
        </Link>
      )}
      {state.kind === "loading" && <p className="hint">Wczytywanie…</p>}
      {state.kind === "error" && (
        <p role="alert" className="tc-error">
          {state.message}
        </p>
      )}
      {locked && (
        <p role="alert" className="tc-error">
          {locked}
        </p>
      )}
      {state.kind === "ready" && !locked && <Editor key={loads} initial={state.scene} adapter={mode.adapter} onReload={reload} />}
    </main>
  );
}

/** The draft, its autosave queue and the text-field errors of one editor. */
function useSceneDraft<T extends EditableScene>(initial: T, makeAdapter: (id: string) => Adapter<T>) {
  const [draft, setDraft] = useState(initial);

  const onMedia = useCallback((saved: T) => {
    setDraft((current) => ({
      ...current,
      background: saved.background,
      background_fit: saved.background_fit,
      avatar: saved.avatar,
      avatar_uploaded: saved.avatar_uploaded,
    }));
  }, []);
  const adapter = useMemo(() => makeAdapter(initial.id), [makeAdapter, initial.id]);
  const autosave = useSceneAutosave({
    initial,
    token: initial.updated_at,
    adapter,
    onMedia,
  });

  function update(patch: Partial<T>, timing: SaveTiming) {
    const next = { ...draft, ...patch };
    setDraft(next);
    // An invalid text stays on screen with its error; it is sent once fixed.
    if (nameError(next.name) === null && roleError(next.organizer_role) === null) autosave.save(next, timing);
  }

  return {
    draft,
    update,
    autosave,
    name: nameError(draft.name),
    role: roleError(draft.organizer_role),
  };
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

function TextField({
  label,
  value,
  error,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  error: string | null;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="tc-input"
        type="text"
        placeholder={placeholder}
        value={value}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function CategoryField({ value, onChange }: { value: SceneCategory; onChange: (value: SceneCategory) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Kategoria</label>
      <select id={id} className="tc-select" value={value} onChange={(event) => onChange(event.target.value as SceneCategory)}>
        {SCENE_CATEGORY_LABELS.map(([category, label]) => (
          <option key={category} value={category}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TemplateEditor({ initial, adapter, onReload }: EditorProps<SceneTemplate>) {
  const { draft, update, autosave, name, role } = useSceneDraft(initial, adapter);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);

  const scene: SceneValue = { layout: draft.layout, fit: draft.background_fit };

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
        <TextField label="Nazwa" value={draft.name} error={name} onChange={(value) => update({ name: value }, "debounced")} />
        <CategoryField value={draft.category} onChange={(category) => update({ category }, "now")} />
        <TextField
          label="Rola organizatora"
          placeholder="np. prowadzący"
          value={draft.organizer_role ?? ""}
          error={role}
          onChange={(value) => update({ organizer_role: value }, "debounced")}
        />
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

const ROLE_SUGGESTIONS = ["gospodarz", "trener", "prowadząca", "opiekun"];

/** „Jak podpisać organizatora?”: free text with a few one-tap suggestions. */
function RoleField({ value, error, onChange }: { value: string; error: string | null; onChange: (value: string) => void }) {
  return (
    <div className="field">
      <TextField label="Jak podpisać organizatora?" placeholder="np. gospodarz" value={value} error={error} onChange={onChange} />
      <div className="chips" role="group" aria-label="Podpowiedzi">
        {ROLE_SUGGESTIONS.map((role) => (
          <button key={role} type="button" className="chip" aria-pressed={value.trim() === role} onClick={() => onChange(role)}>
            {role}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * A user's own scene inside the host's scene editor page, which shows the
 * name, the save status and „Usuń scenę”; the plugin shows only errors.
 */
function OwnSceneEditor({ initial, adapter, onReload }: EditorProps<OwnScene>) {
  const { draft, update, autosave, name, role } = useSceneDraft(initial, adapter);
  const [tab, setTab] = useState<OwnTab>(initial.background ? "layout" : "background");
  const metaId = useId();
  const hidden = (section: OwnTab) => (tab === section ? "" : "tab-hidden");

  return (
    <div className="edit edit--own">
      {autosave.status === "error" && (
        <div role="alert" className="banner">
          <span>{sentence(autosave.message ?? MESSAGES.saveFailed)}</span>
          <button type="button" className="tc-ghost-button" onClick={autosave.retry}>
            Ponów
          </button>
        </div>
      )}
      {autosave.status === "conflict" && (
        <div role="alert" className="banner">
          <span>{autosave.message ?? MESSAGES.conflict}</span>
          <button type="button" className="tc-ghost-button" onClick={onReload}>
            Odśwież
          </button>
        </div>
      )}

      <SceneEditor
        variant="own"
        showFit={false}
        value={{ layout: draft.layout, fit: draft.background_fit }}
        onChange={(next, timing) => update({ layout: next.layout, background_fit: next.fit }, timing)}
        background={draft.background?.url ?? null}
        dark={draft.dark}
        tabs={{ current: tab, onChange: setTab }}
        saving={autosave.status === "saving"}
        onUploadBackground={(file) => {
          autosave.upload("background", file);
          setTab("layout");
        }}
        layoutClassName={hidden("layout")}
        panelStart={
          <BackgroundSection
            className={hidden("background")}
            background={draft.background}
            fit={draft.background_fit}
            onUpload={(file) => autosave.upload("background", file)}
            onFit={(background_fit) => update({ background_fit }, "debounced")}
          >
            <Switch
              label="Przyciemnij zdjęcie"
              hint="Kółka gości będą lepiej widoczne."
              checked={draft.dark}
              onChange={(dark) => update({ dark }, "now")}
            />
          </BackgroundSection>
        }
      >
        <section className={`card ${hidden("meta")}`.trim()} aria-labelledby={metaId}>
          <h3 id={metaId} className="card-title">
            Opis
          </h3>
          <TextField label="Nazwa sceny" value={draft.name} error={name} onChange={(value) => update({ name: value }, "debounced")} />
          <CategoryField value={draft.category} onChange={(category) => update({ category }, "now")} />
          <RoleField value={draft.organizer_role ?? ""} error={role} onChange={(value) => update({ organizer_role: value }, "debounced")} />
        </section>
        <AvatarSection
          className={hidden("avatar")}
          compact
          name={draft.name}
          title="Kafel"
          uploadLabel="Wybierz własny obrazek"
          background={draft.background}
          fit={draft.background_fit}
          uploaded={draft.avatar_uploaded ? draft.avatar : null}
          onUpload={(file) => autosave.upload("avatar", file)}
          onUseBackground={() => autosave.clear("avatar")}
        />
      </SceneEditor>
    </div>
  );
}

const ADMIN_MODE: EditorMode<SceneTemplate> = {
  load: getTemplate,
  loadFailed: MESSAGES.templateLoadFailed,
  adapter: templateAutosave,
  locked: () => null,
  backLink: true,
  Editor: TemplateEditor,
};

const OWN_MODE: EditorMode<OwnScene> = {
  load: getOwnScene,
  loadFailed: MESSAGES.ownLoadFailed,
  adapter: ownSceneAutosave,
  locked: (scene) => (scene.blocked ? MESSAGES.blocked : null),
  backLink: false,
  Editor: OwnSceneEditor,
};
