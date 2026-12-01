import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BackgroundSection } from "../components/BackgroundSection";
import type { OwnerMedia } from "../domain";
import { ownerMedia } from "./ownerScene";

function renderSection(image: OwnerMedia | null, fileName: string | null = null) {
  const props = {
    image,
    fileName,
    fit: null,
    dim: 30,
    onUpload: vi.fn(),
    onRemove: vi.fn(),
    onFit: vi.fn(),
    onDim: vi.fn(),
  };
  render(<BackgroundSection {...props} />);
  return props;
}

describe("BackgroundSection", () => {
  it("offers only „Wgraj tło” without an own background, and names a wrong file before uploading", () => {
    const props = renderSection(null);

    expect(screen.getByLabelText("Wgraj tło")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń tło" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Powiększenie" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Przyciemnienie" })).not.toBeInTheDocument();

    const huge = new File(["x"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(huge, "size", { value: 16 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText("Wgraj tło"), { target: { files: [huge] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Plik jest za duży (maks. 15 MB).");
    fireEvent.change(screen.getByLabelText("Wgraj tło"), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.");
    expect(props.onUpload).not.toHaveBeenCalled();
  });

  it("styles the upload and remove actions as the mockup's outline buttons", () => {
    renderSection(null);
    expect(screen.getByLabelText("Wgraj tło").closest("label")).toHaveClass("outline-button", "file");
    expect(screen.getByLabelText("Wgraj tło").closest("label")).not.toHaveClass("tc-primary-button");
  });

  it("hides crop and dim on a rejected background, keeping „Zmień zdjęcie” and „Usuń tło”", () => {
    const props = renderSection(ownerMedia("REJECTED"));

    expect(screen.getByText("Odrzucone")).toBeInTheDocument();
    expect(screen.getByText("Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Kadrowanie" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    expect(screen.getByLabelText("Zmień zdjęcie").closest("label")).toHaveClass("outline-button");
    fireEvent.click(screen.getByRole("button", { name: "Usuń tło" }));
    expect(props.onRemove).toHaveBeenCalledTimes(1);
    const file = new File(["x"], "nowe.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Zmień zdjęcie"), { target: { files: [file] } });
    expect(props.onUpload).toHaveBeenCalledWith(file);
  });

  it.each([
    ["APPROVED", null, "Widoczne od razu. Admin może je odrzucić."],
    ["PENDING", "W weryfikacji", null],
  ] as const)("shows a %s background with its status, crop and dim", (status, tag, text) => {
    const props = renderSection(ownerMedia(status), status === "APPROVED" ? "tlo-boisko.jpg" : null);

    expect(screen.getByText(status === "APPROVED" ? "tlo-boisko.jpg" : "Własne tło")).toBeInTheDocument();
    if (tag) expect(screen.getByText(tag)).toBeInTheDocument();
    else {
      expect(screen.queryByText("Odrzucone")).not.toBeInTheDocument();
      expect(screen.queryByText("W weryfikacji")).not.toBeInTheDocument();
    }
    if (text) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByLabelText("Zmień zdjęcie")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Usuń tło" }));
    expect(props.onRemove).toHaveBeenCalledTimes(1);

    // „Kadrowanie” shows one offset slider at a time.
    expect(screen.getByRole("slider", { name: "Poziomo" })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Pionowo" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pionowo" }));
    fireEvent.change(screen.getByRole("slider", { name: "Pionowo" }), { target: { value: "0.5" } });
    expect(props.onFit).toHaveBeenLastCalledWith({ zoom: 1, x: 0, y: 0.5 }, "y");
    expect(screen.getByRole("slider", { name: "Powiększenie" })).toBeInTheDocument();

    const dim = screen.getByRole("slider", { name: "Przyciemnienie" });
    expect(dim).toHaveAttribute("min", "0");
    expect(dim).toHaveAttribute("max", "60");
    expect(dim).toHaveAccessibleDescription("0–60%. Przy przyciemnieniu miejsca dostają jasną podkładkę.");
    fireEvent.change(dim, { target: { value: "45" } });
    expect(props.onDim).toHaveBeenLastCalledWith(45);
  });
});
