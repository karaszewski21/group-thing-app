import { useCallback, useEffect, useId, useRef, useState } from "react";
import { RESTORE_CONFIRM, RESTORE_TITLE, restoreBody, restoreTemplateName } from "../../../../src/frontend/src/features/scenes/sceneCopy.ts";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { AvatarSection } from "../components/AvatarSection";
import { BackgroundSection } from "../components/BackgroundSection";
import { SceneEditor } from "../components/SceneEditor";
import {
  ApiError,
  MESSAGES,
  getOwnerScene,
  ownerSceneAutosave,
  type MediaKind,
  type OrganizerScene,
  type OwnerClearSlot,
  type OwnerSceneValue,
} from "../domain";
import { useSceneAutosave, type MediaOp, type SaveTiming } from "../hooks/useSceneAutosave";

type PageState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; scene: OrganizerScene };

/**
 * The organizer's scene editor (`scene.editor`, opened by the host's scene
 * modal): the group or term named by the host context, with no template
 * metadata. Saving status and „Gotowe” live in the host's modal header.
 */
export function CustomizePage() {
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [loads, setLoads] = useState(0);
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => {
    let active = true;
    getOwnerScene().then(
      (scene) => active && setState({ kind: "ready", scene }),
      (error: unknown) =>
        active && setState({ kind: "error", message: error instanceof ApiError ? error.message : MESSAGES.sceneLoadFailed }),
    );
    return () => {
      active = false;
    };
  }, [loads]);

  const reload = () => {
    setState({ kind: "loading" });
    setEditorKey((n) => n + 1);
    setLoads((n) => n + 1);
  };

  // The restore's response is the fresh state; a new editor starts from it.
  const restored = useCallback((scene: OrganizerScene) => {
    setState({ kind: "ready", scene });
    setEditorKey((n) => n + 1);
  }, []);

  return (
    <main className="page">
      {state.kind === "loading" && <p className="hint">Wczytywanie…</p>}
      {state.kind === "error" && (
        <p role="alert" className="tc-error">
          {state.message}
        </p>
      )}
      {state.kind === "ready" && (
        <OwnerSceneEditor key={editorKey} initial={state.scene} onReload={reload} onRestored={restored} />
      )}
    </main>
  );
}

type Tab = "layout" | "background" | "avatar";

const TABS: [Tab, string][] = [
  ["layout", "Układ"],
  ["background", "Tło"],
  ["avatar", "Awatar"],
];

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

function RestoreConfirm({ body, onCancel, onConfirm }: { body: string; onCancel: () => void; onConfirm: () => void }) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="confirm"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onCancel();
      }}
    >
      <h4 id={titleId}>{RESTORE_TITLE}</h4>
      <p id={bodyId} className="hint">
        {body}
      </p>
      <div className="btns">
        <button ref={cancelRef} type="button" className="tc-ghost-button" onClick={onCancel}>
          Anuluj
        </button>
        <button type="button" className="tc-ghost-button tc-ghost-button--danger" onClick={onConfirm}>
          {RESTORE_CONFIRM}
        </button>
      </div>
    </div>
  );
}

interface EditorProps {
  initial: OrganizerScene;
  onReload: () => void;
  onRestored: (scene: OrganizerScene) => void;
}

