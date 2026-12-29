import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { extractProblemMessage } from "../../api/problem";
import { deleteMyScene } from "../../api/scenes";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { MY_SCENES_KEY } from "../../hooks/myScenesKey";
import { useMyScene } from "../../hooks/useMyScene";
import { useMyScenes } from "../../hooks/useMyScenes";
import { usePlugins } from "../../hooks/usePlugins";
import type { PluginSaveState } from "../../plugin-sdk/types";
import { SCENE_EDITOR } from "../../plugins/extensionPoints";
import { usePluginMessageHandler } from "../../plugins/host/usePluginMessageHandler";
import { resolveExtensionPoints } from "../../plugins/resolveExtensionPoints";
import { PluginFrame } from "../../plugins/slots/PluginFrame";
import {
  Link,
  notFound,
  replaceAddress,
  useAppNavigate,
  useAppParams,
  useAppSearch,
  useAppSearchParams,
  useNavigationGuard,
} from "../../routing/navigation";
import { scenePath, viewPath } from "../../routing/paths";
import type { PickedSceneState } from "../../utils/appHelpers";
import { isSafeReturnPath } from "../../utils/url";
import { UnsavedChangesDialog } from "../editor/UnsavedChangesDialog";
import { useAppData } from "../panel/appDataStore";
import { invalidateSceneQueries } from "./invalidateSceneQueries";
import { resolveSceneEditorView } from "./sceneEditorViewState";
import { SceneLimitBanner } from "./SceneLimitBanner";
import { deleteConfirmBody } from "./sceneUsage";

/** `height: 100%` has no definite parent height in the flex column, so the
 * frame grows into the space left under the top bar instead. */
const FRAME_STYLE = { height: "auto", flex: "1 1 0", minHeight: 0 } as const;

const LEAVE_WHILE_SAVING = "Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Wyjście może je utracić.";
const BLOCKED_TEXT =
  "Ta scena nie jest pokazywana w grupach i terminach — w jej miejscu wyświetla się scena domyślna. Nie możesz jej wybrać w nowej grupie. Możesz ją usunąć.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function saveStatusText(state: PluginSaveState, saved: boolean): string | null {
  if (state === "saving") return "Zapisywanie…";
  if (state === "error") return "Nie zapisano";
  return saved ? "Zapisano" : null;
}

/** The scene id in a route the plugin reported under its editor `base`
 * (`/mine/<uuid>`), else `null` (e.g. `/mine/new`). */
function reportedSceneId(base: string, path: string): string | null {
  const prefix = `${base.replace(/\/+$/, "")}/`;
  if (!path.startsWith(prefix)) return null;
  const id = path.slice(prefix.length);
  return UUID.test(id) ? id : null;
}

/** „⋯” beside „Gotowe”: the scene's rarer actions, „Usuń scenę…” for now,
 * kept away from the main button. Closes on Esc, on a click outside it and
 * when the editor frame takes the focus. */
