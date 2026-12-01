import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as groupsApi from "../api/groups";
import * as locationsApi from "../api/locations";
import * as pluginsApi from "../api/plugins";
import type { PluginResponse } from "../api/plugins";
import * as scenesApi from "../api/scenes";
import * as termsApi from "../api/terms";
import { TermEditForm } from "../features/terms/TermEditForm";
import { termEditDraftFrom } from "../features/terms/termDraft";
import { makeLocationResponse } from "./fixtures/locations";
import { makeOrganizerScene, makeOwnerMedia, makeScene, makeSceneList, makeSeats } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/terms", () => ({
  createNeededItem: vi.fn(),
  deleteNeededItem: vi.fn(),
  updateNeededItem: vi.fn(),
  updateTerm: vi.fn(),
}));
vi.mock("../api/groups", () => ({ getTermAttendance: vi.fn() }));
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

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();
vi.mock("../features/panel/appDataStore", () => ({ useAppData: () => ({ load }) }));

const BOISKO = makeScene({ id: "s-boisko", name: "Boisko", category: "PUBLIC" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "PUBLIC" });
const CUSTOM_BOISKO = makeScene({ ...BOISKO, customized: true });
const place = makeLocationResponse({ id: "loc-1" });

const scenesPlugin: PluginResponse = {
  id: "scenes",
  name: "Sceny",
  version: "1.0.0",
  url: "http://plugins.test/plugins/scenes/",
  description: null,
  enabled: true,
  extensionPoints: [{ type: "scene.editor", label: "Scena", path: "/customize", priority: 50 }],
};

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
  scene: CUSTOM_BOISKO,
};

/** After the copy-on-write: the term pins the group's template. */
const pinned: termsApi.TermResponse = { ...inheriting, scene_template_id: BOISKO.id };

const INHERITING_SCENE = makeOrganizerScene(BOISKO, {
  target: "term",
  inherits: true,
  layout_customized: true,
  own_template_id: null,
});
const CUSTOMIZED_SCENE = makeOrganizerScene(BOISKO, {
  target: "term",
  layout: { ...BOISKO.layout, rest: 3, seats: makeSeats(9) },
  layout_customized: true,
  background: makeOwnerMedia({ id: "bg", kind: "SCENE_BACKGROUND" }),
  avatar: makeOwnerMedia({ id: "av", kind: "SCENE_AVATAR", status: "PENDING" }),
  background_dim: 40,
});

const groupSource = { scene_template_id: BOISKO.id, scene: CUSTOM_BOISKO };

function FormWithDraft(props: Omit<ComponentProps<typeof TermEditForm>, "draft" | "onDraftChange">) {
  const [draft, setDraft] = useState(() => termEditDraftFrom(props.term));
  return <TermEditForm {...props} draft={draft} onDraftChange={setDraft} />;
}

function renderForm(term: termsApi.TermResponse, onDone = vi.fn()) {
  const view = renderWithRoute(
    <FormWithDraft term={term} neededItems={[]} group={groupSource} onChanged={vi.fn()} onDone={onDone} />,
    { url: "/terms/t1/edit", wrapper: createQueryWrapper() },
  );
  return {
    ...view,
    /** The host passes the refreshed term after `load({ silent: true })`. */
    refresh: (next: termsApi.TermResponse) =>
      view.rerender(
        <FormWithDraft term={next} neededItems={[]} group={groupSource} onChanged={vi.fn()} onDone={onDone} />,
      ),
  };
}

function save() {
  fireEvent.click(screen.getAllByRole("button", { name: "Zapisz" })[0]);
}

function lastPatch(): Record<string, unknown> {
  return vi.mocked(termsApi.updateTerm).mock.lastCall?.[1] as Record<string, unknown>;
}

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(undefined);
  vi.mocked(termsApi.updateTerm).mockResolvedValue(inheriting);
  vi.mocked(groupsApi.getTermAttendance).mockRejectedValue(new Error("no attendance"));
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([place]);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(INHERITING_SCENE);
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue([scenesPlugin]);
});

