import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import { ApiError } from "../api/client";
import type { SceneResponse } from "../api/scenes";
import * as scenesApi from "../api/scenes";
import type { AppSettingsResponse } from "../api/settings";
import * as settingsApi from "../api/settings";
import { SettingsPage } from "../features/admin/SettingsPage";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/settings", () => ({
  getAppSettings: vi.fn(),
  updateAppSettings: vi.fn(),
  uploadMeetingAvatar: vi.fn(),
  deleteMeetingAvatar: vi.fn(),
}));

vi.mock("../api/scenes", () => ({
  getSceneTemplates: vi.fn(),
  getMeetingAvatar: vi.fn(),
}));

const SETTINGS: AppSettingsResponse = {
  max_featured_items: 3,
  default_scene_template_id: null,
  meeting_avatar: null,
  max_user_scenes: 20,
  updated_at: "2026-11-27T10:00:00",
};

const AVATAR = { url: "/media/meeting-w1600.webp", thumb_url: "/media/meeting-w400.webp" };

function template(id: string, name: string): SceneResponse {
  return {
    id,
    name,
    category: "BASIC",
    organizer_role: null,
    layout: { total: 1, rest: 0, seat_size: 40, organizer: [100, 100], rest_point: [200, 200], seats: [[150, 150]] },
    background: null,
    background_fit: null,
    avatar: null,
    dark: false,
    is_published: true,
    is_user_scene: false,
  };
}

const CAMPFIRE = template("11111111-1111-4111-8111-111111111111", "Ognisko");
const GYM = template("22222222-2222-4222-8222-222222222222", "Sala gimnastyczna");

const LABEL = "Limit wyróżnionych rzeczy";
const SCENES_LABEL = "Limit scen na użytkownika";
const SAVE = "Zapisz";