function SceneMenu({ deleteDisabled, onDelete }: { deleteDisabled: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const close = () => setOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", close);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={toggle}
        type="button"
        aria-label="Więcej opcji sceny"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-cream min-[900px]:h-10 min-[900px]:w-10 min-[900px]:border-[1.5px] min-[900px]:border-line ${FOCUS_CLASS}`}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Opcje sceny"
          className="absolute top-full right-0 z-30 mt-1.5 min-w-52 rounded-2xl border border-line bg-paper p-1.5 shadow-[0_18px_40px_-18px_rgba(19,38,29,0.45)]"
        >
          <button
            ref={first}
            type="button"
            role="menuitem"
            aria-disabled={deleteDisabled || undefined}
            onClick={() => {
              if (deleteDisabled) return;
              setOpen(false);
              onDelete();
            }}
            className={`flex min-h-11 w-full items-center rounded-xl px-3 text-left text-[15px] font-extrabold text-danger hover:bg-danger-soft aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${FOCUS_CLASS}`}
          >
            Usuń scenę…
          </button>
        </div>
      )}
    </div>
  );
}

/** „Kreator sceny” (/scenes/new, /scenes/<id>): the `scene.editor` plugin on
 * a full panel page under a host top bar. Owns the page's one plugin message
 * listener. On /scenes/new the plugin creates the draft and reports
 * `/mine/<id>`; the page then mirrors `/scenes/<id>` in the address and keeps
 * the frame as it is, so the draft is created once.
 *
 * Opened from a form's scene picker (`sceneCreatePath`) it carries
 * `?returnTo=…&picker=…`: „Gotowe” then goes back to that form with the scene
 * picked, „‹” goes back leaving the form's pick as it was. Without `picker`
 * (`sceneEditPath` from the group page) both only go back. */
export function SceneEditorPage() {
  const queryClient = useQueryClient();
  const { load } = useAppData();
  const navigate = useAppNavigate();
  const params = useAppParams<{ id: string }>();
  // The route's id at mount: the frame path never follows a later address.
  const [initialId] = useState<string | null>(() => params.id ?? null);
  const [adoptedId, setAdoptedId] = useState<string | null>(null);
  const sceneId = adoptedId ?? initialId;

  const search = useAppSearch();
  const [searchParams] = useAppSearchParams();
  const requestedReturn = searchParams.get("returnTo");
  const returnTo = isSafeReturnPath(requestedReturn) ? requestedReturn : null;
  const picker = searchParams.get("picker");
  const exitPath = returnTo ?? viewPath("scenes");
  const backLabel = !returnTo ? "Moje sceny" : picker ? "Wróć do formularza" : "Wróć";
  const picked: PickedSceneState | undefined =
    returnTo && picker && sceneId !== null ? { pickedScene: { picker, sceneId } } : undefined;

  const [deleted, setDeleted] = useState(false);
  const deletedRef = useRef(false);
  const scene = useMyScene(deleted ? null : sceneId);
  const { data: plugins, loading: pluginsLoading } = usePlugins();
  const point = useMemo(() => resolveExtensionPoints(plugins, SCENE_EDITOR)[0] ?? null, [plugins]);

  const [saveState, setSaveState] = useState<PluginSaveState>("idle");
  const saveStateRef = useRef<PluginSaveState>("idle");
  const [hasSaved, setHasSaved] = useState(false);
  const [opening, setOpening] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  usePluginMessageHandler({
    onSaveState: (pluginId, state) => {
      if (pluginId !== point?.pluginId) return;
      const previous = saveStateRef.current;
      saveStateRef.current = state;
      setSaveState(state);
      if (previous === "saving" && state === "idle") {
        setHasSaved(true);
        void queryClient.invalidateQueries({ queryKey: [MY_SCENES_KEY] });
      }
    },
    onRouteChange: (pluginId, path) => {
      if (pluginId !== point?.pluginId) return;
      const id = reportedSceneId(point.path ?? "/", path);
      if (id === null || id === sceneId) return;
      replaceAddress(scenePath(id) + search);
      setAdoptedId(id);
    },
  });

  const blocker = useNavigationGuard(() => !deletedRef.current && saveState !== "idle");

  // Leaving refreshes everything that shows a scene, unless the delete did.
  const latest = useRef({ queryClient, load });
  useEffect(() => {
    latest.current = { queryClient, load };
  });
  useEffect(
    () => () => {
      if (!deletedRef.current) void invalidateSceneQueries(latest.current.queryClient, latest.current.load);
    },
    [],
  );

  // The frame, once up for a new scene, stays whatever the limit reads later.
  const [framed, setFramed] = useState(false);
  const mine = useMyScenes(initialId === null);
  // An unreadable list lets the create through: the server has the last word.
  const full = !mine.loading && mine.error === null && mine.data.scenes.length >= mine.data.max_scenes;
  const room = framed ? "free" : mine.loading ? "loading" : full ? "full" : "free";

  const view = resolveSceneEditorView({
    point,
    pluginsLoading,
    sceneId,
    adopted: adoptedId !== null,
    scene: scene.data,
    notFound: scene.notFound,
    error: scene.error,
    room,
    deleted,
  });
  if (view.kind === "editor" && !framed) setFramed(true);
  if (view.kind === "notFound") notFound();

  // The path is fixed by the route the page opened on (`/mine/new` stays so).
  const framePath = point ? `${(point.path ?? "/").replace(/\/+$/, "")}/${initialId ?? "new"}` : null;
  const deleteDisabled = sceneId === null || saveState === "saving" || opening;

  async function openDelete() {
    if (deleteDisabled) return;
    setOpening(true);
    try {
      await scene.refetch();
      setConfirmOpen(true);
    } finally {
      setOpening(false);
    }
  }

  async function confirmDelete(id: string) {
    try {
      await deleteMyScene(id);
    } catch (error) {
      throw new Error(extractProblemMessage(error));
    }
    deletedRef.current = true;
    setDeleted(true);
    queryClient.removeQueries({ queryKey: [MY_SCENES_KEY, id], exact: true });
    navigate(exitPath, { replace: true });
    void invalidateSceneQueries(queryClient, load);
  }

  const name = scene.data?.name ?? (initialId === null ? "Nowa scena" : "");
  const status = saveStatusText(saveState, hasSaved && sceneId !== null);

  let body;
  switch (view.kind) {
    case "editor":
      body = (
        <PluginFrame
          pluginId={view.point.pluginId}
          pluginName={view.point.pluginName}
          pluginUrl={view.point.pluginUrl}
          contextType={SCENE_EDITOR}
          path={framePath ?? "/"}
          title="Kreator sceny"
          style={FRAME_STYLE}
        />
      );
      break;
    case "blocked":
      body = (
        <div className="p-[18px]">
          <div className="rounded-[18px] border border-line bg-paper p-4">
            <span className="inline-flex rounded-full bg-danger-soft px-2.5 py-0.5 text-[11px] font-extrabold text-danger">
              Zablokowana przez administratora
            </span>
            <p className="mt-2 text-sm text-ink-soft">{BLOCKED_TEXT}</p>
          </div>
        </div>
      );
      break;
    case "limit":
      body = (
        <div className="p-[18px]">
          <SceneLimitBanner scenes={mine.data.scenes} max={mine.data.max_scenes} withLibraryLink />
        </div>
      );
      break;
    case "noEditor":
      body = <p className="p-[18px] text-sm text-ink-soft">Kreator scen jest chwilowo niedostępny.</p>;
      break;
    case "error":
      body = (
        <div className="p-[18px]">
          <p role="alert" className="text-sm font-semibold text-danger">
            {view.message}
          </p>
          <button
            type="button"
            onClick={() => void scene.refetch()}
            className={`mt-2 inline-flex min-h-10 items-center rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:bg-cream ${FOCUS_CLASS}`}
          >
            Spróbuj ponownie
          </button>
        </div>
      );
      break;
    default:
      body = <p className="p-[18px] text-sm text-ink-soft">Wczytywanie kreatora…</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line bg-paper px-1.5 py-2 min-[900px]:gap-3 min-[900px]:px-6 min-[900px]:py-3.5">
        <Link
          to={exitPath}
          replace={returnTo !== null}
          aria-label={backLabel}
          className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-xl font-extrabold text-ink no-underline min-[900px]:min-h-10 min-[900px]:border-[1.5px] min-[900px]:border-line min-[900px]:bg-paper min-[900px]:px-3.5 min-[900px]:text-[13.5px] min-[900px]:hover:border-line-strong ${FOCUS_CLASS}`}
        >
          <span aria-hidden="true">‹</span>
          <span aria-hidden="true" className="max-[899.98px]:hidden">
            &nbsp;{backLabel}
          </span>
        </Link>
        <div className="flex min-w-0 flex-1 flex-col min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center min-[900px]:gap-x-3">
          <h1 className="min-w-0 truncate font-serif text-lg leading-tight font-extrabold text-ink min-[900px]:text-[26px]">{name}</h1>
          <span role="status" className="flex shrink-0 items-center">
            {status && (
              <span
                className={`inline-flex items-center gap-1.5 text-[12.5px] font-extrabold min-[900px]:rounded-full min-[900px]:px-2.5 min-[900px]:py-0.5 ${
                  saveState === "error"
                    ? "text-danger min-[900px]:bg-danger-soft"
                    : saveState === "saving"
                      ? "text-ink-soft min-[900px]:bg-cream"
                      : "text-primary-fg min-[900px]:bg-primary-soft"
                }`}
              >
                {saveState === "idle" && <span aria-hidden="true">✓</span>}
                {status}
              </span>
            )}
          </span>
        </div>
        <SceneMenu deleteDisabled={deleteDisabled} onDelete={() => void openDelete()} />
        <Link
          to={exitPath}
          replace={returnTo !== null}
          state={picked}
          className={`inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-5 text-[15px] font-extrabold text-on-primary no-underline min-[900px]:min-h-10 min-[900px]:text-[14px] ${FOCUS_CLASS}`}
        >
          Gotowe
        </Link>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
      {confirmOpen && scene.data && sceneId !== null && (
        <ConfirmDeleteDialog
          title="Usunąć scenę?"
          body={deleteConfirmBody(scene.data.name, scene.data.usage)}
          confirmLabel="Usuń scenę"
          fallbackError="Nie udało się usunąć sceny."
          tone="danger"
          onConfirm={() => confirmDelete(sceneId)}
          onClose={() => setConfirmOpen(false)}
        />
      )}
      {blocker.state === "blocked" && (
        <UnsavedChangesDialog
          body={LEAVE_WHILE_SAVING}
          discardLabel="Wyjdź mimo to"
          onDiscard={() => blocker.proceed()}
          onKeepEditing={() => blocker.reset()}
        />
      )}
    </div>
  );
}
