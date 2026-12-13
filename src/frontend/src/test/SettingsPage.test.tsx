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
  default_scene_template_id: null,
  meeting_avatar: null,
  message_archive_days: 90,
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
const ARCHIVE_LABEL = "Archiwizuj rozmowy po (dniach bez wiadomości)";
const ARCHIVE_FIELD_ID = "settings-message-archive-days";
const ARCHIVE_ERROR = "Podaj liczbę od 7 do 365.";
const AVATAR_INPUT = "Wgraj nowy awatar spotkania";
const FILE_ERROR = "Plik musi być obrazem JPG, PNG lub WebP do 15 MB.";

function imageFile(type = "image/png", size = 1024): File {
  const file = new File(["x"], "avatar", { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("SettingsPage", () => {
  it("has no plan limit fields and saves without limit keys", async () => {
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({ ...SETTINGS, updated_at: "2026-11-27T11:00:00" });
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Ustawienia" })).toBeInTheDocument();
    expect(screen.getByText("Ogólne ustawienia aplikacji")).toBeInTheDocument();
    await screen.findByRole("combobox", { name: SCENE_LABEL });
    expect(screen.queryByLabelText("Limit wyróżnionych rzeczy")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Limit scen na użytkownika")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Wyróżnione rzeczy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Sceny użytkowników" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox").map((field) => field.getAttribute("id"))).toEqual([ARCHIVE_FIELD_ID]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() => expect(settingsApi.updateAppSettings).toHaveBeenCalledTimes(1));
    expect(Object.keys(vi.mocked(settingsApi.updateAppSettings).mock.calls[0][0]).sort()).toEqual([
      "default_scene_template_id",
      "message_archive_days",
      "updated_at",
    ]);
  });

  it("sends the read updated_at and shows the server's 409 verbatim", async () => {
    const message = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.";
    vi.mocked(settingsApi.updateAppSettings).mockRejectedValue(
      new ApiError(409, "Conflict", { status: 409, error: "Conflict", message }),
    );
    renderPage();

    const select = await screen.findByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() => expect((select as HTMLSelectElement).options).toHaveLength(3));
    fireEvent.change(select, { target: { value: CAMPFIRE.id } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        default_scene_template_id: CAMPFIRE.id,
        message_archive_days: 90,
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
        default_scene_template_id: GYM.id,
        message_archive_days: 90,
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
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({ ...afterUpload, default_scene_template_id: CAMPFIRE.id });
    renderPage();

    const select = await screen.findByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() => expect((select as HTMLSelectElement).options).toHaveLength(3));
    fireEvent.change(select, { target: { value: CAMPFIRE.id } });

    const file = imageFile("image/webp");
    await act(async () => {
      fireEvent.change(screen.getByLabelText(AVATAR_INPUT), { target: { files: [file] } });
    });
    await waitFor(() => expect(settingsApi.uploadMeetingAvatar).toHaveBeenCalledWith(file));
    expect(await screen.findByRole("button", { name: "Usuń (wróć do koloru marki)" })).toBeInTheDocument();

    expect(screen.getByRole("combobox", { name: SCENE_LABEL })).toHaveValue(CAMPFIRE.id);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });
    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        default_scene_template_id: CAMPFIRE.id,
        message_archive_days: 90,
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

    const select = await screen.findByRole("combobox", { name: SCENE_LABEL });
    await waitFor(() => expect((select as HTMLSelectElement).options).toHaveLength(3));
    fireEvent.change(select, { target: { value: GYM.id } });

    // Another admin saved meanwhile; the refetch brings their newer token.
    vi.mocked(settingsApi.getAppSettings).mockResolvedValue({
      ...SETTINGS,
      default_scene_template_id: CAMPFIRE.id,
      updated_at: "2026-11-27T14:00:00",
    });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["app-settings"] });
    });
    expect(screen.getByRole("combobox", { name: SCENE_LABEL })).toHaveValue(GYM.id);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        default_scene_template_id: GYM.id,
        message_archive_days: 90,
        updated_at: SETTINGS.updated_at,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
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

  it("shows the archive-days error and disables save for a value below 7", async () => {
    renderPage();

    const field = await screen.findByRole("textbox", { name: ARCHIVE_LABEL });
    expect(field).toHaveValue("90");
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("pattern", "[0-9]*");
    expect(screen.getByRole("group", { name: "Wiadomości" })).toContainElement(field);
    expect(
      screen.getByText("Od 7 do 365. Rozmowa w archiwum jest tylko do odczytu; przycisk „Napisz” ją przywraca."),
    ).toBeInTheDocument();
    expect(field).not.toHaveAttribute("aria-invalid");

    fireEvent.change(field, { target: { value: "6" } });

    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent(ARCHIVE_ERROR);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(error.id);
    expect(screen.getByRole("button", { name: SAVE })).toBeDisabled();
    expect(settingsApi.updateAppSettings).not.toHaveBeenCalled();
  });

  it("saves a typed archive-days value as a number", async () => {
    vi.mocked(settingsApi.updateAppSettings).mockResolvedValue({
      ...SETTINGS,
      message_archive_days: 30,
      updated_at: "2026-11-27T11:00:00",
    });
    renderPage();

    const field = await screen.findByRole("textbox", { name: ARCHIVE_LABEL });
    fireEvent.change(field, { target: { value: "30" } });
    expect(screen.queryByText(ARCHIVE_ERROR)).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(settingsApi.updateAppSettings).toHaveBeenCalledWith({
        default_scene_template_id: null,
        message_archive_days: 30,
        updated_at: SETTINGS.updated_at,
      }),
    );
  });
});