describe("TermEditForm — scene section", () => {
  it("offers „Dostosuj dla tego terminu” with the copy-on-write note while the term inherits", async () => {
    renderForm(inheriting);

    const picker = await screen.findByRole("radiogroup", { name: "Wygląd spotkania" });
    expect(picker).toHaveAccessibleDescription("Domyślnie termin wygląda jak grupa.");
    const first = within(picker).getAllByRole("radio")[0];
    expect(first).toHaveAccessibleName("Jak w grupie (Boisko, dostosowano)");
    expect(first).toHaveAccessibleDescription("Zmiany sceny grupy zmienią też ten termin.");
    expect(first).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByRole("button", { name: "🎨 Dostosuj dla tego terminu" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pierwsza zmiana skopiuje scenę grupy do terminu: układ, tło z przyciemnieniem i awatar. Potem termin zmienia się niezależnie.",
      ),
    ).toBeInTheDocument();
    expect(scenesApi.getOrganizerScene).toHaveBeenCalledWith("term", "t1");
  });

  it("hides „Dostosuj” without a plugin declaring scene.editor, and an explicit pick still saves (AC 24)", async () => {
    vi.mocked(pluginsApi.getPlugins).mockResolvedValue([]);
    renderForm(inheriting);

    fireEvent.click(await screen.findByRole("radio", { name: "Ognisko" }));
    await waitFor(() => expect(pluginsApi.getPlugins).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Dostosuj/ })).toBeNull();
    save();

    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalled());
    expect(lastPatch().scene_template_id).toBe(OGNISKO.id);
  });

  it("C1: a plain „Zapisz” after customizing in the editor, or after a restore, sends no scene_template_id", async () => {
    const view = renderForm(inheriting);

    fireEvent.click(await screen.findByRole("button", { name: "🎨 Dostosuj dla tego terminu" }));
    await screen.findByTitle("Kreator sceny");
    // The editor's first change copied the group's scene to the term.
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED_SCENE);
    fireEvent.click(screen.getAllByRole("button", { name: "Gotowe" })[0]);
    await waitFor(() => expect(screen.queryByTitle("Kreator sceny")).toBeNull());
    expect(load).toHaveBeenCalledWith({ silent: true });
    view.refresh(pinned);

    const custom = await screen.findByRole("radio", { name: /Ten termin/ });
    expect(custom).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Szablon: Boisko")).toBeInTheDocument();
    expect(screen.getByText("W weryfikacji")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Hala nr 2" } });
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledTimes(1));
    expect(lastPatch()).toEqual({ description: "Hala nr 2" });
    expect(lastPatch()).not.toHaveProperty("scene_template_id");

    vi.mocked(scenesApi.restoreOrganizerScene).mockResolvedValue(makeOrganizerScene(BOISKO, { target: "term" }));
    fireEvent.click(screen.getByRole("button", { name: "↺ Przywróć szablon" }));
    const dialog = screen.getByRole("alertdialog", { name: "Przywrócić szablon?" });
    expect(dialog).toHaveAccessibleDescription(
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin zostanie przy szablonie „Boisko”.",
    );
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(makeOrganizerScene(BOISKO, { target: "term" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Przywróć szablon" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(scenesApi.restoreOrganizerScene).toHaveBeenCalledWith("term", "t1");

    await waitFor(() => expect(screen.getByRole("radio", { name: "Boisko" })).toHaveAttribute("aria-checked", "true"));
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Hala nr 3" } });
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledTimes(2));
    expect(lastPatch()).toEqual({ description: "Hala nr 3" });
  });

  it("asks before „Jak w grupie” on a customized term and then sends null on „Zapisz”", async () => {
    vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED_SCENE);
    renderForm(pinned);

    const first = await screen.findByRole("radio", { name: "Jak w grupie (Boisko, dostosowano)" });
    await screen.findByRole("radio", { name: /Ten termin/ });
    expect(first).toHaveAccessibleDescription("Wraca do sceny grupy.");
    expect(screen.getByRole("button", { name: "🎨 Dostosuj scenę" })).toBeInTheDocument();
    fireEvent.click(first);

    const dialog = screen.getByRole("alertdialog", { name: "Wrócić do sceny grupy?" });
    expect(dialog).toHaveAccessibleDescription(
      "Ten termin straci własny układ miejsc, własne tło i własny awatar sceny. Obrazy zostaną usunięte.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Jak w grupie" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(first).toHaveAttribute("aria-checked", "true");

    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledWith("t1", { scene_template_id: null }));
  });

  it.each([
    ["„Jak w grupie” on a term with its own template", pinned, makeOrganizerScene(BOISKO, { target: "term" }), /^Jak w grupie/],
    ["another template on an inheriting term", inheriting, INHERITING_SCENE, "Ognisko"],
  ] as const)(
    "W4: drops %s picked before the editor when it closes; a pick made after is sent with its confirm",
    async (_label, term, scene, pickName) => {
      vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(scene);
      const view = renderForm(term);

      fireEvent.click(await screen.findByRole("radio", { name: pickName }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(screen.getByRole("radio", { name: pickName })).toHaveAttribute("aria-checked", "true");

      fireEvent.click(await screen.findByRole("button", { name: /^🎨 Dostosuj/ }));
      await screen.findByTitle("Kreator sceny");
      vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(CUSTOMIZED_SCENE);
      fireEvent.click(screen.getAllByRole("button", { name: "Gotowe" })[0]);
      await waitFor(() => expect(screen.queryByTitle("Kreator sceny")).toBeNull());
      view.refresh(pinned);

      expect(await screen.findByRole("radio", { name: /Ten termin/ })).toHaveAttribute("aria-checked", "true");
      fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Hala nr 2" } });
      save();
      await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledTimes(1));
      expect(lastPatch()).toEqual({ description: "Hala nr 2" });

      fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
      fireEvent.click(
        within(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).getByRole("button", { name: "Zmień szablon" }),
      );
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      save();
      await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledTimes(2));
      expect(lastPatch().scene_template_id).toBe(OGNISKO.id);
    },
  );

  it("sends an explicitly picked template once, then a plain „Zapisz” sends none", async () => {
    renderForm(inheriting);

    fireEvent.click(await screen.findByRole("radio", { name: "Ognisko" }));
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledWith("t1", { scene_template_id: OGNISKO.id }));

    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Hala nr 2" } });
    save();
    await waitFor(() => expect(termsApi.updateTerm).toHaveBeenCalledTimes(2));
    expect(lastPatch()).toEqual({ description: "Hala nr 2" });
  });
});
