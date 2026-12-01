import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMeetingAvatar, getSceneTemplates, type SceneTemplateListResponse } from "../api/scenes";
import { ScenePicker, type SceneSource } from "../features/scenes/ScenePicker";
import { makeScene, makeSceneList, makeSeats } from "./fixtures/scenes";
import { withQueryClient } from "./queryClient";

vi.mock("../api/scenes", () => ({
  getMeetingAvatar: vi.fn(),
  getSceneTemplates: vi.fn(),
}));

const BOISKO = makeScene({ id: "s-boisko", name: "Boisko piłkarskie", category: "SPORT" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "PUBLIC" });
const STOL = makeScene({
  id: "s-stol",
  name: "Stół biesiadny",
  category: "PARTY",
  layout: { total: 22, rest: 0, seat_size: 4, organizer: [80, 20], rest_point: [80, 190], seats: makeSeats(22) },
});
const PIKNIK = makeScene({ id: "s-piknik", name: "Piknik", category: "PARTY", is_published: false });

function list(defaultId: string | null = null): SceneTemplateListResponse {
  // Server order is not the category order: the picker sorts by the enum order.
  return makeSceneList([OGNISKO, BOISKO, STOL], defaultId);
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

function renderPicker(props: Props) {
  return render(withQueryClient(<Harness {...props} />));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMeetingAvatar).mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
});

describe("ScenePicker — group variant", () => {
  it("names the admin default as the first option, or offers no scene without one", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "group" });

    const group = await screen.findByRole("radiogroup", { name: "Wygląd grupy" });
    expect(screen.getByRole("heading", { level: 3, name: "Wygląd grupy" })).toBeInTheDocument();
    expect(screen.getByText("Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.")).toBeInTheDocument();
    const radios = within(group).getAllByRole("radio");
    expect(radios[0]).toHaveAccessibleName("Domyślna scena (Ognisko)");
    expect(radios[0]).toHaveAccessibleDescription(
      "Ustawiona przez administratora. Zmieni się, gdy admin wybierze inną.",
    );
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    // Categories in the enum order, tiles with the seat label (L14 plural rule).
    expect(within(group).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Sport",
      "Przyjęcia",
      "Miejsca publiczne",
    ]);
    expect(radios.slice(1).map((r) => r.textContent)).toEqual([
      expect.stringContaining("Boisko piłkarskie"),
      expect.stringContaining("Stół biesiadny"),
      expect.stringContaining("Ognisko"),
    ]);
    expect(screen.getByRole("radio", { name: "Stół biesiadny" })).toHaveAccessibleDescription("22 miejsca");
    expect(screen.getByRole("radio", { name: "Ognisko" })).toHaveAccessibleDescription("12 miejsc");
    cleanup();

    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "group" });
    const none = await screen.findByRole("radio", { name: "Bez sceny" });
    expect(none).toHaveAccessibleDescription(
      "Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.",
    );
  });

  it("writes the picked id, and null for the first option", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "group" });

    fireEvent.click(await screen.findByRole("radio", { name: "Boisko piłkarskie" }));
    expect(onChangeSpy).toHaveBeenLastCalledWith("s-boisko");
    expect(screen.getByRole("radio", { name: "Boisko piłkarskie" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: "Domyślna scena (Ognisko)" }));
    expect(onChangeSpy).toHaveBeenLastCalledWith(null);
    // Every option is a plain button, so none of them submits the host form.
    screen.getAllByRole("radio").forEach((radio) => expect(radio).toHaveAttribute("type", "button"));
  });

  it("moves and selects with the arrows, with a roving tabindex", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list(null));
    renderPicker({ variant: "group", initial: "s-boisko" });

    const boisko = await screen.findByRole("radio", { name: "Boisko piłkarskie" });
    const tabbable = () => screen.getAllByRole("radio").filter((r) => r.tabIndex === 0);
    expect(tabbable()).toEqual([boisko]);

    fireEvent.keyDown(boisko, { key: "ArrowRight" });
    const stol = screen.getByRole("radio", { name: "Stół biesiadny" });
    expect(onChangeSpy).toHaveBeenLastCalledWith("s-stol");
    expect(stol).toHaveFocus();
    expect(tabbable()).toEqual([stol]);

    fireEvent.keyDown(stol, { key: "ArrowUp" });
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
    expect(piknik).toHaveAttribute("aria-checked", "false");
  });
});

describe("ScenePicker — term variant", () => {
  it("offers 'Jak w grupie' first, checked for null, with the info line while overridden", async () => {
    vi.mocked(getSceneTemplates).mockResolvedValue(list("s-ognisko"));
    renderPicker({ variant: "term", group: { scene_template_id: "s-boisko", scene: BOISKO } });

    const group = await screen.findByRole("radiogroup", { name: "Wygląd spotkania" });
    expect(
      screen.getByText("Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania."),
    ).toBeInTheDocument();
    const first = within(group).getAllByRole("radio")[0];
    expect(first).toHaveAccessibleName("Jak w grupie (Boisko piłkarskie)");
    expect(first).toHaveAccessibleDescription("Zmiana sceny grupy zmieni też ten termin.");
    expect(first).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("Ten termin ma inną scenę niż grupa.")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Stół biesiadny" }));
    expect(screen.getByText("Ten termin ma inną scenę niż grupa.")).toBeInTheDocument();

    fireEvent.click(first);
    expect(onChangeSpy).toHaveBeenLastCalledWith(null);
    expect(first).toHaveAttribute("aria-checked", "true");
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
    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Wygląd spotkania" })).toBeInTheDocument());
  });
});
