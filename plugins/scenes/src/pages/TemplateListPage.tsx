import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  SCENE_CATEGORY_LABELS,
  defaultLayout,
  seatCountLabel,
} from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { ApiError, MESSAGES, createTemplate, listTemplates, type SceneTemplate } from "../domain";
import { DeleteTemplateDialog } from "../components/DeleteTemplateDialog";
import { Stage } from "../components/Stage";

type ListState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; templates: SceneTemplate[] };

const errorText = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback);

export function TemplateListPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SceneTemplate | null>(null);

  useEffect(() => {
    let active = true;
    listTemplates().then(
      (templates) => active && setState({ kind: "ready", templates }),
      (error: unknown) => active && setState({ kind: "error", message: errorText(error, MESSAGES.loadFailed) }),
    );
    return () => {
      active = false;
    };
  }, []);

  function removeDeleted(id: string) {
    setState((current) =>
      current.kind === "ready" ? { kind: "ready", templates: current.templates.filter((t) => t.id !== id) } : current,
    );
    setToDelete(null);
  }

  async function create() {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createTemplate("Nowy szablon", "HOME", defaultLayout());
      navigate(`/templates/${created.id}`);
    } catch (error) {
      setCreateError(errorText(error, MESSAGES.templateCreateFailed));
      setCreating(false);
    }
  }

  return (
    <main className="page">
      <header className="page-head">
        <h1>Sceny</h1>
        <button type="button" className="tc-primary-button" onClick={create} disabled={creating}>
          ＋ Nowy szablon
        </button>
      </header>
      <p className="hint">Kliknij szablon, żeby go edytować. Domyślną scenę wybiera się w Settings i nie można jej usunąć.</p>
      {createError && (
        <p role="alert" className="tc-error">
          {createError}
        </p>
      )}

      {state.kind === "loading" && <p className="hint">Wczytywanie…</p>}
      {state.kind === "error" && (
        <p role="alert" className="tc-error">
          {state.message}
        </p>
      )}
      {state.kind === "ready" && state.templates.length === 0 && <p className="hint">Nie ma jeszcze żadnej sceny.</p>}
      {state.kind === "ready" &&
        SCENE_CATEGORY_LABELS.map(([category, label]) => {
          const templates = state.templates.filter((t) => t.category === category);
          if (templates.length === 0) return null;
          return (
            <section key={category} className="category" aria-labelledby={`cat-${category}`}>
              <h2 id={`cat-${category}`} className="category-title">
                {label}
              </h2>
              <ul className="tiles">
                {templates.map((template) => (
                  <li key={template.id}>
                    <Link to={`/templates/${template.id}`} className="tile">
                      {template.is_default && <span className="tile-default">Domyślna</span>}
                      <Stage
                        layout={template.layout}
                        fit={template.background_fit}
                        background={template.background?.thumb_url ?? null}
                        dark={template.dark}
                        view="thumb"
                      />
                      <b>{template.name}</b>
                      <span className="tile-meta">
                        <span className="hint">{seatCountLabel(template.layout.seats.length)}</span>{" "}
                        <span className={`badge ${template.is_published ? "badge--published" : "badge--draft"}`}>
                          {template.is_published ? "Opublikowany" : "Szkic"}
                        </span>
                      </span>
                    </Link>
                    {!template.is_default && (
                      <button
                        type="button"
                        className="tc-ghost-button tc-ghost-button--danger tile-delete"
                        aria-label={`Usuń szablon ${template.name}`}
                        onClick={() => setToDelete(template)}
                      >
                        Usuń
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      {toDelete && (
        <DeleteTemplateDialog
          template={toDelete}
          onDeleted={() => removeDeleted(toDelete.id)}
          onClose={() => setToDelete(null)}
        />
      )}
    </main>
  );
}
