import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BackgroundSection } from "../components/BackgroundSection";
import type { SceneImage } from "../domain";

const IMAGE: SceneImage = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };

function renderSection(background: SceneImage | null) {
  const props = { background, fit: null, onUpload: vi.fn(), onFit: vi.fn() };
  render(
    <BackgroundSection {...props}>
      <p>Ciemne tło</p>
    </BackgroundSection>,
  );
  return props;
}

describe("BackgroundSection", () => {
  it("offers „Wgraj tło” without a background, no crop, and names a wrong file before uploading", () => {
    const props = renderSection(null);

    expect(screen.getByRole("heading", { name: "Tło" })).toBeInTheDocument();
    expect(screen.getByLabelText("Wgraj tło").closest("label")).toHaveClass("outline-button", "file");
    expect(screen.getByText("JPG, PNG lub WebP, do 15 MB.")).toBeInTheDocument();
    expect(screen.getByText("Ciemne tło")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    const huge = new File(["x"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(huge, "size", { value: 16 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText("Wgraj tło"), { target: { files: [huge] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Plik jest za duży (maks. 15 MB).");
    fireEvent.change(screen.getByLabelText("Wgraj tło"), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.");
    expect(props.onUpload).not.toHaveBeenCalled();
  });

  it("with a background offers „Zmień tło” and the crop, without a moderation status or a dim", () => {
    const props = renderSection(IMAGE);

    const file = new File(["x"], "nowe.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Zmień tło"), { target: { files: [file] } });
    expect(props.onUpload).toHaveBeenCalledWith(file);
    expect(screen.queryByRole("button", { name: "Usuń tło" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Przyciemnienie" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Odrzucone|W weryfikacji|Admin/)).not.toBeInTheDocument();

    // „Kadrowanie” shows one offset slider at a time.
    expect(screen.getByRole("slider", { name: "Poziomo" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pionowo" }));
    fireEvent.change(screen.getByRole("slider", { name: "Pionowo" }), { target: { value: "0.5" } });
    expect(props.onFit).toHaveBeenLastCalledWith({ zoom: 1, x: 0, y: 0.5 }, "y");
    fireEvent.change(screen.getByRole("slider", { name: "Powiększenie" }), { target: { value: "1.5" } });
    expect(props.onFit).toHaveBeenLastCalledWith({ zoom: 1.5, x: 0, y: 0 }, "zoom");
  });
});
