import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getMeetingAvatar,
  getMyScenes,
  getSceneTemplates,
  type MySceneResponse,
  type SceneTemplateListResponse,
} from "../api/scenes";
import { ScenePicker, type SceneSource } from "../features/scenes/ScenePicker";
import { makeScene, makeSceneList, makeSeats } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/scenes", () => ({
  getMeetingAvatar: vi.fn(),
  getMyScenes: vi.fn(),
  getSceneTemplates: vi.fn(),
}));

const BOISKO = makeScene({ id: "s-boisko", name: "Boisko piłkarskie", category: "KIDS" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "NEIGHBOURS" });
const STOL = makeScene({
  id: "s-stol",
  name: "Stół biesiadny",
  category: "HOME",
  layout: { total: 22, rest: 0, seat_size: 4, organizer: [80, 20], rest_point: [80, 190], seats: makeSeats(22) },
});
const PIKNIK = makeScene({ id: "s-piknik", name: "Piknik", category: "HOME", is_published: false });

function makeMyScene(
  overrides: Partial<MySceneResponse> & Pick<MySceneResponse, "id" | "name">,
): MySceneResponse {
  return {
    ...makeScene({ id: overrides.id, name: overrides.name, is_published: false, is_user_scene: true }),
    blocked: false,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}

const PLAZA = makeMyScene({ id: "u-plaza", name: "Ognisko na plaży" });
const GRY = makeMyScene({ id: "u-gry", name: "Wieczór gier", layout: { ...PLAZA.layout, seats: makeSeats(7) } });
const ZABLOKOWANA = makeMyScene({ id: "u-blok", name: "Zablokowana sala", blocked: true });
const INNA_ZABLOKOWANA = makeMyScene({ id: "u-blok-2", name: "Druga zablokowana", blocked: true });
const KUCHNIA_ANI = makeScene({
  id: "u-ania",
  name: "Kuchnia u Ani",
  is_published: false,
  is_user_scene: true,
  layout: { total: 5, rest: 0, seat_size: 5, organizer: [80, 20], rest_point: [80, 190], seats: makeSeats(5) },
});

function list(defaultId: string | null = null): SceneTemplateListResponse {
  // Server order is not the category order: the picker sorts by the enum order.
  return makeSceneList([OGNISKO, BOISKO, STOL], defaultId);
}

function mine(...scenes: MySceneResponse[]) {
  vi.mocked(getMyScenes).mockResolvedValue({ scenes, max_scenes: 10 });
}

type Props = {
  variant: "group" | "term";
  initial?: string | null;
  saved?: SceneSource | null;
  group?: SceneSource | null;
};

const onChangeSpy = vi.fn();

function Harness({ variant, initial = null, saved = null, group = null }: Props) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <ScenePicker
      variant={variant}
      idPrefix="test"
      value={value}
      onChange={(next) => {
        onChangeSpy(next);
        setValue(next);
      }}
      saved={saved}
      group={group}
    />
  );
}

function renderPicker(props: Props, state?: unknown) {
  return renderWithRoute(<Harness {...props} />, {
    url: "/groups/g1/edit",
    state,
    routes: { "/scenes/new": <p>Kreator sceny</p> },
    wrapper: createQueryWrapper(),
  });
}

function follows(earlier: Element, later: Element) {
  return Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMeetingAvatar).mockResolvedValue(null);
  mine();
});

afterEach(() => {
  cleanup();
  // jsdom has no scrollIntoView; a test may stub it.
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
});