function renderPage(client = createTestQueryClient()) {
  const QueryWrapper = createQueryWrapper(client);
  return renderWithRoute(<SettingsPage />, {
    url: "/admin/settings",
    wrapper: ({ children }) => (
      <QueryWrapper>
        <ChakraProvider value={system}>{children}</ChakraProvider>
      </QueryWrapper>
    ),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(settingsApi.getAppSettings).mockResolvedValue(SETTINGS);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue({ templates: [CAMPFIRE, GYM], default_template_id: null });
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
});

const SCENE_LABEL = "Domyślna scena";
const AVATAR_INPUT = "Wgraj nowy awatar spotkania";
const FILE_ERROR = "Plik musi być obrazem JPG, PNG lub WebP do 15 MB.";

function imageFile(type = "image/png", size = 1024): File {
  const file = new File(["x"], "avatar", { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("SettingsPage", () => {
  it("loads the settings and shows the limit as a text integer input", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Ustawienia" })).toBeInTheDocument();
    expect(screen.getByText("Ogólne ustawienia aplikacji")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Wyróżnione rzeczy" })).toBeInTheDocument();
    const input = screen.getByLabelText(LABEL);
    expect(input).toHaveValue("3");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("pattern", "[0-9]*");
    expect(
      screen.getByText(
        "Ile rzeczy jeden użytkownik może wyróżnić naraz (0–20). 0 = wyróżnianie wyłączone. Po zmniejszeniu limitu istniejące wyróżnienia zostają.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the ≤ 20 alert for 25 and disables save", async () => {
    renderPage();

    const input = await screen.findByLabelText(LABEL);
    fireEvent.change(input, { target: { value: "25" } });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Limit wyróżnionych rzeczy musi być liczbą całkowitą ≤ 20.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining(alert.id));
    expect(screen.getByRole("button", { name: SAVE })).toBeDisabled();

    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: SAVE })).toBeEnabled();
  });

  it.each(["abc", ""])("shows an inline error for %j", async (raw) => {
    renderPage();

    const input = await screen.findByLabelText(LABEL);
    fireEvent.change(input, { target: { value: raw } });

    expect(screen.getByRole("alert")).toHaveTextContent("Limit wyróżnionych rzeczy musi być liczbą całkowitą ≥ 0.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: SAVE })).toBeDisabled();
  });

  it("sends the read updated_at and shows the server's 409 verbatim", async () => {
    const message = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.";
    vi.mocked(settingsApi.updateAppSettings).mockRejectedValue(
      new ApiError(409, "Conflict", { status: 409, error: "Conflict", message }),
    );
    renderPage();

    fireEvent.change(await screen.findByLabelText(LABEL), { target: { value: "5" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        max_featured_items: 5,
        default_scene_template_id: null,
        max_user_scenes: 20,
        updated_at: SETTINGS.updated_at,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("lists Brak plus the published templates and saves the picked default scene", async () => {
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({
      ...SETTINGS,
      default_scene_template_id: GYM.id,
      updated_at: "2026-11-27T11:00:00",
    });
    renderPage();

    const select = await screen.findByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() =>
      expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toEqual([
        "Brak",
        "Ognisko",
        "Sala gimnastyczna",
      ]),
    );
    expect(select).toHaveValue("");
    expect(
      screen.getByText("Pokazuje się w grupach i terminach, które nie mają własnej sceny. Domyślną sceną może być tylko scena systemowa."),
    ).toBeInTheDocument();

    fireEvent.change(select, { target: { value: GYM.id } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        max_featured_items: 3,
        default_scene_template_id: GYM.id,
        max_user_scenes: 20,
        updated_at: SETTINGS.updated_at,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Zapisano ustawienia.");
  });

  it("default scene picker lists only the public templates", async () => {
    renderPage();

    const select = await screen.findByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() =>
      expect(Array.from((select as HTMLSelectElement).options).map((o) => [o.value, o.text])).toEqual([
        ["", "Brak"],
        [CAMPFIRE.id, "Ognisko"],
        [GYM.id, "Sala gimnastyczna"],
      ]),
    );
    expect(scenesApi.getSceneTemplates).toHaveBeenCalled();
  });

  it("keeps the unsaved draft over an own avatar upload and then saves with the post-upload updated_at", async () => {
    const afterUpload: AppSettingsResponse = { ...SETTINGS, meeting_avatar: AVATAR, updated_at: "2026-11-27T12:00:00" };
    vi.mocked(settingsApi.uploadMeetingAvatar).mockImplementation(async () => {
      vi.mocked(settingsApi.getAppSettings).mockResolvedValue(afterUpload);
      return afterUpload;
    });
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({ ...afterUpload, max_featured_items: 7 });
    renderPage();

    const input = await screen.findByLabelText(LABEL);
    fireEvent.change(input, { target: { value: "7" } });
    const select = screen.getByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() => expect((select as HTMLSelectElement).options).toHaveLength(3));
    fireEvent.change(select, { target: { value: CAMPFIRE.id } });

    const file = imageFile("image/webp");
    await act(async () => {
      fireEvent.change(screen.getByLabelText(AVATAR_INPUT), { target: { files: [file] } });
    });
    await waitFor(() => expect(settingsApi.uploadMeetingAvatar).toHaveBeenCalledWith(file));
    expect(await screen.findByRole("button", { name: "Usuń (wróć do koloru marki)" })).toBeInTheDocument();

    expect(screen.getByLabelText(LABEL)).toHaveValue("7");
    expect(screen.getByRole("combobox", { name: SCENE_LABEL })).toHaveValue(CAMPFIRE.id);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });
    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        max_featured_items: 7,
        default_scene_template_id: CAMPFIRE.id,
        max_user_scenes: 20,
        updated_at: afterUpload.updated_at,
      }),
    );
  });

  it("saves a draft kept over a foreign change with the seeded updated_at and shows the server's 409", async () => {
    const message = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.";
    vi.mocked(settingsApi.updateAppSettings).mockRejectedValue(
      new ApiError(409, "Conflict", { status: 409, error: "Conflict", message }),
    );
    const client = createTestQueryClient();
    renderPage(client);

    fireEvent.change(await screen.findByLabelText(LABEL), { target: { value: "9" } });

    // Another admin saved meanwhile; the refetch brings their newer token.
    vi.mocked(settingsApi.getAppSettings).mockResolvedValue({
      ...SETTINGS,
      max_featured_items: 4,
      updated_at: "2026-11-27T14:00:00",
    });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["app-settings"] });
    });
    expect(screen.getByLabelText(LABEL)).toHaveValue("9");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        max_featured_items: 9,
        default_scene_template_id: null,
        max_user_scenes: 20,
        updated_at: SETTINGS.updated_at,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("limit field parses, shows inline error and disables submit when invalid", async () => {
    renderPage();

    const input = await screen.findByLabelText(SCENES_LABEL);
    expect(input).toHaveValue("20");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("pattern", "[0-9]*");
    expect(
      screen.getByText(
        "Ile własnych scen może utworzyć jeden użytkownik (0–100). Obniżenie limitu zostawia istniejące sceny; użytkownicy powyżej limitu nie dodadzą nowych.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "101" } });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Limit scen na użytkownika musi być liczbą całkowitą ≤ 100.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining(alert.id));
    expect(screen.getByRole("button", { name: SAVE })).toBeDisabled();

    fireEvent.change(input, { target: { value: "x" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Limit scen na użytkownika musi być liczbą całkowitą ≥ 0.");
    expect(screen.getByRole("button", { name: SAVE })).toBeDisabled();

    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: SAVE })).toBeEnabled();
  });

  it("submits max_user_scenes", async () => {
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({
      ...SETTINGS,
      max_user_scenes: 35,
      updated_at: "2026-11-27T11:00:00",
    });
    renderPage();

    fireEvent.change(await screen.findByLabelText(SCENES_LABEL), { target: { value: "35" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        max_featured_items: 3,
        default_scene_template_id: null,
        max_user_scenes: 35,
        updated_at: SETTINGS.updated_at,
      }),
    );
  });

  it.each([
    ["a GIF", imageFile("image/gif")],
    ["a file over 15 MB", imageFile("image/jpeg", 15 * 1024 * 1024 + 1)],
  ])("rejects %s on the client with the inline error", async (_label, file) => {
    renderPage();

    const fileInput = await screen.findByLabelText(AVATAR_INPUT);
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByRole("alert")).toHaveTextContent(FILE_ERROR);
    expect(settingsApi.uploadMeetingAvatar).not.toHaveBeenCalled();
  });

  it("shows the uploaded avatar and deletes it at once without a dialog", async () => {
    vi.mocked(settingsApi.getAppSettings).mockResolvedValue({ ...SETTINGS, meeting_avatar: AVATAR });
    vi.mocked(settingsApi.deleteMeetingAvatar).mockImplementation(async () => {
      vi.mocked(settingsApi.getAppSettings).mockResolvedValue({ ...SETTINGS, updated_at: "2026-11-27T13:00:00" });
      return { ...SETTINGS, updated_at: "2026-11-27T13:00:00" };
    });
    const { container } = renderPage();

    const remove = await screen.findByRole("button", { name: "Usuń (wróć do koloru marki)" });
    expect(container.querySelector(`img[src="${AVATAR.url}"]`)).not.toBeNull();

    await act(async () => {
      fireEvent.click(remove);
    });

    expect(settingsApi.deleteMeetingAvatar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(container.querySelector(`img[src="${AVATAR.url}"]`)).toBeNull());
    expect(screen.queryByRole("button", { name: "Usuń (wróć do koloru marki)" })).not.toBeInTheDocument();
  });
});
