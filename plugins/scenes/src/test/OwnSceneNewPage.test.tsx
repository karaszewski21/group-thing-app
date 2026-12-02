import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { OwnSceneNewPage } from "../pages/OwnSceneNewPage";

type HostResponse = { status: number; headers: Record<string, string>; body: string };

const reply = (status: number, body: unknown): HostResponse => ({ status, headers: {}, body: JSON.stringify(body) });
const fetchMock = () => vi.mocked(window.PluginSDK.hostApp.fetch);
const saveStateMock = () => vi.mocked(window.PluginSDK.thisPlugin.saveState);

const SCENE_ID = "7c1d2e3f-4a5b-4c6d-8e7f-001122334455";

function created(): unknown {
  return {
    id: SCENE_ID,
    name: "Nowa scena",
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
  };
}

function EditProbe() {
  const { pathname } = useLocation();
  return (
    <p>
      edit {pathname} {useNavigationType()}
    </p>
  );
}

function renderPage() {
  render(
    <StrictMode>
      <MemoryRouter initialEntries={["/mine/new"]}>
        <Routes>
          <Route path="/mine/new" element={<OwnSceneNewPage />} />
          <Route path="/mine/:id" element={<EditProbe />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );
}

describe("OwnSceneNewPage", () => {
  it("POSTs /api/scenes exactly once under StrictMode and reports saving", async () => {
    fetchMock().mockResolvedValue(reply(201, created()));
    renderPage();

    await screen.findByText(`edit /mine/${SCENE_ID} REPLACE`);
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock().mock.calls[0];
    expect(url).toBe("/api/scenes");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body ?? "null")).toEqual({ name: "Nowa scena", category: "BASIC", layout: defaultLayout() });
    expect(saveStateMock()).toHaveBeenCalledWith("saving");
  });

  it("navigates with replace to /mine/<id>", async () => {
    fetchMock().mockResolvedValue(reply(201, created()));
    renderPage();

    expect(await screen.findByText(`edit /mine/${SCENE_ID} REPLACE`)).toBeInTheDocument();
  });

  it("409 shows the server message in role=alert without a retry and reports idle", async () => {
    const message = "Masz już 10 scen — to limit. Usuń nieużywaną scenę, żeby dodać nową.";
    fetchMock().mockResolvedValue(reply(409, { message }));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).not.toBeInTheDocument();
    expect(saveStateMock()).toHaveBeenLastCalledWith("idle");
    expect(fetchMock()).toHaveBeenCalledTimes(1);
  });

  it("another error shows „Nie udało się utworzyć sceny.” with „Spróbuj ponownie”, which creates it", async () => {
    fetchMock().mockResolvedValueOnce(reply(500, {})).mockResolvedValueOnce(reply(201, created()));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się utworzyć sceny.");
    expect(saveStateMock()).toHaveBeenLastCalledWith("idle");
    expect(saveStateMock()).not.toHaveBeenCalledWith("error");
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    await screen.findByText(`edit /mine/${SCENE_ID} REPLACE`);
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
    expect(fetchMock().mock.calls[1][0]).toBe("/api/scenes");
  });
});
