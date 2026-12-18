import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import type { SceneTemplate } from "../domain";
import { TemplateListPage } from "../pages/TemplateListPage";

const reply = (status: number, body: unknown) => ({
  status,
  headers: {},
  body: body === undefined ? "" : JSON.stringify(body),
});
const fetchMock = () => vi.mocked(window.PluginSDK.hostApp.fetch);

function template(id: string, name: string, is_default = false): SceneTemplate {
  return {
    id,
    name,
    category: "HOME",
    organizer_role: null,
    layout: defaultLayout(),
    background: null,
    background_fit: null,
    avatar: null,
    dark: false,
    avatar_uploaded: false,
    is_published: true,
    sort_order: 0,
    is_default,
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
  };
}

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  fetchMock().mockResolvedValueOnce(reply(200, [template("d", "Domyślna scena", true), template("k", "Kuchnia")]));
  render(
    <MemoryRouter>
      <TemplateListPage />
    </MemoryRouter>,
  );
});

describe("TemplateListPage delete", () => {
  it("offers no delete on the default template and deletes another after a confirm", async () => {
    fetchMock().mockResolvedValueOnce(reply(204, undefined));

    fireEvent.click(await screen.findByRole("button", { name: "Usuń szablon Kuchnia" }));
    expect(screen.queryByRole("button", { name: "Usuń szablon Domyślna scena" })).not.toBeInTheDocument();
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń" }));

    await waitFor(() => expect(screen.queryByText("Kuchnia")).not.toBeInTheDocument());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(fetchMock()).toHaveBeenLastCalledWith("/api/admin/scene-templates/k", { method: "DELETE" });
  });

  it("shows the server's refusal and keeps the template", async () => {
    const message = "To domyślna scena, nie można jej usunąć. Najpierw wybierz inną w ustawieniach.";
    fetchMock().mockResolvedValueOnce(reply(409, { message }));

    fireEvent.click(await screen.findByRole("button", { name: "Usuń szablon Kuchnia" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByText("Kuchnia")).toBeInTheDocument();
  });
});
