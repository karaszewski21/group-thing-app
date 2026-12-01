import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UnsavedChangesDialog } from "../features/editor/UnsavedChangesDialog";

describe("UnsavedChangesDialog", () => {
  it("describes the appearance draft by default", () => {
    render(<UnsavedChangesDialog onDiscard={() => {}} onKeepEditing={() => {}} />);
    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription("Wybrany układ i kolory nie zostały zapisane.");
  });

  it("shows the body text it is given", () => {
    render(<UnsavedChangesDialog body="Zapis trwa." onDiscard={() => {}} onKeepEditing={() => {}} />);
    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription("Zapis trwa.");
  });
});
