import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as pluginsApi from "../api/plugins";
import type { PluginResponse } from "../api/plugins";
import * as scenesApi from "../api/scenes";
import type { MySceneResponse } from "../api/scenes";
import { SceneEditorPage } from "../features/scenes/SceneEditorPage";
import { MY_SCENES_KEY } from "../hooks/myScenesKey";
import { useNavigationState } from "../routing/navigation";
import { sceneCreatePath, sceneEditPath, type PickedSceneState } from "../utils/appHelpers";
import type { PluginSaveState } from "../plugin-sdk/types";
import { makeScene } from "./fixtures/scenes";
import { createTestQueryClient, withQueryClient } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";
import { RouteBoundary } from "./routeBoundary";

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();

vi.mock("../api/plugins", () => ({ getPlugins: vi.fn() }));
vi.mock("../api/scenes", () => ({ getMyScene: vi.fn(), getMyScenes: vi.fn(), getMeetingAvatar: vi.fn(), deleteMyScene: vi.fn() }));
vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: null }) }));
vi.mock("../features/panel/appDataStore", () => ({ useAppData: () => ({ load }) }));

const PLUGIN_URL = "http://plugins.test/plugins/scenes/";
const PLUGIN_ORIGIN = "http://plugins.test";
const NEW_ID = "6a1f2e3d-4c5b-4a69-8877-665544332211";

const scenesPlugin: PluginResponse = {
  id: "scenes",
  name: "Sceny",
  version: "1.0.0",
  url: PLUGIN_URL,
  description: null,
  enabled: true,
  extensionPoints: [{ type: "scene.editor", label: "Scena", path: "/mine", priority: 50 }],
};

function myScene(overrides: Partial<MySceneResponse> & Pick<MySceneResponse, "id" | "name">): MySceneResponse {
  return {
    ...makeScene({ id: overrides.id, name: overrides.name, is_published: false, is_user_scene: true }),
    blocked: false,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
    ...overrides,
  };
}

const FIRE = myScene({ id: "s-fire", name: "Ognisko na plaży", usage: { groups: 2, terms: 1 } });

function NotFoundStub() {
  return <p>Nie znaleziono strony</p>;
}

/** The term form's side of the return: what the editor handed back. */
function TermFormStub() {
  const picked = useNavigationState<PickedSceneState>()?.pickedScene;
  return <p>Formularz terminu: {picked ? `${picked.picker} ${picked.sceneId}` : "bez zmian"}</p>;
}

function ErrorStub() {
  return <p>Błąd strony</p>;
}

function renderPage(url: string, client: QueryClient = createTestQueryClient()) {
  const pattern = url.startsWith("/scenes/new") ? "/scenes/new" : "/scenes/:id";
  renderWithRoute(
    withQueryClient(
      <RouteBoundary NotFound={NotFoundStub} ErrorPage={ErrorStub}>
        <SceneEditorPage />
      </RouteBoundary>,
      client,
    ),
    { url, pattern, routes: { "/scenes": <p>Biblioteka scen</p>, "/add/term": <TermFormStub /> } },
  );
  return client;
}

async function frame(): Promise<HTMLIFrameElement> {
  return (await screen.findByTitle("Kreator sceny")) as HTMLIFrameElement;
}

async function post(type: string, payload: unknown) {
  const iframe = await frame();
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { requestId: "aj.plugin.1", type, payload },
        origin: PLUGIN_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
  });
}

async function setSaveState(state: PluginSaveState) {
  await post("saveState", { state });
}

