import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { extractProblemMessage } from "../../api/problem";
import { deleteMyScene } from "../../api/scenes";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { MY_SCENES_KEY } from "../../hooks/myScenesKey";
import { useMyScene } from "../../hooks/useMyScene";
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
  useNavigationGuard,
} from "../../routing/navigation";
import { scenePath, viewPath } from "../../routing/paths";
import { UnsavedChangesDialog } from "../editor/UnsavedChangesDialog";
import { useAppData } from "../panel/appDataStore";
import { invalidateSceneQueries } from "./invalidateSceneQueries";
import { resolveSceneEditorView } from "./sceneEditorViewState";
import { deleteConfirmBody } from "./sceneUsage";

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

/** „Kreator sceny” (/scenes/new, /scenes/<id>): the `scene.editor` plugin on
 * a full panel page under a host top bar. Owns the page's one plugin message
 * listener. On /scenes/new the plugin creates the draft and reports
 * `/mine/<id>`; the page then mirrors `/scenes/<id>` in the address and keeps
 * the frame as it is, so the draft is created once. */
export function SceneEditorPage() {
  const queryClient = useQueryClient();
  const { load } = useAppData();
  const navigate = useAppNavigate();
  const params = useAppParams<{ id: string }>();
  // The route's id at mount: the frame path never follows a later address.
  const [initialId] = useState<string | null>(() => params.id ?? null);
  const [adoptedId, setAdoptedId] = useState<string | null>(null);
  const sceneId = adoptedId ?? initialId;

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
      replaceAddress(scenePath(id));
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

  const view = resolveSceneEditorView({
    point,
    pluginsLoading,
    sceneId,
    adopted: adoptedId !== null,
    scene: scene.data,
    notFound: scene.notFound,
    error: scene.error,
    deleted,
  });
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
    navigate(viewPath("scenes"), { replace: true });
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
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-b border-line bg-paper px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to={viewPath("scenes")} className={`shrink-0 rounded-md text-sm font-extrabold text-primary-fg ${FOCUS_CLASS}`}>
            ‹ Sceny
          </Link>
          <h1 className="min-w-0 truncate text-base font-extrabold text-ink">{name}</h1>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" className="flex items-center gap-1.5 text-[13px] font-bold text-ink-soft">
            {status && (
              <>
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${saveState === "error" ? "bg-danger" : saveState === "saving" ? "bg-ink-soft" : "bg-accent"}`}
                />
                {status}
              </>
            )}
          </span>
          <button
            type="button"
            aria-disabled={deleteDisabled || undefined}
            onClick={() => void openDelete()}
            className={`inline-flex min-h-9 items-center rounded-full border-[1.5px] border-line bg-paper px-3 text-[13px] font-extrabold text-danger aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${FOCUS_CLASS}`}
          >
            Usuń scenę
          </button>
        </div>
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
