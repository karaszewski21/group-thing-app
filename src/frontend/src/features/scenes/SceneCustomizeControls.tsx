import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OrganizerSceneResponse, SceneTarget } from "../../api/scenes";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { useOrganizerScene } from "../../hooks/useOrganizerScene";
import { usePlugins } from "../../hooks/usePlugins";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { SCENE_EDITOR } from "../../plugins/extensionPoints";
import { resolveExtensionPoints } from "../../plugins/resolveExtensionPoints";
import { isCustomScene, replacesOwnLayout, templateChangeBody, templateNameFor } from "./customScene";
import { RESTORE_CONFIRM, RESTORE_TITLE, restoreBody, restoreTemplateName } from "./sceneCopy";
import { SceneEditorModal } from "./SceneEditorModal";

const CUSTOMIZE_BUTTON_CLASS =
  "inline-flex min-h-[44px] items-center rounded-full border-[1.5px] border-line bg-paper px-4 py-2 text-sm font-extrabold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const RESTORE_BUTTON_CLASS =
  "inline-flex min-h-[44px] items-center rounded-full border-[1.5px] border-danger bg-paper px-4 py-2 text-sm font-extrabold text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** A change the form makes only after the organizer confirms it. */
interface SceneChangeConfirm {
  title: string;
  body: string;
  confirmLabel: string;
  fallbackError: string;
  apply: () => void;
}

/** What the picker of a group or term edit form needs from the controls. */
interface SceneCustomizeApi {
  /** The scene while it is customized (`isCustomScene`), else `null`. */
  customScene: OrganizerSceneResponse | null;
  /** „Dostosuj”, „Przywróć szablon” and their hint or note; `undefined` when none applies. */
  actions: ReactNode | undefined;
  /** Whether a template change would replace this owner's own layout. */
  replacesOwnLayout: boolean;
  /** Asks before a template change on an own layout, then calls `apply`. */
  confirmTemplate: (id: string | null, apply: () => void) => void;
  /** Asks with the given copy, then calls `apply`. */
  confirmChange: (confirm: SceneChangeConfirm) => void;
}

interface SceneCustomizeControlsProps {
  target: SceneTarget;
  /** The group's or term's id. */
  id: string;
  /** The editor modal's title: the group's name, empty for a term. */
  editorTitle: string;
  /** Whether the target follows another scene while its own is not loaded yet. */
  inheritsUntilLoaded?: boolean;
  /** „Dostosuj” on an inheriting target; `customizeLabel` otherwise. */
  inheritedCustomizeLabel?: string;
  customizeLabel: string;
  /** Shown next to „Dostosuj” while the scene is not customized, and describing it. */
  hint?: { id: string; text: string };
  /** Shown under the buttons while the target inherits its scene. */
  inheritedNote?: string;
  /** Called after the editor modal closed and the scene was refreshed: the
   * form drops a scene pick made before, so „Zapisz” never undoes the editor. */
  onEditorClosed: () => void;
  /** Renders the picker from the controls' state. */
  children: (api: SceneCustomizeApi) => ReactNode;
}

/** The customize side of „Scena spotkań” in the group and term edit forms:
 * the organizer scene, „Dostosuj” (while an enabled plugin declares
 * `scene.editor`) opening the editor modal, „Przywróć szablon” saved at once
 * after its confirm, and the confirms of changes the form sends on save. */
export function SceneCustomizeControls({
  target,
  id,
  editorTitle,
  inheritsUntilLoaded = false,
  inheritedCustomizeLabel,
  customizeLabel,
  hint,
  inheritedNote,
  onEditorClosed,
  children,
}: SceneCustomizeControlsProps) {
  const { data: scene, restore } = useOrganizerScene(target, id, true);
  const { data: plugins } = usePlugins();
  const { data: templates } = useSceneTemplates();
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirm, setConfirm] = useState<SceneChangeConfirm | null>(null);
  const [restoring, setRestoring] = useState(false);
  const canCustomize = resolveExtensionPoints(plugins, SCENE_EDITOR).length > 0;
  const customized = isCustomScene(scene);
  const inherits = scene ? scene.inherits : inheritsUntilLoaded;
  const templateName = scene?.template?.name ?? null;
  const showHint = hint !== undefined && !customized;
  // The editor closes after an awaited refresh: call the form's latest callback.
  const editorClosedRef = useRef(onEditorClosed);
  useEffect(() => {
    editorClosedRef.current = onEditorClosed;
  });

  const actions = (
    <>
      {canCustomize && (
        <button
          type="button"
          onClick={() => setEditorOpen(true)}
          aria-describedby={showHint ? hint.id : undefined}
          className={CUSTOMIZE_BUTTON_CLASS}
        >
          {inherits && inheritedCustomizeLabel ? inheritedCustomizeLabel : customizeLabel}
        </button>
      )}
      {canCustomize && showHint && (
        <span id={hint.id} className="text-[13px] text-ink-soft">
          {hint.text}
        </span>
      )}
      {customized && (
        <button type="button" onClick={() => setRestoring(true)} className={RESTORE_BUTTON_CLASS}>
          ↺ Przywróć szablon
        </button>
      )}
      {canCustomize && inherits && inheritedNote && (
        <p className="w-full rounded-xl bg-primary-soft px-3 py-2 text-[13px] text-ink">{inheritedNote}</p>
      )}
    </>
  );

  const api: SceneCustomizeApi = {
    customScene: customized ? scene : null,
    actions: canCustomize || customized ? actions : undefined,
    replacesOwnLayout: replacesOwnLayout(scene),
    confirmTemplate: (templateId, apply) =>
      setConfirm({
        title: "Zmienić szablon?",
        body: templateChangeBody(templateNameFor(templates, templateId)),
        confirmLabel: "Zmień szablon",
        fallbackError: "Nie udało się zmienić szablonu.",
        apply,
      }),
    confirmChange: setConfirm,
  };

  return (
    <>
      {children(api)}
      {confirm && (
        <ConfirmDeleteDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          fallbackError={confirm.fallbackError}
          onConfirm={async () => {
            confirm.apply();
            setConfirm(null);
          }}
          onClose={() => setConfirm(null)}
        />
      )}
      {restoring && (
        <ConfirmDeleteDialog
          title={RESTORE_TITLE}
          body={restoreBody(target, restoreTemplateName(target, scene?.own_template_id ?? null, templateName))}
          confirmLabel={RESTORE_CONFIRM}
          busyLabel="Przywracanie…"
          fallbackError="Nie udało się przywrócić szablonu — spróbuj ponownie."
          onConfirm={async () => {
            await restore();
            setRestoring(false);
          }}
          onClose={() => setRestoring(false)}
        />
      )}
      {editorOpen && (
        <SceneEditorModal
          target={target}
          id={id}
          title={editorTitle}
          templateName={templateName}
          onClose={() => {
            setEditorOpen(false);
            editorClosedRef.current();
          }}
        />
      )}
    </>
  );
}
