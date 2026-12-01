import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { SceneTarget } from "../../api/scenes";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { usePlugins } from "../../hooks/usePlugins";
import type { PluginSaveState } from "../../plugin-sdk/types";
import { SCENE_EDITOR } from "../../plugins/extensionPoints";
import { usePluginMessageHandler } from "../../plugins/host/usePluginMessageHandler";
import { resolveExtensionPoints } from "../../plugins/resolveExtensionPoints";
import { PluginFrame } from "../../plugins/slots/PluginFrame";
import { useNavigationGuard } from "../../routing/navigation";
import { UnsavedChangesDialog } from "../editor/UnsavedChangesDialog";
import { useAppData } from "../panel/appDataStore";
import { invalidateSceneQueries } from "./invalidateSceneQueries";

const CLOSE_WHILE_SAVING =
  "Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Zamknięcie może je utracić.";
const CLOSE_ANYWAY = "Zamknij mimo to";

function saveStatusText(state: PluginSaveState, hasSaved: boolean): string | null {
  if (state === "saving") return "Zapisywanie…";
  if (state === "error") return "Nie zapisano";
  return hasSaved ? "Zapisano" : null;
}

const DONE_CLASS =
  "min-h-[40px] items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60";

interface SceneEditorModalProps {
  target: SceneTarget;
  /** The group's or term's id. */
  id: string;
  /** The group's name, shown in the group title on desktop. */
  title: string;
  /** The effective template's name; `null` without a template. */
  templateName: string | null;
  /** Called once the scene queries and the panel data are refreshed. */
  onClose: () => void;
}

/** The organizer's scene editor: the `scene.editor` plugin in a wide sheet.
 * Mounted only while open; it owns the page's one plugin message listener,
 * which reads the plugin's save state and ignores its route. Gotowe, ✕, the
 * overlay and Esc from host chrome share one close, guarded while a save is
 * running or failed; every close refreshes the scene queries first. Focus
 * sentinels around the iframe keep Tab inside the sheet. Rendered in a portal
 * so a host form never sees its events. */
