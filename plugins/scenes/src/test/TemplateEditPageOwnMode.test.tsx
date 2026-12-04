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
  it("hides Kolejność, Opublikowany and the back link, shows the four sections and saves to /api/scenes/{id}", async () => {
    const background = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene({ background })))
      .mockResolvedValue(reply(200, ownScene({ background, dark: true, updated_at: "2026-12-01T10:00:01" })));
    renderOwn();

    expect(await screen.findByRole("heading", { name: "Opis" })).toBeInTheDocument();
    expect(fetchMock()).toHaveBeenCalledWith(`/api/scenes/${SCENE_ID}`);
    expect(screen.getByRole("heading", { name: "Miejsca" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Zdjęcie" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kafel" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sceny/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Kolejność")).not.toBeInTheDocument();
    expect(screen.queryByText("Opublikowany")).not.toBeInTheDocument();
    // With a background there is nothing to ask for first.
    expect(screen.queryByRole("heading", { name: "Zacznij od zdjęcia" })).not.toBeInTheDocument();

    const opis = section("Opis");
    expect(within(opis).getByLabelText("Nazwa sceny")).toHaveValue("Ognisko na plaży");
    expect(within(opis).getByLabelText("Kategoria")).toBeInTheDocument();

    const zdjecie = section("Zdjęcie");
    expect(within(zdjecie).getByLabelText("Zmień zdjęcie")).toBeInTheDocument();
    expect(within(zdjecie).getByRole("slider", { name: "Przybliżenie" })).toBeInTheDocument();
    expect(within(section("Kafel")).getByLabelText("Wybierz własny obrazek")).toBeInTheDocument();

    fireEvent.click(within(zdjecie).getByRole("switch", { name: "Przyciemnij zdjęcie" }));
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
    fireEvent.change(within(zdjecie).getByLabelText("Zmień zdjęcie"), { target: { files: [file] } });
    await waitFor(() => expect(uploadMock()).toHaveBeenCalledWith(`/api/scenes/${SCENE_ID}/background`, file));
  });

  it("signs the organizer with a suggestion and saves the role", async () => {
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene()))
      .mockResolvedValue(reply(200, ownScene({ organizer_role: "trener", updated_at: "2026-12-01T10:00:01" })));
    renderOwn();

    const opis = await screen.findByRole("heading", { name: "Opis" }).then((h) => h.closest("section")!);
    fireEvent.click(within(opis).getByRole("button", { name: "trener" }));
    expect(within(opis).getByLabelText("Jak podpisać organizatora?")).toHaveValue("trener");
    expect(within(opis).getByRole("button", { name: "trener" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(JSON.parse(fetchMock().mock.calls[1][1]?.body ?? "null")).toMatchObject({ organizer_role: "trener" });
  });

  it("on a phone shows one section under the tabs Zdjęcie, Miejsca, Opis, Kafel, starting with the photo when there is none", async () => {
    fetchMock().mockResolvedValueOnce(reply(200, ownScene()));
    renderOwn();

    const tabs = await screen.findByRole("navigation", { name: "Sekcje edytora" });
    expect(within(tabs).getAllByRole("button").map((button) => button.textContent)).toEqual(["Zdjęcie", "Miejsca", "Opis", "Kafel"]);
    expect(within(tabs).getByRole("button", { name: "Zdjęcie" })).toHaveAttribute("aria-pressed", "true");
    expect(section("Zdjęcie")).not.toHaveClass("tab-hidden");
    expect(section("Miejsca")).toHaveClass("tab-hidden");
    expect(screen.getByRole("heading", { name: "Zacznij od zdjęcia" })).toBeInTheDocument();

    fireEvent.click(within(tabs).getByRole("button", { name: "Opis" }));
    expect(section("Opis")).not.toHaveClass("tab-hidden");
    expect(section("Miejsca")).toHaveClass("tab-hidden");
    expect(section("Zdjęcie")).toHaveClass("tab-hidden");
    expect(section("Kafel")).toHaveClass("tab-hidden");

    // Picking a seat on the stage opens „Miejsca”.
    fireEvent.click(screen.getByRole("button", { name: "Zacznij bez zdjęcia" }));
    fireEvent.keyDown(screen.getByRole("button", { name: /^Miejsce 1\./ }), { key: "Enter" });
    expect(within(tabs).getByRole("button", { name: "Miejsca" })).toHaveAttribute("aria-pressed", "true");
    expect(section("Miejsca")).not.toHaveClass("tab-hidden");
  });

  it("shows the blocked message and no editor for a blocked scene", async () => {
    fetchMock().mockResolvedValueOnce(reply(200, ownScene({ blocked: true })));
    renderOwn();

    expect(await screen.findByText("Ta scena jest zablokowana przez administratora.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nazwa sceny")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Edycja miejsc/ })).not.toBeInTheDocument();
  });

  it("shows the server message and „Odśwież” after a PUT 409", async () => {
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene()))
      .mockResolvedValueOnce(reply(409, { message: "Ta scena jest zablokowana przez administratora." }))
      .mockResolvedValueOnce(reply(200, ownScene({ blocked: true })));
    renderOwn();

    fireEvent.click(await screen.findByRole("switch", { name: "Przyciemnij zdjęcie" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ta scena jest zablokowana przez administratora.");
    fireEvent.click(within(alert).getByRole("button", { name: "Odśwież" }));

    await waitFor(() => expect(screen.queryByLabelText("Nazwa sceny")).not.toBeInTheDocument());
    expect(screen.getByText("Ta scena jest zablokowana przez administratora.")).toBeInTheDocument();
  });
});
