import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { RichText } from "../components/shared/RichText";
import { RichTextEditor } from "../features/owner-page/RichTextEditor";
import { applyRichFormat, parseInline, parseRichText } from "../utils/richText";

describe("richText parser", () => {
  it.each([
    ["**gruby** tekst", [{ kind: "bold", children: [{ kind: "text", text: "gruby" }] }, { kind: "text", text: " tekst" }]],
    ["*kursywa*", [{ kind: "italic", children: [{ kind: "text", text: "kursywa" }] }]],
    ["_x_", [{ kind: "italic", children: [{ kind: "text", text: "x" }] }]],
    ["**a** i **b**", [
      { kind: "bold", children: [{ kind: "text", text: "a" }] },
      { kind: "text", text: " i " },
      { kind: "bold", children: [{ kind: "text", text: "b" }] },
    ]],
    ["2 * 3 * 4", [{ kind: "text", text: "2 * 3 * 4" }]],
    ["snake_case_name", [{ kind: "text", text: "snake_case_name" }]],
  ])("parses inline %s", (text, expected) => {
    expect(parseInline(text)).toEqual(expected);
  });

  it("groups lines into paragraphs, headings, lists and quotes", () => {
    const blocks = parseRichText("## Kim jesteśmy\nPierwsza linia\ndruga\n\n- jeden\n- dwa\n1. raz\n2) dwa\n> cytat");
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "bullets", "numbers", "quote"]);
    expect(blocks[1]).toEqual({ kind: "paragraph", lines: [[{ kind: "text", text: "Pierwsza linia" }], [{ kind: "text", text: "druga" }]] });
    expect(blocks[2]).toMatchObject({ kind: "bullets", items: [[{ text: "jeden" }], [{ text: "dwa" }]] });
  });
});

describe("applyRichFormat", () => {
  it("wraps the selection in bold and unwraps it on a second press", () => {
    const wrapped = applyRichFormat("ala ma kota", 4, 6, "bold");
    expect(wrapped).toEqual({ value: "ala **ma** kota", selectionStart: 6, selectionEnd: 8 });
    expect(applyRichFormat(wrapped.value, 6, 8, "bold")).toEqual({ value: "ala ma kota", selectionStart: 4, selectionEnd: 6 });
  });

  it("inserts a selected placeholder without a selection and keeps spaces outside the markers", () => {
    expect(applyRichFormat("", 0, 0, "italic")).toEqual({ value: "*kursywa*", selectionStart: 1, selectionEnd: 8 });
    expect(applyRichFormat("a b ", 2, 4, "bold").value).toBe("a **b** ");
  });

  it("numbers every selected line and removes the prefixes when all have them", () => {
    const listed = applyRichFormat("jeden\n- dwa", 0, 9, "numbers");
    expect(listed.value).toBe("1. jeden\n2. dwa");
    expect(applyRichFormat(listed.value, 0, listed.value.length, "numbers").value).toBe("jeden\ndwa");
  });
});

describe("RichText", () => {
  it("renders formatting as elements and markup-like text as text", () => {
    render(<RichText text={"## O nas\n**Wymieniamy** rzeczy <script>alert(1)</script>\n- ubrania"} />);
    expect(screen.getByRole("heading", { level: 3, name: "O nas" })).toBeInTheDocument();
    expect(screen.getByText("Wymieniamy").tagName).toBe("STRONG");
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent("ubrania");
  });
});

function EditorHarness({ initial, maxLength = 1000 }: { initial: string; maxLength?: number }) {
  const [value, setValue] = useState(initial);
  return <RichTextEditor id="about" value={value} maxLength={maxLength} disabled={false} onChange={setValue} />;
}

describe("RichTextEditor", () => {
  it("bolds the selection from the toolbar and shows the preview", () => {
    render(<EditorHarness initial="ala ma kota" />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    field.setSelectionRange(4, 6);
    fireEvent.click(screen.getByRole("button", { name: "Pogrubienie" }));
    expect(field).toHaveValue("ala **ma** kota");

    fireEvent.click(screen.getByRole("button", { name: "Podgląd" }));
    expect(screen.getByText("ma").tagName).toBe("STRONG");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("does not apply a format that would pass the limit", () => {
    render(<EditorHarness initial="abcd" maxLength={5} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    field.setSelectionRange(0, 4);
    fireEvent.keyDown(field, { key: "b", ctrlKey: true });
    expect(field).toHaveValue("abcd");
  });
});
