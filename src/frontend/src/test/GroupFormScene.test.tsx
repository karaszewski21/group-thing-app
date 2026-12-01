import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupResponse } from "../api/groups";
import * as locationsApi from "../api/locations";
import * as pluginsApi from "../api/plugins";
import type { PluginResponse } from "../api/plugins";
import * as scenesApi from "../api/scenes";
import type { GroupFormValue } from "../features/groups/GroupFormFields";
import { GroupEditView } from "../features/groups/GroupEditView";
import { makeOrganizerScene, makeOwnerMedia, makeScene, makeSceneList, makeSeats } from "./fixtures/scenes";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/scenes", () => ({
  getSceneTemplates: vi.fn(),
  getMeetingAvatar: vi.fn(),
  getOrganizerScene: vi.fn(),
  restoreOrganizerScene: vi.fn(),
}));
vi.mock("../api/plugins", () => ({ getPlugins: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok" }) }));
vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

/** A stand-in for the panel's AppDataContext holding the edit form. */
const panel = vi.hoisted(() => {
  let state: Record<string, unknown> = {};
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  return {
    reset(initial: Record<string, unknown>) {
      state = initial;
    },
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setters: {
      setEditGroupForm: (next: unknown) => {
        state = { ...state, editGroupForm: next };
        notify();
      },
    },
  };
});

vi.mock("../features/panel/appDataStore", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAppData: () => ({ ...useSyncExternalStore(panel.subscribe, panel.get), ...panel.setters }),
  };
});

const GROUP_ID = "g-1";
const BOISKO = makeScene({ id: "s-boisko", name: "Boisko", category: "PUBLIC" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "PUBLIC" });

const group: GroupResponse = {
  id: GROUP_ID,
  party_id: "group-party-1",
  name: "Piłka w sobotę",
  description: null,
  organizer_slug: "anna",
  scene_template_id: BOISKO.id,
  scene: BOISKO,
  visibility: "PUBLIC",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  default_location: null,
  default_capacity: null,
  default_price: null,
  default_payment_url: null,
  default_payment_method: null,
};

const form: GroupFormValue = {
  name: group.name,
  visibility: "PUBLIC",
  description: "",
  defaultLocationId: null,
  defaultCapacity: "",
  defaultPrice: "",
  defaultPaymentUrl: "",
  sceneTemplateId: BOISKO.id,
};

const scenesPlugin: PluginResponse = {
  id: "scenes",
  name: "Sceny",
  version: "1.0.0",
  url: "http://plugins.test/plugins/scenes/",
  description: null,
  enabled: true,
  extensionPoints: [{ type: "scene.editor", label: "Scena", path: "/customize", priority: 50 }],
};

const CUSTOMIZED = makeOrganizerScene(BOISKO, {
  layout: { ...BOISKO.layout, rest: 3, seats: makeSeats(9) },
  layout_customized: true,
  background: makeOwnerMedia({ id: "bg", kind: "SCENE_BACKGROUND" }),
});

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();
const saveEditGroup = vi.fn<() => Promise<void>>();

function renderEdit(client: QueryClient = createTestQueryClient()) {
  panel.reset({
    myGroups: [group],
    editingGroupId: GROUP_ID,
    editGroupForm: form,
    editGroupError: null,
    busy: false,
    startEditGroup: vi.fn(),
    saveEditGroup,
    load,
  });
  renderWithRoute(<GroupEditView />, {
    url: `/groups/${GROUP_ID}/edit`,
    pattern: "/groups/:groupId/edit",
    wrapper: createQueryWrapper(client),
  });
  return client;
}

function formValue(): GroupFormValue {
  return panel.get().editGroupForm as GroupFormValue;
}

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(undefined);
  saveEditGroup.mockResolvedValue(undefined);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(makeOrganizerScene(BOISKO));
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue([scenesPlugin]);
});