/** „Usuń scenę…” in the „⋯” menu, opening the menu first when it is closed. */
function deleteButton(): HTMLElement {
  const open = screen.queryByRole("menuitem", { name: "Usuń scenę…" });
  if (open) return open;
  fireEvent.click(screen.getByRole("button", { name: "Więcej opcji sceny" }));
  return screen.getByRole("menuitem", { name: "Usuń scenę…" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue([scenesPlugin]);
  vi.mocked(scenesApi.getMyScene).mockResolvedValue(FIRE);
  vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [FIRE], max_scenes: 3 });
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  load.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SceneEditorPage (/scenes/new, /scenes/:id)", () => {
  it("frames /mine/<id> for a direct id and /mine/new for /scenes/new", async () => {
    renderPage("/scenes/s-fire");
    const direct = await frame();
    expect(direct.src).toBe(`${PLUGIN_URL}mine/s-fire#${encodeURIComponent(direct.name)}`);
    expect(direct.name.startsWith("RENDER{")).toBe(true);
    expect(screen.getByRole("link", { name: "Moje sceny" })).toHaveAttribute("href", "/scenes");
    expect(screen.getByRole("link", { name: "Gotowe" })).toHaveAttribute("href", "/scenes");
    expect(await screen.findByText("Ognisko na plaży")).toBeInTheDocument();
    expect(deleteButton()).not.toHaveAttribute("aria-disabled");
  });

  it("keeps „Usuń scenę…” in the „⋯” menu, which Esc closes with the focus back on its button", async () => {
    renderPage("/scenes/s-fire");
    await frame();
    const toggle = screen.getByRole("button", { name: "Więcej opcji sceny" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Usuń scenę…" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it("frames /mine/new on /scenes/new with „Nowa scena” and a disabled delete", async () => {
    renderPage("/scenes/new");
    const created = await frame();
    expect(created.src).toBe(`${PLUGIN_URL}mine/new#${encodeURIComponent(created.name)}`);
    expect(screen.getByText("Nowa scena")).toBeInTheDocument();
    expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(deleteButton());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(scenesApi.getMyScene).not.toHaveBeenCalled();
  });

  it("reported /mine/<uuid> mirrors via replaceAddress, iframe node is the same and path stays /mine/new", async () => {
    vi.mocked(scenesApi.getMyScene).mockImplementation(() => new Promise(() => {}));
    renderPage("/scenes/new");
    const before = await frame();

    // The cap 409 on create: saving, then idle with no scene; never „Zapisano”.
    await setSaveState("saving");
    expect(screen.getByRole("status")).toHaveTextContent("Zapisywanie…");
    await setSaveState("idle");
    expect(screen.getByRole("status")).not.toHaveTextContent("Zapisano");

    await setSaveState("saving");
    await post("routeChange", { path: "/mine/new" });
    expect(window.location.pathname).toBe("/scenes/new");
    await post("routeChange", { path: `/mine/${NEW_ID}` });

    expect(window.location.pathname).toBe(`/scenes/${NEW_ID}`);
    expect(scenesApi.getMyScene).toHaveBeenCalledWith(NEW_ID);
    // Pending load of the adopted id: still the same frame, never reloaded.
    expect(await frame()).toBe(before);
    expect(before.src).toBe(`${PLUGIN_URL}mine/new#${encodeURIComponent(before.name)}`);
    expect(deleteButton()).toHaveAttribute("aria-disabled", "true");

    await setSaveState("idle");
    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
    expect(deleteButton()).not.toHaveAttribute("aria-disabled");
  });

  it.each([
    ["Gotowe", `Formularz terminu: add-term ${NEW_ID}`],
    ["Wróć do formularza", "Formularz terminu: bez zmian"],
  ])("opened from a form, „%s” goes back to it", async (linkName, arrived) => {
    vi.mocked(scenesApi.getMyScene).mockResolvedValue(myScene({ id: NEW_ID, name: "Nowa scena" }));
    renderPage(sceneCreatePath("/add/term", "add-term"));
    await frame();
    await post("routeChange", { path: `/mine/${NEW_ID}` });
    // The way back survives a reload of the adopted address.
    expect(window.location.pathname + window.location.search).toBe(
      `/scenes/${NEW_ID}?returnTo=%2Fadd%2Fterm&picker=add-term`,
    );
    fireEvent.click(screen.getByRole("link", { name: linkName }));
    expect(await screen.findByText(arrived)).toBeInTheDocument();
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace", url: "/add/term" });
  });

  it("opened from the group page, „Gotowe” and „Wróć” go back there without a pick", async () => {
    renderPage(sceneEditPath("s-fire", "/groups/g1"));
    await frame();
    expect(screen.getByRole("link", { name: "Gotowe" })).toHaveAttribute("href", "/groups/g1");
    expect(screen.getByRole("link", { name: "Wróć" })).toHaveAttribute("href", "/groups/g1");
  });

  it("ignores a returnTo outside the app", async () => {
    renderPage("/scenes/new?returnTo=%2F%2Fevil.example&picker=add-term");
    await frame();
    expect(screen.getByRole("link", { name: "Gotowe" })).toHaveAttribute("href", "/scenes");
  });

  it("at the limit /scenes/new shows the banner and no frame", async () => {
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [FIRE], max_scenes: 1 });
    renderPage("/scenes/new");
    expect(await screen.findByRole("region", { name: "Limit scen" })).toBeInTheDocument();
    expect(screen.queryByTitle("Kreator sceny")).not.toBeInTheDocument();
  });

  it("the draft using up the limit keeps its frame", async () => {
    vi.mocked(scenesApi.getMyScenes).mockResolvedValueOnce({ scenes: [], max_scenes: 1 });
    const client = renderPage("/scenes/new");
    const before = await frame();
    await act(() => client.refetchQueries({ queryKey: [MY_SCENES_KEY] }));
    expect(client.getQueryData([MY_SCENES_KEY])).toMatchObject({ scenes: [FIRE] });
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [FIRE], max_scenes: 1 });
    await act(() => client.refetchQueries({ queryKey: [MY_SCENES_KEY] }));
    expect(await frame()).toBe(before);
  });

  it("registers exactly one message listener", async () => {
    const add = vi.spyOn(window, "addEventListener");
    renderPage("/scenes/s-fire");
    await frame();
    await screen.findByText("Ognisko na plaży");
    expect(add.mock.calls.filter(([type]) => type === "message")).toHaveLength(1);
  });

  it("navigation guard blocks while saving or failed and shows UnsavedChangesDialog copy", async () => {
    renderPage("/scenes/s-fire");
    await screen.findByText("Ognisko na plaży");

    for (const state of ["saving", "error"] as const) {
      await setSaveState(state);
      fireEvent.click(screen.getByRole("link", { name: "Moje sceny" }));
      expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
        "Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Wyjście może je utracić.",
      );
      expect(getTestLocation().pathname).toBe("/scenes/s-fire");
      fireEvent.click(screen.getByRole("button", { name: "Wróć do edycji" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("link", { name: "Moje sceny" }));
    fireEvent.click(screen.getByRole("button", { name: "Wyjdź mimo to" }));
    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes"));
    // Leaving refreshes every scene-bearing query and the panel.
    await waitFor(() => expect(load).toHaveBeenCalledWith({ silent: true }));
  });

  it("delete confirm shows counts, DELETE → removeQueries → replace /scenes, not-found never renders, deleted id never refetched", async () => {
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.mocked(scenesApi.deleteMyScene)
      .mockRejectedValueOnce(
        new ApiError(409, "Conflict", { type: "about:blank", title: "Conflict", status: 409, detail: "Nie można usunąć." }),
      )
      .mockResolvedValueOnce(undefined);
    renderPage("/scenes/s-fire", client);
    await screen.findByText("Ognisko na plaży");
    // Saving keeps the delete disabled.
    await setSaveState("saving");
    expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
    await setSaveState("error");

    fireEvent.click(deleteButton());
    const dialog = await screen.findByRole("alertdialog", { name: "Usunąć scenę?" });
    expect(scenesApi.getMyScene).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveAccessibleDescription(
      "Scena „Ognisko na plaży” jest używana w 2 grupach i 1 terminie. Po usunięciu pokażą one scenę grupy albo scenę domyślną.",
    );
    expect(within(dialog).getByRole("button", { name: "Anuluj" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń scenę" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nie można usunąć.");
    expect(getTestLocation().pathname).toBe("/scenes/s-fire");

    const reads = vi.mocked(scenesApi.getMyScene).mock.calls.length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń scenę" }));

    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes"));
    expect(scenesApi.deleteMyScene).toHaveBeenLastCalledWith("s-fire");
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace", url: "/scenes" });
    expect(client.getQueryState([MY_SCENES_KEY, "s-fire"])).toBeUndefined();
    expect(screen.queryByText("Nie znaleziono strony")).not.toBeInTheDocument();
    expect(screen.getByText("Biblioteka scen")).toBeInTheDocument();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["term"] });
    expect(scenesApi.getMyScene).toHaveBeenCalledTimes(reads);
  });

  it("blocked scene renders card and no iframe", async () => {
    vi.mocked(scenesApi.getMyScene).mockResolvedValue({ ...FIRE, blocked: true });
    renderPage("/scenes/s-fire");

    expect(await screen.findByText("Zablokowana przez administratora")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ta scena nie jest pokazywana w grupach i terminach — w jej miejscu wyświetla się scena domyślna. Nie możesz jej wybrać w nowej grupie. Możesz ją usunąć.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByTitle("Kreator sceny")).not.toBeInTheDocument();
    expect(deleteButton()).not.toHaveAttribute("aria-disabled");
  });

  it("404 renders not-found", async () => {
    vi.mocked(scenesApi.getMyScene).mockRejectedValue(new ApiError(404, "Not Found", null));
    renderPage("/scenes/s-gone");
    expect(await screen.findByText("Nie znaleziono strony")).toBeInTheDocument();
  });

  it("without a scene.editor point shows the unavailable message", async () => {
    vi.mocked(pluginsApi.getPlugins).mockResolvedValue([]);
    renderPage("/scenes/new");
    expect(await screen.findByText("Kreator scen jest chwilowo niedostępny.")).toBeInTheDocument();
  });
});