export function SceneEditorModal({ target, id, title, templateName, onClose }: SceneEditorModalProps) {
  const queryClient = useQueryClient();
  const { load } = useAppData();
  const { data: plugins, loading } = usePlugins();
  const point = useMemo(() => resolveExtensionPoints(plugins, SCENE_EDITOR)[0] ?? null, [plugins]);
  const contextData = useMemo(() => ({ target, id }), [target, id]);

  const [saveState, setSaveState] = useState<PluginSaveState>("idle");
  const [hasSaved, setHasSaved] = useState(false);
  const [guardOpen, setGuardOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const headerDoneRef = useRef<HTMLButtonElement>(null);
  const bottomDoneRef = useRef<HTMLButtonElement>(null);

  usePluginMessageHandler({
    onSaveState: (pluginId, state) => {
      if (pluginId !== point?.pluginId) return;
      setSaveState(state);
      if (state === "saving") setHasSaved(true);
    },
  });

  const unsaved = saveState !== "idle";
  const blocker = useNavigationGuard(() => unsaved);

  const close = useCallback(async () => {
    setGuardOpen(false);
    setClosing(true);
    try {
      await invalidateSceneQueries(queryClient, load);
    } finally {
      onClose();
    }
  }, [queryClient, load, onClose]);

  function requestClose() {
    if (closing) return;
    if (unsaved) setGuardOpen(true);
    else void close();
  }

  function focusIframe() {
    frameRef.current?.querySelector("iframe")?.focus();
  }

  function focusClose(from: HTMLElement) {
    from.closest('[role="dialog"]')?.querySelector<HTMLElement>('button[aria-label="Zamknij"]')?.focus();
  }

  /** The header „Gotowe” on desktop, the bottom one on a phone: whichever
   * the CSS breakpoint shows (the header one when layout is unknown). */
  function focusDone() {
    const shown = [headerDoneRef.current, bottomDoneRef.current].find(
      (button) => button !== null && button.getClientRects().length > 0,
    );
    (shown ?? headerDoneRef.current)?.focus();
  }

  /** Focus coming from host chrome passes on into the iframe; focus leaving
   * the iframe (no host element as its source) goes back to host chrome. */
  function fromHostChrome(event: FocusEvent<HTMLElement>): boolean {
    const from = event.relatedTarget;
    return from instanceof HTMLElement && from.tagName !== "IFRAME" && event.currentTarget.closest('[role="dialog"]')?.contains(from) === true;
  }

  function onLeadingFocus(event: FocusEvent<HTMLElement>) {
    if (fromHostChrome(event)) focusIframe();
    else focusDone();
  }

  function onTrailingFocus(event: FocusEvent<HTMLElement>) {
    if (fromHostChrome(event)) focusIframe();
    else focusClose(event.currentTarget);
  }

  function onLeadingKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab" || !event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    focusDone();
  }

  function onTrailingKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    focusClose(event.currentTarget);
  }

  const fullTitle = target === "group" ? `Scena grupy „${title}”` : "Scena terminu";
  // A phone shows the short group title; the dialog's name stays the full one.
  const shownTitle =
    target === "group" ? (
      <>
        <span className="min-[520px]:hidden">Scena grupy</span>
        <span className="hidden min-[520px]:inline">{fullTitle}</span>
      </>
    ) : (
      fullTitle
    );
  const subtitle = `${templateName ? `Szablon: ${templateName}` : "Bez szablonu"} · zmiany zapisują się same`;
  const status = saveStatusText(saveState, hasSaved);

  const headerActions = (
    <>
      <span role="status" className="flex items-center gap-1.5 text-sm font-bold text-ink-soft">
        {status && (
          <>
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${saveState === "error" ? "bg-danger" : saveState === "saving" ? "bg-ink-soft" : "bg-primary"}`}
            />
            {status}
          </>
        )}
      </span>
      <button
        ref={headerDoneRef}
        type="button"
        onClick={requestClose}
        disabled={closing}
        className={`hidden min-[520px]:inline-flex ${DONE_CLASS}`}
      >
        Gotowe
      </button>
    </>
  );

  return createPortal(
    <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <ModalSheet
        size="wide"
        title={shownTitle}
        ariaLabel={fullTitle}
        subtitle={subtitle}
        headerActions={headerActions}
        onClose={requestClose}
      >
        {point ? (
          <>
            <span tabIndex={0} className="sr-only" onFocus={onLeadingFocus} onKeyDown={onLeadingKeyDown} />
            <div ref={frameRef} className="min-h-0 flex-1">
              <PluginFrame
                pluginId={point.pluginId}
                pluginName={point.pluginName}
                pluginUrl={point.pluginUrl}
                contextType={SCENE_EDITOR}
                contextData={contextData}
                path={point.path ?? "/"}
                title="Kreator sceny"
              />
            </div>
            <span tabIndex={0} className="sr-only" onFocus={onTrailingFocus} onKeyDown={onTrailingKeyDown} />
          </>
        ) : (
          <p className="flex-1 p-5 text-sm text-ink-soft">
            {loading ? "Wczytywanie kreatora…" : "Kreator sceny jest teraz niedostępny."}
          </p>
        )}
        <div className="shrink-0 border-t border-line p-3 min-[520px]:hidden">
          <button
            ref={bottomDoneRef}
            type="button"
            onClick={requestClose}
            disabled={closing}
            className={`flex w-full ${DONE_CLASS}`}
          >
            Gotowe
          </button>
        </div>
      </ModalSheet>
      {guardOpen && (
        <UnsavedChangesDialog
          body={CLOSE_WHILE_SAVING}
          discardLabel={CLOSE_ANYWAY}
          onDiscard={() => void close()}
          onKeepEditing={() => setGuardOpen(false)}
        />
      )}
      {blocker.state === "blocked" && (
        <UnsavedChangesDialog
          body={CLOSE_WHILE_SAVING}
          discardLabel={CLOSE_ANYWAY}
          onDiscard={() => blocker.proceed()}
          onKeepEditing={() => blocker.reset()}
        />
      )}
    </span>,
    document.body,
  );
}