describe("Group edit — Scena spotkań", () => {
  it("shows the tiles and „Dostosuj scenę” with its hint while the scene follows its template", async () => {
    renderEdit();

    const picker = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    expect(picker).toHaveAccessibleDescription("Wybierz scenę albo dostosuj ją do swojej grupy.");
    expect(within(picker).getByRole("radio", { name: "Boisko" })).toHaveAttribute("aria-checked", "true");
    const customize = await screen.findByRole("button", { name: "🎨 Dostosuj scenę" });
    expect(customize).toHaveAttribute("type", "button");
    expect(customize).toHaveAccessibleDescription("Ustaw miejsca, własne tło i awatar.");
    expect(screen.queryByText("✓ Dostosowano")).toBeNull();
    expect(screen.queryByRole("button", { name: "↺ Przywróć szablon" })).toBeNull();
    expect(scenesApi.getOrganizerScene).toHaveBeenCalledWith("group", GROUP_ID);

    fireEvent.click(customize);
    expect(await screen.findByTitle("Kreator sceny")).toBeInTheDocument();
  });

  it("hides „Dostosuj” without a plugin declaring scene.editor, and the picker still works (AC 24)", async () => {
    vi.mocked(pluginsApi.getPlugins).mockResolvedValue([{ ...scenesPlugin, extensionPoints: [] }]);
    renderEdit();

    fireEvent.click(await screen.findByRole("radio", { name: "Ognisko" }));
    expect(formValue().sceneTemplateId).toBe(OGNISKO.id);
    await waitFor(() => expect(pluginsApi.getPlugins).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Dostosuj/ })).toBeNull();
  });

  it("shows the summary on a customized scene and asks before a template change; Anuluj keeps the pick", async () => {
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED);
    renderEdit();

    expect(await screen.findByText("✓ Dostosowano")).toBeInTheDocument();
    expect(screen.getByText("Własny układ: 9 miejsc + reszta 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "🎨 Dostosuj scenę" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "↺ Przywróć szablon" })).toBeInTheDocument();
    expect(screen.getByText("Zmień szablon")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    const dialog = screen.getByRole("alertdialog", { name: "Zmienić szablon?" });
    expect(dialog).toHaveAccessibleDescription(
      "Twoje ustawienie miejsc zostanie zastąpione układem szablonu „Ognisko”. Własne tło i awatar zostają.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(formValue().sceneTemplateId).toBe(BOISKO.id);
    expect(screen.getByRole("radio", { name: "Boisko" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).getByRole("button", { name: "Zmień szablon" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(formValue().sceneTemplateId).toBe(OGNISKO.id);
    expect(screen.getByRole("radio", { name: "Ognisko" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(saveEditGroup).toHaveBeenCalled();
  });

  it("drops a template pick made before the editor when it closes; a pick made after is saved with its confirm (W4)", async () => {
    renderEdit();

    fireEvent.click(await screen.findByRole("radio", { name: "Ognisko" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(formValue().sceneTemplateId).toBe(OGNISKO.id);

    fireEvent.click(await screen.findByRole("button", { name: "🎨 Dostosuj scenę" }));
    await screen.findByTitle("Kreator sceny");
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED);
    fireEvent.click(screen.getAllByRole("button", { name: "Gotowe" })[0]);

    await waitFor(() => expect(screen.queryByTitle("Kreator sceny")).toBeNull());
    expect(formValue().sceneTemplateId).toBe(BOISKO.id);
    expect(await screen.findByText("✓ Dostosowano")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(saveEditGroup).toHaveBeenCalledTimes(1);
    expect(formValue().sceneTemplateId).toBe(BOISKO.id);

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).getByRole("button", { name: "Zmień szablon" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(formValue().sceneTemplateId).toBe(OGNISKO.id);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(saveEditGroup).toHaveBeenCalledTimes(2);
  });

  it("restores at once after the confirm with the group body, awaiting the scene refresh", async () => {
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED);
    vi.mocked(scenesApi.restoreOrganizerScene).mockResolvedValue(makeOrganizerScene(BOISKO));
    const client = renderEdit();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    fireEvent.click(await screen.findByRole("button", { name: "↺ Przywróć szablon" }));
    const dialog = screen.getByRole("alertdialog", { name: "Przywrócić szablon?" });
    expect(dialog).toHaveAccessibleDescription(
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „Boisko”.",
    );
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(makeOrganizerScene(BOISKO));
    fireEvent.click(within(dialog).getByRole("button", { name: "Przywróć szablon" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(scenesApi.restoreOrganizerScene).toHaveBeenCalledWith("group", GROUP_ID);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["organizer-scene"] });
    expect(load).toHaveBeenCalledWith({ silent: true });
    expect(saveEditGroup).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("✓ Dostosowano")).toBeNull());
  });
});
