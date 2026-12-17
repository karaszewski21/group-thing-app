import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupResponse } from "../api/groups";
import * as locationsApi from "../api/locations";
import * as scenesApi from "../api/scenes";
import type { GroupFormValue } from "../features/groups/GroupFormFields";
import { GroupEditView } from "../features/groups/GroupEditView";
import { makeScene, makeSceneList } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/scenes", () => ({ getSceneTemplates: vi.fn(), getMeetingAvatar: vi.fn(), getMyScenes: vi.fn() }));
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
const BOISKO = makeScene({ id: "s-boisko", name: "Boisko", category: "NEIGHBOURS" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "NEIGHBOURS" });
const PLAZA: scenesApi.MySceneResponse = {
  ...makeScene({ id: "u-plaza", name: "Ognisko na plaży", is_published: false, is_user_scene: true }),
  blocked: false,
  avatar_uploaded: false,
  usage: { groups: 0, terms: 0 },
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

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

const saveEditGroup = vi.fn<() => Promise<void>>();
const startEditGroup = vi.fn();

function renderEdit() {
  panel.reset({
    myGroups: [group],
    editingGroupId: GROUP_ID,
    editGroupForm: form,
    editGroupError: null,
    busy: false,
    startEditGroup,
    saveEditGroup,
  });
  renderWithRoute(<GroupEditView />, {
    url: `/groups/${GROUP_ID}/edit`,
    pattern: "/groups/:groupId/edit",
    routes: { "/scenes/new": <p>Kreator sceny</p> },
    wrapper: createQueryWrapper(),
  });
}

function formValue(): GroupFormValue {
  return panel.get().editGroupForm as GroupFormValue;
}

beforeEach(() => {
  vi.resetAllMocks();
  saveEditGroup.mockResolvedValue(undefined);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [PLAZA], max_scenes: 10 });
});

describe("Group edit — Scena spotkań", () => {
  it("picking an own scene tile sends its id", async () => {
    renderEdit();

    const own = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    expect(screen.getByRole("radio", { name: "Boisko" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(own).getByRole("radio", { name: "Ognisko na plaży" }));
    expect(formValue().sceneTemplateId).toBe(PLAZA.id);
    expect(screen.getByRole("radio", { name: "Ognisko na plaży" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(saveEditGroup).toHaveBeenCalledTimes(1);
  });

  it("following the link keeps the editGroupForm draft after remount", async () => {
    renderEdit();

    fireEvent.change(await screen.findByLabelText("Nazwa grupy"), { target: { value: "Piłka w niedzielę" } });
    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    fireEvent.click(screen.getByRole("link", { name: "Utwórz własną scenę" }));

    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes/new"));
    expect(screen.getByText("Kreator sceny")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Nazwa grupy")).toBeNull();

    act(() => getTestRouter().navigate(`/groups/${GROUP_ID}/edit`));
    expect(await screen.findByLabelText("Nazwa grupy")).toHaveValue("Piłka w niedzielę");
    expect(screen.getByRole("radio", { name: "Ognisko" })).toHaveAttribute("aria-checked", "true");
    expect(startEditGroup).not.toHaveBeenCalled();
    expect(formValue()).toMatchObject({ name: "Piłka w niedzielę", sceneTemplateId: OGNISKO.id });
  });
});