describe("ScenePicker — one list", () => {
  it("„Edytuj” appears only for a picked own scene and comes back with it picked", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list());
    mine(PLAZA);
    renderPicker({ variant: "group" });
    const system = await screen.findByRole("radio", { name: "Ognisko" });
    fireEvent.click(system);
    expect(screen.queryByRole("link", { name: /Edytuj/ })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko na plaży" }));
    expect(screen.getByRole("link", { name: "Edytuj scenę Ognisko na plaży" })).toHaveAttribute(
      "href",
      "/scenes/u-plaza?returnTo=%2Fgroups%2Fg1%2Fedit&picker=test",
    );
  });

  it("one horizontal list with no section headings: first option, own scenes, system scenes; „Utwórz” beside the title", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    mine(PLAZA, GRY);
    renderPicker({ variant: "group" });

    const group = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    expect(screen.getByRole("heading", { level: 3, name: "Scena spotkań" })).toBeInTheDocument();
    expect(screen.queryAllByRole("heading", { level: 4 })).toEqual([]);
    expect(screen.queryByText(/^Moje sceny$|^Systemowe/)).toBeNull();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
    expect(group.parentElement?.className).toContain("overflow-x-auto");
    expect(within(group).getAllByRole("radio").map((r) => r.getAttribute("aria-labelledby"))).toEqual([
      "test-scene-none-label",
      "test-scene-u-plaza-label",
      "test-scene-u-gry-label",
      "test-scene-s-boisko-label",
      "test-scene-s-stol-label",
      "test-scene-s-ognisko-label",
    ]);
    expect(screen.getByRole("radio", { name: "Ognisko na plaży" })).toHaveAccessibleDescription("12 miejsc");
    expect(screen.getByRole("radio", { name: "Wieczór gier" })).toHaveAccessibleDescription("7 miejsc");

    const link = screen.getByRole("link", { name: "Utwórz własną scenę" });
    expect(link.closest("[role=radiogroup]")).toBeNull();
    expect(follows(link, group)).toBe(true);
  });

  it("exactly one aria-checked and one tab stop; the arrows move across own and system scenes", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA, GRY);
    renderPicker({ variant: "group", initial: "u-gry" });

    await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    const checked = () => screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true");
    const stops = () => screen.getAllByRole("radio").filter((r) => r.tabIndex === 0);
    expect(checked()).toEqual([screen.getByRole("radio", { name: "Wieczór gier" })]);
    expect(stops()).toEqual([screen.getByRole("radio", { name: "Wieczór gier" })]);

    // The scene picked when the form opens leads the row, the rest keep their order.
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-labelledby"))).toEqual([
      "test-scene-u-gry-label",
      "test-scene-none-label",
      "test-scene-u-plaza-label",
      "test-scene-s-boisko-label",
      "test-scene-s-stol-label",
      "test-scene-s-ognisko-label",
    ]);

    // From the last own scene straight to the first system scene; picking in the row does not reorder it.
    fireEvent.click(screen.getByRole("radio", { name: "Ognisko na plaży" }));
    fireEvent.keyDown(screen.getByRole("radio", { name: "Ognisko na plaży" }), { key: "ArrowRight" });
    expect(onChangeSpy).toHaveBeenLastCalledWith("s-boisko");
    expect(screen.getByRole("radio", { name: "Boisko piłkarskie" })).toHaveFocus();
    expect(stops()).toEqual([screen.getByRole("radio", { name: "Boisko piłkarskie" })]);
    expect(screen.getAllByRole("radio")[0]).toBe(screen.getByRole("radio", { name: "Wieczór gier" }));

    // Wrapping from the last system scene back to the row's first tile.
    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    fireEvent.keyDown(screen.getByRole("radio", { name: "Ognisko" }), { key: "ArrowRight" });
    expect(onChangeSpy).toHaveBeenLastCalledWith("u-gry");
    expect(screen.getByRole("radio", { name: "Wieczór gier" })).toHaveFocus();
    expect(checked()).toEqual([screen.getByRole("radio", { name: "Wieczór gier" })]);
  });

  it("Wszystkie sceny lists every scene by section and category, and Wybierz hands over the marked one", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA);
    const scrolled: string[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.getAttribute("aria-labelledby") ? (document.getElementById(this.getAttribute("aria-labelledby")!)?.textContent ?? "") : "");
    };
    renderPicker({ variant: "group" });

    fireEvent.click(await screen.findByRole("button", { name: "Wszystkie sceny" }));
    const dialog = screen.getByRole("dialog", { name: "Wybierz scenę" });
    expect(within(dialog).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Ustawienie domyślne · 1",
      "Twoje sceny · 1",
      "Dzieci i rodzina · 1",
      "U kogoś w domu · 1",
      "Sąsiedzi i osiedle · 1",
    ]);
    expect(within(dialog).getByRole("link", { name: "Utwórz własną scenę" })).toHaveAttribute("href", "/scenes/new?returnTo=%2Fgroups%2Fg1%2Fedit&picker=test");

    fireEvent.click(within(dialog).getByRole("button", { name: "Dzieci i rodzina" }));
    expect(within(dialog).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Dzieci i rodzina · 1"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Wszystkie" }));
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Szukaj sceny" }), { target: { value: "ognisko" } });
    expect(within(dialog).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Twoje sceny · 1",
      "Sąsiedzi i osiedle · 1",
    ]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Ognisko" }));
    expect(within(dialog).getByText("Ognisko", { selector: "strong" })).toBeInTheDocument();
    expect(onChangeSpy).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Wybierz" }));

    expect(onChangeSpy).toHaveBeenLastCalledWith("s-ognisko");
    expect(screen.queryByRole("dialog")).toBeNull();
    // The picked tile moves to the front of the row and is scrolled into view.
    await waitFor(() => expect(scrolled).toEqual(["Ognisko"]));
    expect(screen.getAllByRole("radio")[0]).toBe(screen.getByRole("radio", { name: "Ognisko" }));
  });

  it("link points to /scenes/new and opens no dialog", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "term", group: { scene_template_id: null, scene: null } });

    const link = await screen.findByRole("link", { name: "Utwórz własną scenę" });
    expect(link).toHaveAttribute("href", "/scenes/new?returnTo=%2Fgroups%2Fg1%2Fedit&picker=test");
    expect(link).toHaveTextContent("Utwórz własną scenę");
    fireEvent.click(link);

    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes/new"));
    expect(screen.getByText("Kreator sceny")).toBeInTheDocument();
  });

  it("back from the editor picks the new scene once and puts it first; another picker's scene is ignored", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA, GRY);
    renderPicker({ variant: "group" }, { pickedScene: { picker: "test", sceneId: GRY.id } });
    const picked = await screen.findByRole("radio", { name: "Wieczór gier" });
    expect(picked).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByRole("radio")[0]).toBe(picked);
    expect(onChangeSpy.mock.calls).toEqual([[GRY.id]]);

    cleanup();
    onChangeSpy.mockClear();
    renderPicker({ variant: "group" }, { pickedScene: { picker: "other", sceneId: GRY.id } });
    await screen.findByRole("radio", { name: "Wieczór gier" });
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it("at the limit „Utwórz” is inert and described by the note, in the row and in the dialog", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    vi.mocked(getMyScenes).mockResolvedValue({ scenes: [PLAZA, GRY], max_scenes: 2 });
    renderPicker({ variant: "group" });
    const create = await screen.findByRole("button", { name: "Utwórz własną scenę" });
    expect(create).toHaveAttribute("aria-disabled", "true");
    expect(create).toHaveAccessibleDescription(/Masz już 2 sceny — to limit/);
    expect(screen.getByRole("link", { name: "Moje sceny" })).toHaveAttribute("href", "/scenes");
    fireEvent.click(create);
    expect(getTestLocation().pathname).toBe("/groups/g1/edit");
    fireEvent.click(screen.getByRole("button", { name: /Wszystkie sceny/ }));
    expect(within(screen.getByRole("dialog")).queryByRole("link")).toBeNull();
  });

  it("foreign current user scene shows selected with tag and note", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA);
    renderPicker({ variant: "group", initial: "u-ania", saved: { scene_template_id: "u-ania", scene: KUCHNIA_ANI } });

    const own = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    const ania = within(own).getByRole("radio", { name: "Kuchnia u Ani" });
    expect(within(own).getAllByRole("radio")[0]).toBe(ania);
    expect(ania).toHaveAttribute("aria-checked", "true");
    expect(ania).toHaveTextContent("Scena innego organizatora");
    expect(ania).toHaveAccessibleDescription(
      "5 miejsc Scena innego organizatora Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach.",
    );
    expect(
      screen.getByText("Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach."),
    ).toBeInTheDocument();
    expect(screen.queryByText("niedostępny – wycofany przez admina")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko na plaży" }));
    expect(ania).toHaveAttribute("aria-disabled", "true");
    onChangeSpy.mockClear();
    fireEvent.click(ania);
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it("own blocked current scene greyed and selectable only as value; blocked own scenes hidden otherwise", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA, ZABLOKOWANA, INNA_ZABLOKOWANA);
    renderPicker({ variant: "group", initial: "u-blok", saved: { scene_template_id: "u-blok", scene: null } });

    const blocked = await screen.findByRole("radio", { name: "Zablokowana sala" });
    expect(blocked).toHaveAttribute("aria-checked", "true");
    expect(blocked).not.toHaveAttribute("aria-disabled");
    expect(blocked).toHaveTextContent("Zablokowana przez administratora");
    expect(blocked.querySelector(".grayscale")).not.toBeNull();
    expect(screen.queryByRole("radio", { name: "Druga zablokowana" })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko na plaży" }));
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    onChangeSpy.mockClear();
    fireEvent.click(blocked);
    expect(onChangeSpy).not.toHaveBeenCalled();
    cleanup();

    renderPicker({ variant: "group" });
    await screen.findByRole("radio", { name: "Ognisko na plaży" });
    expect(screen.queryByRole("radio", { name: "Zablokowana sala" })).toBeNull();
    expect(screen.queryByText("Zablokowana przez administratora")).toBeNull();
  });

  it("unpublished badge only for non-user scenes; resolved-differs case reads Scena niedostępna", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    mine(PLAZA);
    // An own scene is unpublished on the wire too, but it is no withdrawn template.
    renderPicker({ variant: "group", initial: "u-plaza", saved: { scene_template_id: "u-plaza", scene: PLAZA } });
    expect(await screen.findByRole("radio", { name: "Ognisko na plaży" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("niedostępny – wycofany przez admina")).toBeNull();
    cleanup();

    // A blocked co-organizer's scene: the group resolves to another scene.
    renderPicker({ variant: "group", initial: "u-obcy", saved: { scene_template_id: "u-obcy", scene: OGNISKO } });
    const own = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    const unavailable = within(own).getByRole("radio", { name: "Scena niedostępna" });
    expect(unavailable).toHaveAttribute("aria-checked", "true");
    expect(unavailable.querySelector("img")).toBeNull();
    expect(unavailable.textContent).toBe("Scena niedostępna✓");
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toEqual([unavailable]);
    expect(screen.queryByText("niedostępny – wycofany przez admina")).toBeNull();
  });
});

