import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BackgroundSection } from "../components/BackgroundSection";
import type { SceneImage } from "../domain";

const IMAGE: SceneImage = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };

function renderSection(background: SceneImage | null) {
  const props = { background, fit: null, onUpload: vi.fn(), onFit: vi.fn() };
  render(
    <BackgroundSection {...props}>
      <p>Przyciemnij zdjęcie</p>
    </BackgroundSection>,
  );
  return props;
}

describe("BackgroundSection", () => {
  it("offers „Wybierz zdjęcie” without a background, no crop, and names a wrong file before uploading", () => {
    const props = renderSection(null);

    expect(screen.getByRole("heading", { name: "Zdjęcie" })).toBeInTheDocument();
    expect(screen.getByLabelText("Wybierz zdjęcie").closest("label")).toHaveClass("outline-button", "file");
    expect(screen.getByText("JPG, PNG lub WebP, do 15 MB.")).toBeInTheDocument();
    expect(screen.getByText("Przyciemnij zdjęcie")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    const huge = new File(["x"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(huge, "size", { value: 16 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText("Wybierz zdjęcie"), { target: { files: [huge] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Plik jest za duży (maks. 15 MB).");
    fireEvent.change(screen.getByLabelText("Wybierz zdjęcie"), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.");
    expect(props.onUpload).not.toHaveBeenCalled();
  });

  it("with a background offers „Zmień zdjęcie” and the zoom, without a moderation status or a dim", () => {
    const props = renderSection(IMAGE);

    const file = new File(["x"], "nowe.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Zmień zdjęcie"), { target: { files: [file] } });
    expect(props.onUpload).toHaveBeenCalledWith(file);
    expect(screen.queryByRole("button", { name: "Usuń tło" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Przyciemnienie" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Odrzucone|W weryfikacji|Admin/)).not.toBeInTheDocument();

    // Dragging the photo on the stage moves it; the card only zooms.
    expect(screen.queryByRole("slider", { name: "Poziomo" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider", { name: "Przybliżenie" }), { target: { value: "1.5" } });
    expect(props.onFit).toHaveBeenLastCalledWith({ zoom: 1.5, x: 0, y: 0 }, "zoom");
  });
});