function OwnerSceneEditor({ initial, onReload, onRestored }: EditorProps) {
  const [scene, setScene] = useState(initial);
  const [draft, setDraft] = useState<OwnerSceneValue>(() => ({
    layout: initial.layout ?? defaultLayout(),
    fit: initial.background_fit,
    dim: initial.background_dim,
  }));
  // A template-less scene starts from the default layout, which the server has not seen yet.
  const needsLayout = useRef(initial.layout === null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("layout");
  const [confirming, setConfirming] = useState(false);
  const restoreRef = useRef<HTMLButtonElement>(null);

  const onSaved = useCallback((saved: OrganizerScene) => {
    needsLayout.current = false;
    setScene(saved);
  }, []);

  const onMedia = useCallback(
    (saved: OrganizerScene, op: MediaOp<OwnerClearSlot>) => {
      if (op.kind === "clear" && op.slot === "custom") {
        onRestored(saved);
        return;
      }
      if (op.kind === "upload" && op.media === "background") setFileName(op.file.name);
      if (op.kind === "clear" && op.slot === "background") setFileName(null);
      // On an inheriting term this is the state after the server's copy-on-write.
      setScene(saved);
      setDraft((current) => ({ ...current, fit: saved.background_fit }));
    },
    [onRestored],
  );

  const autosave = useSceneAutosave({
    initial: draft,
    token: initial.scene_updated_at,
    adapter: ownerSceneAutosave,
    onMedia,
    onSaved,
  });

  function change(next: OwnerSceneValue, timing: SaveTiming) {
    setDraft(next);
    autosave.save(next, timing);
  }

  function upload(slot: MediaKind, file: File) {
    if (needsLayout.current) {
      needsLayout.current = false;
      autosave.save(draft, "now");
    }
    autosave.upload(slot, file);
  }

  function restore() {
    setConfirming(false);
    // A change still waiting for its debounce goes first, so it cannot land after the restore.
    if (autosave.status === "saving") autosave.save(draft, "now");
    autosave.clear("custom");
  }

  const own = scene.background;
  const ownShown = own !== null && own.status !== "REJECTED";
  const template = scene.template;
  const templateBackground = template?.background ? { url: template.background.url, fit: template.background_fit } : null;
  const hidden = (section: Tab) => (tab === section ? "" : "tab-hidden");

  return (
    <div className="edit">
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
        variant="owner"
        showFit={false}
        value={{ layout: draft.layout, fit: draft.fit }}
        onChange={(next, timing) => change({ ...draft, layout: next.layout, fit: next.fit }, timing)}
        background={ownShown ? own.url : null}
        fallbackBackground={templateBackground}
        dim={draft.dim}
        dark={template?.dark ?? false}
        layoutClassName={hidden("layout")}
        panelStart={
          <div className="toggle section-tabs" role="group" aria-label="Sekcje edytora">
            {TABS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        <BackgroundSection
          className={hidden("background")}
          image={own}
          fileName={fileName}
          fit={draft.fit}
          dim={draft.dim}
          onUpload={(file) => upload("background", file)}
          onRemove={() => autosave.clear("background")}
          onFit={(fit) => change({ ...draft, fit }, "debounced")}
          onDim={(dim) => change({ ...draft, dim }, "debounced")}
        />
        <AvatarSection
          className={hidden("avatar")}
          name=""
          title="Awatar sceny"
          uploadLabel="Wgraj awatar"
          background={ownShown ? own : (template?.background ?? null)}
          fit={ownShown ? draft.fit : (template?.background_fit ?? null)}
          uploaded={scene.avatar ? { url: scene.avatar.url, thumb_url: scene.avatar.thumb_url, fit: null } : null}
          status={scene.avatar?.status}
          onUpload={(file) => upload("avatar", file)}
          onUseBackground={() => autosave.clear("avatar")}
        />
        {!scene.inherits && (
          <div className="restore">
            <button
              ref={restoreRef}
              type="button"
              className="tc-ghost-button tc-ghost-button--danger"
              onClick={() => setConfirming(true)}
            >
              <span aria-hidden="true">↺ </span>Przywróć szablon
            </button>
            {confirming && (
              <RestoreConfirm
                body={restoreBody(scene.target, restoreTemplateName(scene.target, scene.own_template_id, scene.template?.name ?? null))}
                onCancel={() => {
                  setConfirming(false);
                  restoreRef.current?.focus();
                }}
                onConfirm={restore}
              />
            )}
          </div>
        )}
      </SceneEditor>
    </div>
  );
}
