import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as groupsApi from "../api/groups";
import * as locationsApi from "../api/locations";
import * as scenesApi from "../api/scenes";
import * as termsApi from "../api/terms";
import { TermEditForm } from "../features/terms/TermEditForm";
import { TermEditView } from "../features/terms/TermEditView";
import { termEditDraftFrom } from "../features/terms/termDraft";
import { makeLocationResponse } from "./fixtures/locations";
import { makeScene, makeSceneList } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/terms", () => ({
  createNeededItem: vi.fn(),
  deleteNeededItem: vi.fn(),
  updateNeededItem: vi.fn(),
  updateTerm: vi.fn(),
  getTerm: vi.fn(),
  getNeededItemsForTerms: vi.fn(),
}));
vi.mock("../api/groups", () => ({ getTermAttendance: vi.fn() }));
vi.mock("../api/scenes", () => ({ getSceneTemplates: vi.fn(), getMeetingAvatar: vi.fn(), getMyScenes: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok" }) }));
vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();

/** A stand-in for the panel's AppDataContext holding `termEdit`. */
const panel = vi.hoisted(() => {
  let state: Record<string, unknown> = {};
  const listeners = new Set<() => void>();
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
    setTermEdit(next: unknown) {
      state = { ...state, termEdit: next };
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock("../features/panel/appDataStore", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAppData: () => ({
      ...useSyncExternalStore(panel.subscribe, panel.get),
      load,
      showToast: vi.fn(),
      setTermEdit: panel.setTermEdit,
    }),
  };
});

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
const place = makeLocationResponse({ id: "loc-1" });

const inheriting: termsApi.TermResponse = {
  id: "t1",
  group_id: "g1",
  occurs_on: "2026-12-13T18:00:00",
  description: "Hala",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  attendee_count: 0,
  child_count: 0,
  location: {
    id: place.id,
    locality: place.locality,
    label: place.label,
    formatted_address: place.formatted_address,
    google_place_id: place.google_place_id,
    deleted_at: place.deleted_at,
  },
  capacity: null,
  price: null,
  payment_url: null,
  payment_method: null,
  scene_template_id: null,
  scene: BOISKO,
};

const groupSource = { scene_template_id: BOISKO.id, scene: BOISKO };

function FormWithDraft(props: Omit<ComponentProps<typeof TermEditForm>, "draft" | "onDraftChange">) {
  const [draft, setDraft] = useState(() => termEditDraftFrom(props.term));
  return <TermEditForm {...props} draft={draft} onDraftChange={setDraft} />;
}

function renderForm(term: termsApi.TermResponse) {
  return renderWithRoute(
    <FormWithDraft term={term} neededItems={[]} group={groupSource} onChanged={vi.fn()} onDone={vi.fn()} />,
    { url: "/terms/t1/edit", wrapper: createQueryWrapper() },
  );
}

function save() {
  fireEvent.click(screen.getAllByRole("button", { name: "Zapisz" })[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(undefined);
  vi.mocked(termsApi.updateTerm).mockResolvedValue(inheriting);
  vi.mocked(groupsApi.getTermAttendance).mockRejectedValue(new Error("no attendance"));
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([place]);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [PLAZA], max_scenes: 10 });
  vi.mocked(termsApi.getTerm).mockResolvedValue(inheriting);
  vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
  panel.reset({ myGroups: [{ id: "g1", ...groupSource }], termEdit: null });
});

describe("TermEditForm — scene section", () => {
  it("renders only the picker, with „Jak w grupie” checked for a term without its own scene", async () => {
    renderForm(inheriting);

    const picker = await screen.findByRole("radiogroup", { name: "Wygląd spotkania" });
    expect(within(picker).getByRole("radio", { name: "Jak w grupie (Boisko)" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: /Dostosuj/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Przywróć szablon/ })).toBeNull();
  });

  it("sends a picked template with „Zapisz”", async () => {
    renderForm(inheriting);
    fireEvent.click(await screen.findByRole("radio", { name: "Ognisko" }));
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledWith("t1", { scene_template_id: OGNISKO.id }));
  });

  it("picking an own scene sends its id; termEdit draft survives the link round trip", async () => {
    renderWithRoute(<TermEditView />, {
      url: "/terms/t1/edit",
      pattern: "/terms/:termId/edit",
      routes: { "/scenes/new": <p>Kreator sceny</p> },
      wrapper: createQueryWrapper(),
    });

    const own = await screen.findByRole("radiogroup", { name: "Wygląd spotkania" });
    fireEvent.click(within(own).getByRole("radio", { name: "Ognisko na plaży" }));
    fireEvent.click(screen.getByRole("link", { name: "Utwórz własną scenę" }));
    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes/new"));
    expect(screen.getByText("Kreator sceny")).toBeInTheDocument();

    act(() => getTestRouter().navigate("/terms/t1/edit"));
    expect(await screen.findByRole("radio", { name: "Ognisko na plaży" })).toHaveAttribute("aria-checked", "true");
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledWith("t1", { scene_template_id: PLAZA.id }));
  });
});
