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
    category: "HOME",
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

const step = (name: string) => screen.getByRole("region", { name });
const stepHead = (name: string) => within(step(name)).getAllByRole("button")[0];
const openStep = (name: string) => fireEvent.click(stepHead(name));

describe("TemplateEditPage in own-scene mode", () => {
  it("hides Kolejność, Opublikowany and the back link, shows the three steps and saves to /api/scenes/{id}", async () => {
    const background = { url: "https://cdn/bg/w1600.webp", thumb_url: "https://cdn/bg/w400.webp" };
    fetchMock()
      .mockResolvedValueOnce(reply(200, ownScene({ background })))
      .mockResolvedValue(reply(200, ownScene({ background, dark: true, updated_at: "2026-12-01T10:00:01" })));
    renderOwn();

    // With a background the editor opens on the seats.
    expect(await screen.findByRole("region", { name: "Miejsca dla gości" })).toBeInTheDocument();
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "true");
    expect(stepHead("Zdjęcie")).toHaveAttribute("aria-expanded", "false");
    expect(stepHead("Nazwa i kafel")).toHaveTextContent("Ognisko na plaży · U kogoś w domu");
    expect(fetchMock()).toHaveBeenCalledWith(`/api/scenes/${SCENE_ID}`);
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sceny/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Kolejność")).not.toBeInTheDocument();
    expect(screen.queryByText("Opublikowany")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Zdjęcie miejsca spotkań" })).not.toBeInTheDocument();

    openStep("Nazwa i kafel");
    const meta = step("Nazwa i kafel");
    expect(within(meta).getByLabelText("Nazwa sceny")).toHaveValue("Ognisko na plaży");
    expect(within(meta).getByLabelText("Kategoria")).toBeInTheDocument();
    expect(within(meta).getByLabelText(/Własny obrazek/)).toBeInTheDocument();
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "false");

    openStep("Zdjęcie");
    const zdjecie = step("Zdjęcie");
    expect(within(zdjecie).getByLabelText("Zmień zdjęcie")).toBeInTheDocument();
    expect(within(zdjecie).getByRole("slider", { name: "Przybliżenie" })).toBeInTheDocument();

    fireEvent.click(within(zdjecie).getByRole("switch", { name: "Przyciemnij zdjęcie" }));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
    const [url, init] = fetchMock().mock.calls[1];
    expect(url).toBe(`/api/scenes/${SCENE_ID}`);
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body ?? "null")).toEqual({
      name: "Ognisko na plaży",
      category: "HOME",
      organizer_role: null,
      layout: defaultLayout(),
      background_fit: null,
      dark: true,
      updated_at: "2026-12-01T10:00:00",
    });
    // The host shows the save status; the plugin only shows errors and conflicts.
    await waitFor(() => expect(window.PluginSDK.thisPlugin.saveState).toHaveBeenLastCalledWith("idle"));
    expect(screen.queryByText("Zapisano")).not.toBeInTheDocument();
    expect(stepHead("Zdjęcie")).toHaveTextContent("Zdjęcie dodane · przyciemnione");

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

    fireEvent.click(await screen.findByRole("button", { name: "Zacznij bez zdjęcia" }));
    openStep("Nazwa i kafel");
    const meta = step("Nazwa i kafel");
    fireEvent.click(within(meta).getByRole("button", { name: "trener" }));
    expect(within(meta).getByLabelText("Podpis przy gwiazdce")).toHaveValue("trener");
    expect(screen.getByRole("button", { name: /^Miejsce organizatora/ })).toHaveTextContent("trener");
    expect(within(meta).getByRole("button", { name: "trener" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(JSON.parse(fetchMock().mock.calls[1][1]?.body ?? "null")).toMatchObject({ organizer_role: "trener" });
  });

  it("without a photo starts on step 1 with the other steps locked, then walks the steps with Dalej and Wstecz", async () => {
    fetchMock().mockResolvedValueOnce(reply(200, ownScene()));
    renderOwn();

    expect(await screen.findByRole("heading", { name: "Zdjęcie miejsca spotkań" })).toBeInTheDocument();
    expect(stepHead("Zdjęcie")).toHaveAttribute("aria-expanded", "true");
    expect(within(step("Zdjęcie")).getByText("JPG, PNG lub WebP, do 15 MB.")).toBeInTheDocument();
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-disabled", "true");
    openStep("Miejsca dla gości");
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Kroki" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Zacznij bez zdjęcia" }));
    expect(stepHead("Zdjęcie")).toHaveTextContent("Bez zdjęcia");
    const bar = screen.getByRole("navigation", { name: "Kroki" });
    fireEvent.click(within(bar).getByRole("button", { name: "Dalej: miejsca" }));
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(bar).getByRole("button", { name: "Dalej: opis" }));
    expect(stepHead("Nazwa i kafel")).toHaveAttribute("aria-expanded", "true");
    expect(within(bar).queryByRole("button", { name: /Dalej/ })).not.toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: "Wstecz" }));
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "true");

    // Picking a seat on the stage opens „Miejsca dla gości”.
    openStep("Nazwa i kafel");
    fireEvent.keyDown(screen.getByRole("button", { name: /^Miejsce 1\./ }), { key: "Enter" });
    expect(stepHead("Miejsca dla gości")).toHaveAttribute("aria-expanded", "true");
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

    fireEvent.click(await screen.findByRole("button", { name: "Zacznij bez zdjęcia" }));
    fireEvent.click(screen.getByRole("switch", { name: "Przyciemnij zdjęcie" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ta scena jest zablokowana przez administratora.");
    fireEvent.click(within(alert).getByRole("button", { name: "Odśwież" }));

    await waitFor(() => expect(screen.queryByLabelText("Nazwa sceny")).not.toBeInTheDocument());
    expect(screen.getByText("Ta scena jest zablokowana przez administratora.")).toBeInTheDocument();
  });
});
