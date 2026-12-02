import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import type { OwnScene } from "../domain";
import { TemplateEditPage } from "../pages/TemplateEditPage";

type HostResponse = { status: number; headers: Record<string, string>; body: string };

const reply = (status: number, body: unknown): HostResponse => ({ status, headers: {}, body: JSON.stringify(body) });
const fetchMock = () => vi.mocked(window.PluginSDK.hostApp.fetch);
const uploadMock = () => vi.mocked(window.PluginSDK.hostApp.uploadImage);

const SCENE_ID = "7c1d2e3f-4a5b-4c6d-8e7f-001122334455";

function ownScene(overrides: Partial<OwnScene> = {}): OwnScene {
  return {
    id: SCENE_ID,
    name: "Ognisko na plaży",
    category: "BASIC",
    organizer_role: null,
    layout: defaultLayout(),
    background: null,
    background_fit: null,
    avatar: null,
    dark: false,
    is_published: false,
    is_user_scene: true,
    blocked: false,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
    ...overrides,
  };
}

function renderOwn() {
  render(
    <MemoryRouter initialEntries={[`/mine/${SCENE_ID}`]}>
      <Routes>
        <Route path="/mine/:id" element={<TemplateEditPage mode="own" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const section = (name: string) => screen.getByRole("heading", { name }).closest("section")!;

describe("TemplateEditPage in own-scene mode", () => {
  it("hides Kolejność, Opublikowany and the back link, shows the four groups and saves to /api/scenes/{id}", async () => {
    const background = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene({ background })))
      .mockResolvedValue(reply(200, ownScene({ background, dark: true, updated_at: "2026-12-01T10:00:01" })));
    renderOwn();

    expect(await screen.findByRole("heading", { name: "Dane sceny" })).toBeInTheDocument();
    expect(fetchMock()).toHaveBeenCalledWith(`/api/scenes/${SCENE_ID}`);
    expect(screen.getByRole("heading", { name: "Układ" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tło" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Awatar sceny" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sceny/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Kolejność")).not.toBeInTheDocument();
    expect(screen.queryByText("Opublikowany")).not.toBeInTheDocument();

    const data = section("Dane sceny");
    expect(within(data).getByLabelText("Nazwa")).toHaveValue("Ognisko na plaży");
    expect(within(data).getByLabelText("Kategoria")).toBeInTheDocument();
    expect(within(data).getByLabelText("Rola organizatora")).toBeInTheDocument();
    expect(within(data).getByText("Nazwa i rola są sprawdzane jak inne teksty w aplikacji.")).toBeInTheDocument();

    const tlo = section("Tło");
    expect(within(tlo).getByLabelText("Zmień tło")).toBeInTheDocument();
    expect(within(tlo).getByRole("slider", { name: "Powiększenie" })).toBeInTheDocument();
    expect(within(tlo).getByText("JPG, PNG lub WebP, do 15 MB.")).toBeInTheDocument();
    expect(within(section("Awatar sceny")).getByLabelText("Wgraj awatar")).toBeInTheDocument();

    fireEvent.click(within(tlo).getByRole("switch", { name: "Ciemne tło" }));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
    const [url, init] = fetchMock().mock.calls[1];
    expect(url).toBe(`/api/scenes/${SCENE_ID}`);
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body ?? "null")).toEqual({
      name: "Ognisko na plaży",
      category: "BASIC",
      organizer_role: null,
      layout: defaultLayout(),
      background_fit: null,
      dark: true,
      updated_at: "2026-12-01T10:00:00",
    });
    // The host shows the save status; the plugin only shows errors and conflicts.
    await waitFor(() => expect(window.PluginSDK.thisPlugin.saveState).toHaveBeenLastCalledWith("idle"));
    expect(screen.queryByText("Zapisano")).not.toBeInTheDocument();

    uploadMock().mockResolvedValue(reply(200, ownScene({ background, updated_at: "2026-12-01T10:00:02" })));
    const file = new File(["x"], "plaza.jpg", { type: "image/jpeg" });
    fireEvent.change(within(tlo).getByLabelText("Zmień tło"), { target: { files: [file] } });
    await waitFor(() => expect(uploadMock()).toHaveBeenCalledWith(`/api/scenes/${SCENE_ID}/background`, file));
  });

  it("on a phone switches the sections with the tabs Układ, Tło, Awatar, Dane", async () => {
    fetchMock().mockResolvedValueOnce(reply(200, ownScene()));
    renderOwn();

    const tabs = await screen.findByRole("group", { name: "Sekcje edytora" });
    expect(within(tabs).getAllByRole("button").map((button) => button.textContent)).toEqual(["Układ", "Tło", "Awatar", "Dane"]);
    expect(within(tabs).getByRole("button", { name: "Układ" })).toHaveAttribute("aria-pressed", "true");
    expect(section("Dane sceny")).toHaveClass("tab-hidden");
    expect(section("Układ")).not.toHaveClass("tab-hidden");

    fireEvent.click(within(tabs).getByRole("button", { name: "Dane" }));
    expect(section("Dane sceny")).not.toHaveClass("tab-hidden");
    expect(section("Układ")).toHaveClass("tab-hidden");
    expect(section("Tło")).toHaveClass("tab-hidden");
    expect(section("Awatar sceny")).toHaveClass("tab-hidden");
  });

  it("shows the blocked message and no editor for a blocked scene", async () => {
    fetchMock().mockResolvedValueOnce(reply(200, ownScene({ blocked: true })));
    renderOwn();

    expect(await screen.findByText("Ta scena jest zablokowana przez administratora.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nazwa")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Edycja miejsc/ })).not.toBeInTheDocument();
  });

  it("shows the server message and „Odśwież” after a PUT 409", async () => {
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene()))
      .mockResolvedValueOnce(reply(409, { message: "Ta scena jest zablokowana przez administratora." }))
      .mockResolvedValueOnce(reply(200, ownScene({ blocked: true })));
    renderOwn();

    fireEvent.click(await screen.findByRole("switch", { name: "Ciemne tło" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ta scena jest zablokowana przez administratora.");
    fireEvent.click(within(alert).getByRole("button", { name: "Odśwież" }));

    await waitFor(() => expect(screen.queryByLabelText("Nazwa")).not.toBeInTheDocument());
    expect(screen.getByText("Ta scena jest zablokowana przez administratora.")).toBeInTheDocument();
  });
});