describe("ScenePicker — group variant", () => {
  it("names the admin default as the first option, or offers no scene without one", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "group" });

    const own = await screen.findByRole("radiogroup", { name: "Scena spotkań" });
    expect(screen.getByText("Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.")).toBeInTheDocument();
    const first = within(own).getAllByRole("radio")[0];
    expect(first).toHaveAccessibleName("Domyślna");
    expect(first).toHaveAttribute("aria-checked", "true");
    expect(within(own).getAllByRole("radio").slice(1).map((r) => r.textContent)).toEqual([
      expect.stringContaining("Boisko piłkarskie"),
      expect.stringContaining("Stół biesiadny"),
      expect.stringContaining("Ognisko"),
    ]);
    expect(screen.getByRole("radio", { name: "Stół biesiadny" })).toHaveAccessibleDescription("22 miejsca");
    cleanup();

    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "group" });
    const none = await screen.findByRole("radio", { name: "Bez sceny" });
    expect(none).toHaveAccessibleDescription("Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.");
  });

  it("writes the picked id, and null for the first option", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "group" });

    fireEvent.click(await screen.findByRole("radio", { name: "Boisko piłkarskie" }));
    expect(onChangeSpy).toHaveBeenLastCalledWith("s-boisko");
    expect(screen.getByRole("radio", { name: "Boisko piłkarskie" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: "Domyślna" }));
    expect(onChangeSpy).toHaveBeenLastCalledWith(null);
    // Every option is a plain button, so none of them submits the host form.
    screen.getAllByRole("radio").forEach((radio) => expect(radio).toHaveAttribute("type", "button"));
  });

  it("moves and selects with the arrows, wrapping to the first option", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "group" });

    const boisko = await screen.findByRole("radio", { name: "Boisko piłkarskie" });
    fireEvent.click(boisko);
    fireEvent.keyDown(boisko, { key: "ArrowRight" });
    const stol = screen.getByRole("radio", { name: "Stół biesiadny" });
    expect(onChangeSpy).toHaveBeenLastCalledWith("s-stol");
    expect(stol).toHaveFocus();
    expect(stol.tabIndex).toBe(0);
    expect(boisko.tabIndex).toBe(-1);

    fireEvent.keyDown(stol, { key: "ArrowUp" });
    expect(boisko).toHaveFocus();
    fireEvent.keyDown(boisko, { key: "ArrowLeft" });
    expect(onChangeSpy).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("radio", { name: "Bez sceny" })).toHaveFocus();
  });

  it("keeps an unpublished current template checked, then disabled once another is picked", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "group", initial: "s-piknik", saved: { scene_template_id: "s-piknik", scene: PIKNIK } });

    const piknik = await screen.findByRole("radio", { name: "Piknik" });
    expect(piknik).toHaveAttribute("aria-checked", "true");
    expect(piknik).not.toHaveAttribute("aria-disabled");
    expect(piknik).toHaveTextContent("niedostępny – wycofany przez admina");
    expect(piknik.querySelector(".grayscale")).not.toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    expect(piknik).toHaveAttribute("aria-checked", "false");
    expect(piknik).toHaveAttribute("aria-disabled", "true");
    onChangeSpy.mockClear();
    fireEvent.click(piknik);
    expect(onChangeSpy).not.toHaveBeenCalled();
  });
});

