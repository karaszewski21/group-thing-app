import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { SceneLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { AvatarSection } from "../components/AvatarSection";
import { SceneEditor, type SceneValue } from "../components/SceneEditor";
import { Stage } from "../components/Stage";

function layout(seats: [number, number][], rest = 0): SceneLayout {
  return { total: seats.length + rest, rest, seat_size: 6, organizer: [80, 20], rest_point: [140, 184], seats };
}

const THREE_SEATS: [number, number][] = [
  [40, 60],
  [80, 100],
  [120, 140],
];

function Harness({ initial, variant }: { initial: SceneLayout; variant?: "own" }) {
  const [value, setValue] = useState<SceneValue>({ layout: initial, fit: null });
  return (
    <>
      <SceneEditor value={value} onChange={(next) => setValue(next)} background={null} dark={false} variant={variant} />
      <output data-testid="layout">{JSON.stringify(value.layout)}</output>
    </>
  );
}

const current = (): SceneLayout => JSON.parse(screen.getByTestId("layout").textContent ?? "null");
const seat = (n: number) => screen.getByRole("button", { name: new RegExp(`^Miejsce ${n}\\b`) });
const field = (name: string) => screen.getByRole("textbox", { name });
const split = () => screen.getByRole("slider", { name: "Miejsca ↔ reszta" });

describe("SceneEditor", () => {
  it("keeps the number fields, the seats ↔ rest slider and the summary in sync", () => {
    render(<Harness initial={layout(THREE_SEATS)} />);

    fireEvent.change(field("Reszta"), { target: { value: "2" } });
    expect(current().seats).toHaveLength(1);
    expect(split()).toHaveValue("1");
    expect(screen.getByText("1 miejsce na scenie + reszta 2 = 3 osób")).toBeInTheDocument();

    fireEvent.change(split(), { target: { value: "3" } });
    expect(field("Reszta")).toHaveValue("0");
    expect(current()).toMatchObject({ total: 3, rest: 0 });
    expect(current().seats).toHaveLength(3);

    fireEvent.change(field("Liczba osób"), { target: { value: "5" } });
    expect(field("Reszta")).toHaveValue("2");
    expect(split()).toHaveAttribute("max", "5");
  });

  it("removes the selected seat with Delete but never the last one, and the slider stops at one seat", () => {
    render(<Harness initial={layout(THREE_SEATS.slice(0, 2))} />);

    fireEvent.keyDown(seat(2), { key: "Delete" });
    expect(current().seats).toEqual([[40, 60]]);
    expect(current().rest).toBe(1);

    fireEvent.keyDown(seat(1), { key: "Delete" });
    fireEvent.keyDown(seat(1), { key: "Backspace" });
    expect(current().seats).toEqual([[40, 60]]);
    expect(split()).toHaveAttribute("min", "1");
    expect(screen.getByRole("button", { name: "Usuń zaznaczone" })).toBeDisabled();
  });

  it("moves a handle with the arrows by 1, or 5 with Shift", () => {
    render(<Harness initial={layout(THREE_SEATS)} />);

    fireEvent.keyDown(seat(1), { key: "ArrowRight" });
    fireEvent.keyDown(seat(1), { key: "ArrowDown", shiftKey: true });
    expect(current().seats[0]).toEqual([41, 65]);

    fireEvent.keyDown(screen.getByRole("button", { name: /^Miejsce organizatora/ }), { key: "ArrowLeft", shiftKey: true });
    expect(current().organizer).toEqual([75, 20]);
  });

  it("never deletes the organizer or the rest point", () => {
    render(<Harness initial={layout(THREE_SEATS, 2)} />);

    fireEvent.keyDown(screen.getByRole("button", { name: /^Miejsce organizatora/ }), { key: "Delete" });
    fireEvent.keyDown(screen.getByRole("button", { name: /^Punkt reszty/ }), { key: "Delete" });
    expect(current()).toMatchObject({ total: 5, rest: 2 });
    expect(current().seats).toHaveLength(3);
  });

  it("undoes the last change with „Cofnij” and with Ctrl+Z", () => {
    render(<Harness initial={layout(THREE_SEATS)} />);

    fireEvent.keyDown(seat(1), { key: "ArrowRight" });
    fireEvent.keyDown(seat(3), { key: "Delete" });
    expect(current().seats).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    expect(current().seats).toEqual([
      [41, 60],
      [80, 100],
      [120, 140],
    ]);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(current().seats[0]).toEqual([40, 60]);
    expect(screen.getByRole("button", { name: "Cofnij" })).toBeDisabled();
  });
});

describe("AvatarSection", () => {
  const background = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };

  it("previews the background by default, uploads another avatar at once and goes back to the background", () => {
    const onUpload = vi.fn();
    const onUseBackground = vi.fn();
    const { container, rerender } = render(
      <AvatarSection
        name="Ognisko"
        background={background}
        fit={null}
        uploaded={null}
        onUpload={onUpload}
        onUseBackground={onUseBackground}
      />,
    );

    const images = [...container.querySelectorAll("img")];
    expect(images.length).toBeGreaterThan(0);
    images.forEach((img) => expect(img.getAttribute("src")).toContain("/bg/"));
    expect(screen.queryByRole("button", { name: "Użyj tła sceny" })).not.toBeInTheDocument();

    const file = new File(["x"], "a.webp", { type: "image/webp" });
    fireEvent.change(screen.getByLabelText("Wgraj inny awatar"), { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file);

    rerender(
      <AvatarSection
        name="Ognisko"
        background={background}
        fit={null}
        uploaded={{ url: "https://cdn/av/w1600.webp", thumb_url: "https://cdn/av/w400.webp", fit: null }}
        onUpload={onUpload}
        onUseBackground={onUseBackground}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Użyj tła sceny" }));
    expect(onUseBackground).toHaveBeenCalledTimes(1);
  });
});

describe("SceneEditor on the own-scene page", () => {
  it("steps the total, adds a seat from the rest, deletes the selected one from its bubble and undoes it", () => {
    render(<Harness initial={layout(THREE_SEATS, 1)} variant="own" />);

    expect(screen.getByRole("region", { name: "Miejsca dla gości" })).toBeInTheDocument();
    expect(field("Ile osób może przyjść?")).toHaveValue("4");
    expect(screen.getByText("3 na zdjęciu")).toBeInTheDocument();
    expect(screen.getByText(/pozostali 1 w kółku „\+1” w rogu/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ile osób może przyjść?: więcej" }));
    expect(current()).toMatchObject({ total: 5, rest: 2 });

    fireEvent.click(screen.getByRole("button", { name: "Kółko" }));
    expect(current()).toMatchObject({ total: 5, rest: 1 });
    expect(current().seats).toHaveLength(4);

    fireEvent.keyDown(seat(2), { key: "Enter" });
    const bubble = screen.getByRole("group", { name: "Miejsce 2" });
    fireEvent.click(within(bubble).getByRole("button", { name: "Usuń" }));
    expect(current().seats).toHaveLength(3);
    expect(current().rest).toBe(2);

    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    expect(current().seats).toHaveLength(4);
  });

  it("says every guest has a seat and offers no „＋ Kółko” then", () => {
    render(<Harness initial={layout(THREE_SEATS)} variant="own" />);

    expect(screen.getByText(/Każdy ma swoje kółko na zdjęciu/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kółko" })).not.toBeInTheDocument();
  });

  it("sets the seat size with Małe, Średnie and Duże", () => {
    render(<Harness initial={layout(THREE_SEATS)} variant="own" />);

    const sizes = screen.getByRole("radiogroup", { name: "Wielkość kółek" });
    expect(within(sizes).getByRole("radio", { name: "Średnie" })).toBeChecked();
    expect(within(sizes).getByRole("radio", { name: "Duże" })).not.toBeChecked();
    fireEvent.click(within(sizes).getByRole("radio", { name: "Małe" }));
    expect(current().seat_size).toBe(4.5);
    expect(within(sizes).getByRole("radio", { name: "Małe" })).toBeChecked();
  });

  it("marks the current „Ułożenie”: by hand, evenly as one undo step, and by hand again after a move", () => {
    render(<Harness initial={layout(THREE_SEATS)} variant="own" />);
    const tile = (name: string) => within(screen.getByRole("radiogroup", { name: "Ułożenie" })).getByRole("radio", { name });

    expect(tile("Ręcznie")).toBeChecked();
    expect(screen.getByText("3 osoby · ręcznie")).toBeInTheDocument();
    fireEvent.click(tile("Rzędy"));
    expect(new Set(current().seats.map((p) => p[1])).size).toBe(1);
    expect(tile("Rzędy")).toBeChecked();
    expect(screen.getByText("3 osoby · rzędy")).toBeInTheDocument();

    fireEvent.keyDown(seat(1), { key: "ArrowDown" });
    expect(tile("Ręcznie")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    expect(tile("Rzędy")).toBeChecked();
    fireEvent.click(tile("Ręcznie"));
    expect(tile("Ręcznie")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    expect(current().seats).toEqual(THREE_SEATS);
  });

  it("gives a new person a seat in the same arrangement up to 12 seats, then counts them in „+N”", () => {
    render(<Harness initial={layout(THREE_SEATS)} variant="own" />);

    expect(screen.queryByRole("button", { name: /^Punkt reszty/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Koło" }));
    fireEvent.click(screen.getByRole("button", { name: "Ile osób może przyjść?: więcej" }));
    expect(current()).toMatchObject({ total: 4, rest: 0 });
    expect(current().seats).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "Koło" })).toBeChecked();

    fireEvent.change(field("Ile osób może przyjść?"), { target: { value: "15" } });
    expect(current()).toMatchObject({ total: 15, rest: 3 });
    expect(screen.getByRole("button", { name: /^Punkt reszty/ })).toHaveTextContent("+3");
  });

  it("shows the preview card instead of the editing controls and returns to editing", () => {
    render(<Harness initial={layout(THREE_SEATS, 1)} variant="own" />);

    fireEvent.click(screen.getByRole("button", { name: "Podgląd" }));
    expect(screen.getByRole("button", { name: "Podgląd" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("slider", { name: "Zapisanych osób" })).toHaveAttribute("max", "4");
    expect(screen.queryByRole("group", { name: /Edycja miejsc/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Wróć do edycji" }));
    expect(screen.getByRole("group", { name: /Edycja miejsc/ })).toBeInTheDocument();
  });

  it("without a background asks for a photo first, or lets the user go on without one", () => {
    const onUpload = vi.fn();
    render(
      <SceneEditor
        variant="own"
        value={{ layout: layout(THREE_SEATS), fit: null }}
        onChange={vi.fn()}
        background={null}
        dark={false}
        onUploadBackground={onUpload}
      />,
    );

    expect(screen.getByRole("heading", { name: "Zdjęcie miejsca spotkań" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Podgląd" })).not.toBeInTheDocument();
    // The photo step names what makes a good photo instead of a second upload button.
    expect(screen.getByText("JPG, PNG lub WebP, do 15 MB.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Dodaj zdjęcie")).not.toBeInTheDocument();
    const file = new File(["x"], "sala.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Zrób lub wybierz zdjęcie"), { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file);

    fireEvent.click(screen.getByRole("button", { name: "Zacznij bez zdjęcia" }));
    expect(screen.queryByRole("heading", { name: "Zdjęcie miejsca spotkań" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Podgląd" })).toBeInTheDocument();
  });
});

describe("AvatarSection on the own-scene page", () => {
  it("names the section „Awatar sceny” and offers „Wgraj awatar” and „Użyj tła sceny” without a moderation tag", () => {
    const avatar = { url: "https://cdn/av/w1600.webp", thumb_url: "https://cdn/av/w400.webp", fit: null };
    render(
      <AvatarSection
        name="Ognisko"
        title="Awatar sceny"
        uploadLabel="Wgraj awatar"
        background={null}
        fit={null}
        uploaded={avatar}
        onUpload={vi.fn()}
        onUseBackground={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Awatar sceny" })).toBeInTheDocument();
    expect(screen.getByLabelText("Wgraj awatar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Użyj tła sceny" })).toBeInTheDocument();
    expect(screen.queryByText(/Odrzucone|W weryfikacji|Admin odrzucił/)).not.toBeInTheDocument();
  });
});

describe("Stage", () => {
  it("draws no dim layer and no seat pads over a background", () => {
    const { container } = render(
      <Stage layout={layout(THREE_SEATS)} fit={null} background="https://cdn/bg/w1600.webp" dark={false} view="edit" />,
    );
    expect(container.querySelector(".scene-image")).toBeInTheDocument();
    expect(container.querySelector("[data-scene-dim], .stage-dim")).toBeNull();
    expect(container.querySelectorAll("[data-seat-pad], .seat-pad")).toHaveLength(0);
  });
});
