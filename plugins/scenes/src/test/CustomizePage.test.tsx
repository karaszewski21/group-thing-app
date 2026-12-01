import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { CustomizePage } from "../pages/CustomizePage";
import { ownerMedia, ownerScene, reply, sceneTemplate, setSceneContext } from "./ownerScene";

const fetchMock = () => vi.mocked(window.PluginSDK.hostApp.fetch);
const uploadMock = () => vi.mocked(window.PluginSDK.hostApp.uploadImage);
const restoreButton = () => screen.queryByRole("button", { name: "Przywróć szablon" });

describe("CustomizePage", () => {
  it.each([
    ["group", "g1", "/api/groups/g1/scene"],
    ["term", "t1", "/api/terms/t1/scene"],
  ] as const)("loads the %s scene named by the host context, without template metadata", async (target, id, url) => {
    setSceneContext(target, id);
    fetchMock().mockResolvedValue(reply(200, ownerScene({ target })));
    render(<CustomizePage />);

    expect(await screen.findByRole("heading", { name: "Układ" })).toBeInTheDocument();
    expect(fetchMock()).toHaveBeenCalledWith(url);
    expect(screen.getByRole("heading", { name: "Tło" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Awatar sceny" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Sekcje edytora" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Nazwa")).not.toBeInTheDocument();
    expect(screen.queryByText("Opublikowany")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Kategoria")).not.toBeInTheDocument();
  });

  it("starts a template-less scene from the default layout and PUTs it before the first upload", async () => {
    setSceneContext("group", "g1");
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownerScene({ template: null, layout: null })))
      .mockResolvedValue(reply(200, ownerScene({ template: null, scene_updated_at: "2026-12-01T10:00:01" })));
    uploadMock().mockResolvedValue(
      reply(200, ownerScene({ template: null, background: ownerMedia("APPROVED"), scene_updated_at: "2026-12-01T10:00:02" })),
    );
    render(<CustomizePage />);

    const file = new File(["x"], "tlo-boisko.jpg", { type: "image/jpeg" });
    fireEvent.change(await screen.findByLabelText("Wgraj tło"), { target: { files: [file] } });

    await waitFor(() => expect(uploadMock()).toHaveBeenCalledWith("/api/groups/g1/scene/background", file));
    const [url, init] = fetchMock().mock.calls[1];
    expect(url).toBe("/api/groups/g1/scene");
    expect(JSON.parse(init?.body ?? "null")).toMatchObject({ layout: defaultLayout(), scene_updated_at: null });
    expect(fetchMock().mock.invocationCallOrder[1]).toBeLessThan(uploadMock().mock.invocationCallOrder[0]);
    expect(await screen.findByText("tlo-boisko.jpg")).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Przyciemnienie" })).toBeInTheDocument();
  });

  it("on an inheriting term hides the restore, and „Użyj tła sceny” DELETEs the avatar and shows the term's own scene", async () => {
    setSceneContext("term", "t1");
    fetchMock()
      .mockResolvedValueOnce(
        reply(200, ownerScene({ target: "term", inherits: true, background: ownerMedia("APPROVED"), avatar: ownerMedia("APPROVED", "av") })),
      )
      .mockResolvedValueOnce(
        reply(200, ownerScene({ target: "term", background: ownerMedia("APPROVED"), scene_updated_at: "2026-12-01T10:00:01" })),
      );
    render(<CustomizePage />);

    fireEvent.click(await screen.findByRole("button", { name: "Użyj tła sceny" }));
    expect(restoreButton()).not.toBeInTheDocument();

    await waitFor(() => expect(fetchMock()).toHaveBeenCalledWith("/api/terms/t1/scene/avatar", { method: "DELETE" }));
    await waitFor(() => expect(restoreButton()).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Użyj tła sceny" })).not.toBeInTheDocument();
  });

  it.each([
    [
      "with a template",
      sceneTemplate(),
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „Boisko”.",
    ],
    [
      "without a template",
      null,
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa wróci do sceny bez szablonu.",
    ],
  ])("shows the restore body of a group %s", async (_label, template, body) => {
    setSceneContext("group", "g1");
    fetchMock().mockResolvedValueOnce(reply(200, ownerScene({ template, layout_customized: true })));
    render(<CustomizePage />);

    await waitFor(() => expect(restoreButton()).toBeInTheDocument());
    fireEvent.click(restoreButton()!);
    expect(screen.getByRole("alertdialog", { name: "Przywrócić szablon?" })).toHaveTextContent(body);
  });

  it.each([
    [
      "with its own template",
      sceneTemplate({ name: "Plaża" }),
      "tpl-1",
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin zostanie przy szablonie „Plaża”.",
    ],
    [
      "without its own template in a group with one",
      sceneTemplate(),
      null,
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin wróci do sceny grupy.",
    ],
    [
      "without any template",
      null,
      null,
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin wróci do sceny grupy.",
    ],
  ])("confirms the restore of a term %s, then runs it", async (_label, template, ownTemplateId, body) => {
    setSceneContext("term", "t1");
    const scene = { target: "term" as const, template, own_template_id: ownTemplateId };
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownerScene({ ...scene, layout_customized: true, background: ownerMedia("APPROVED") })))
      .mockResolvedValueOnce(reply(200, ownerScene({ ...scene, scene_updated_at: "2026-12-01T10:00:03" })));
    render(<CustomizePage />);

    await waitFor(() => expect(restoreButton()).toBeInTheDocument());
    fireEvent.click(restoreButton()!);
    const dialog = screen.getByRole("alertdialog", { name: "Przywrócić szablon?" });
    expect(dialog).toHaveTextContent(body);

    fireEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(fetchMock()).toHaveBeenCalledTimes(1);

    fireEvent.click(restoreButton()!);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Przywróć szablon" }));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledWith("/api/terms/t1/scene/custom", { method: "DELETE" }));
    await waitFor(() => expect(screen.queryByText("Widoczne od razu. Admin może je odrzucić.")).not.toBeInTheDocument());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows „Ponów” after a failed save and „Odśwież” after a 409", async () => {
    setSceneContext("group", "g1");
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownerScene()))
      .mockResolvedValueOnce(reply(500, {}))
      .mockResolvedValueOnce(reply(409, { message: "Ktoś inny zmienił tę scenę. Odśwież stronę." }))
      .mockResolvedValue(reply(200, ownerScene({ scene_updated_at: "2026-12-01T10:00:05" })));
    render(<CustomizePage />);

    fireEvent.keyDown(await screen.findByRole("button", { name: /^Miejsce 1\b/ }), { key: "Delete" });
    expect(await screen.findByText("Nie udało się zapisać.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ponów" }));
    expect(await screen.findByText("Ktoś inny zmienił tę scenę. Odśwież stronę.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(4));
    expect(fetchMock().mock.calls[3]).toEqual(["/api/groups/g1/scene"]);
    await waitFor(() => expect(screen.queryByText(/Ktoś inny zmienił/)).not.toBeInTheDocument());
  });
});