describe("ScenePicker — term variant", () => {
  it("offers 'Jak w grupie' first, checked for null, with the info line while overridden", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "term", group: { scene_template_id: "s-boisko", scene: BOISKO } });

    const own = await screen.findByRole("radiogroup", { name: "Wygląd spotkania" });
    expect(
      screen.getByText("Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania."),
    ).toBeInTheDocument();
    const first = within(own).getAllByRole("radio")[0];
    expect(first).toHaveAccessibleName("Jak w grupie (Boisko piłkarskie)");
    expect(first).toHaveAccessibleDescription("Zmiana sceny grupy zmieni też ten termin.");
    expect(first).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("Ten termin ma inną scenę niż grupa.")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Stół biesiadny" }));
    expect(screen.getByText("Ten termin ma inną scenę niż grupa.")).toBeInTheDocument();

    fireEvent.click(first);
    expect(onChangeSpy).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText("Ten termin ma inną scenę niż grupa.")).toBeNull();
    cleanup();

    renderPicker({ variant: "term", group: { scene_template_id: null, scene: OGNISKO } });
    expect(await screen.findByRole("radio", { name: "Jak w grupie (Domyślna scena: Ognisko)" })).toHaveAccessibleDescription(
      "Grupa nie ma własnej sceny – działa domyślna admina.",
    );
    cleanup();

    renderPicker({ variant: "term", group: { scene_template_id: null, scene: null } });
    expect(await screen.findByRole("radio", { name: "Jak w grupie (brak sceny)" })).toHaveAccessibleDescription(
      "Ani grupa, ani admin nie mają sceny.",
    );
  });

  it("shows a skeleton while loading and a retry on error", async () => {
    let fail = true;
    vi.mocked(getSceneTemplates).mockImplementation(() =>
      fail ? Promise.reject(new Error("network")) : Promise.resolve(list(null)),
    );
    renderPicker({ variant: "term" });

    expect(screen.getByRole("status", { name: "Wczytywanie scen" })).toBeInTheDocument();
    expect(await screen.findByText("Nie udało się wczytać scen.")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).toBeNull();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await waitFor(() => expect(screen.getAllByRole("radiogroup")).toHaveLength(1));
  });
});
