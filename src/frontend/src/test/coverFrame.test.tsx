import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaFrame, OwnerMedia } from "../api/media";
import { coverShapesFor } from "../features/organization-public/coverShapes";
import { OwnerPageEditingContext, type OwnerPageEditing } from "../features/owner-page/ownerPageEditing";
import { PhotoSlotButton } from "../features/owner-page/PhotoSlotButton";
import { CENTERED_FRAME, coverFrameStyle, dragFrame, hiddenPixels } from "../utils/coverFrame";

const setFrame = vi.fn<(mediaId: string, frame: MediaFrame) => Promise<void>>();
const upload = vi.fn<() => Promise<void>>();
const notify = vi.fn();

function cover(overrides: Partial<OwnerMedia> = {}): OwnerMedia {
  return {
    id: "c-1",
    kind: "COVER",
    status: "APPROVED",
    url: "https://cdn.test/c-1.webp",
    thumb_url: "https://cdn.test/c-1-t.webp",
    sort_order: 0,
    frame: null,
    ...overrides,
  };
}

function slot(media: OwnerMedia[]) {
  const editing: OwnerPageEditing = {
    faceKind: "LOGO",
    media,
    coverShapes: coverShapesFor("EXCHANGE"),
    actions: { upload, remove: vi.fn(), setFrame, reorder: vi.fn() },
    initials: "MS",
    name: { label: "Nazwa", hint: "", editLabel: "Zmień nazwę", save: vi.fn() },
    about: { label: "O nas", placeholder: "", addLabel: "Dodaj opis", editLabel: "Zmień opis", save: vi.fn() },
    openDesign: vi.fn(),
    notify,
  };
  return (
    <OwnerPageEditingContext.Provider value={editing}>
      <PhotoSlotButton kind="COVER" look="pill" />
    </OwnerPageEditingContext.Provider>
  );
}

function openFrame() {
  fireEvent.click(screen.getByRole("button", { name: /baner/ }));
  fireEvent.click(screen.getByRole("button", { name: "Ustaw kadr" }));
  return screen.getByRole("dialog", { name: "Ustaw kadr" });
}

beforeEach(() => {
  vi.resetAllMocks();
  setFrame.mockResolvedValue(undefined);
  upload.mockResolvedValue(undefined);
});

describe("coverFrame", () => {
  it("pins the same point for position and zoom, and leaves an unset frame to the default", () => {
    expect(coverFrameStyle(null)).toBeUndefined();
    expect(coverFrameStyle({ x: 20, y: 0, zoom: 150 })).toEqual({
      objectPosition: "20% 0%",
      transform: "scale(1.5)",
      transformOrigin: "20% 0%",
    });
  });

  it("knows how much of the image a banner cuts off", () => {
    const image = { width: 1600, height: 1000 };
    expect(hiddenPixels(image, { width: 320, height: 100 }, 100)).toEqual({ width: 0, height: 100 });
    expect(hiddenPixels(image, { width: 320, height: 100 }, 200)).toEqual({ width: 320, height: 300 });
    expect(hiddenPixels({ width: 0, height: 0 }, { width: 320, height: 100 }, 100)).toEqual({ width: 0, height: 0 });
  });

  it.each([
    { name: "dragging down shows more of the top", dx: 0, dy: 25, expected: { x: 50, y: 25 } },
    { name: "dragging up shows more of the bottom", dx: 0, dy: -25, expected: { x: 50, y: 75 } },
    { name: "the drag stops at the edge", dx: 0, dy: 500, expected: { x: 50, y: 0 } },
    { name: "a direction with nothing cut off stays", dx: 80, dy: 0, expected: { x: 50, y: 50 } },
  ])("$name", ({ dx, dy, expected }) => {
    expect(dragFrame(CENTERED_FRAME, dx, dy, { width: 0, height: 100 })).toEqual({ ...expected, zoom: 100 });
  });
});

describe("Ustaw kadr", () => {
  it("previews every banner shape, the current layout's first, and saves the sliders' frame", async () => {
    render(slot([cover({ frame: { x: 30, y: 40, zoom: 110 } })]));
    const dialog = openFrame();

    expect(within(dialog).getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual([
      "Spotkania i Rzeczy",
      "Klasyczny",
      "Wizytówka",
    ]);
    fireEvent.change(within(dialog).getByLabelText("Góra – dół"), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText("Przybliżenie"), { target: { value: "160" } });
    for (const image of dialog.querySelectorAll("img")) {
      expect(image).toHaveStyle({ objectPosition: "30% 5%", transform: "scale(1.6)" });
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz kadr" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(setFrame).toHaveBeenCalledWith("c-1", { x: 30, y: 5, zoom: 160 });
    expect(notify).toHaveBeenCalledWith("Zapisano kadr");
  });

  it("opens the frame of a just uploaded banner", async () => {
    const { rerender, container } = render(slot([]));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj baner" }));
    upload.mockImplementation(async () => rerender(slot([cover({ id: "c-2", status: "PENDING" })])));
    const input = container.querySelector("input[type=file]");
    if (!input) throw new Error("no file input");
    fireEvent.change(input, { target: { files: [new File(["x"], "b.png", { type: "image/png" })] } });

    const dialog = await screen.findByRole("dialog", { name: "Ustaw kadr" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz kadr" }));

    await waitFor(() => expect(setFrame).toHaveBeenCalledWith("c-2", CENTERED_FRAME));
    expect(notify).toHaveBeenLastCalledWith("Zapisano kadr — zobaczysz go na stronie po sprawdzeniu banera");
  });

  it("keeps the editor open with the message when saving fails", async () => {
    setFrame.mockRejectedValue(new Error("Nie udało się zapisać kadru. Spróbuj ponownie."));
    render(slot([cover()]));
    const dialog = openFrame();
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz kadr" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nie udało się zapisać kadru.");
    expect(within(dialog).getByRole("button", { name: "Zapisz kadr" })).toBeEnabled();
  });
});
