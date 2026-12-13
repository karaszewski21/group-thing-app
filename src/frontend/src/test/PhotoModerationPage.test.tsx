import { ChakraProvider } from "@chakra-ui/react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as moderationApi from "../api/moderation";
import type { ModerationQueueEntry } from "../api/moderation";
import { PhotoModerationPage } from "../features/admin/PhotoModerationPage";
import { system } from "../theme/system";
import { pageOf } from "./page";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/moderation", () => ({
  getModerationPhotos: vi.fn(),
  deleteModerationPhoto: vi.fn(),
  decideModeration: vi.fn(),
}));

const APPROVED: ModerationQueueEntry = {
  subject_type: "PHOTO",
  subject_id: "photo-1",
  product_id: "product-1",
  product_name: "Wózek spacerowy",
  photo_url: "https://cdn.example/p/w1600.webp",
  status: "APPROVED",
  model_id: "google/shieldgemma-2-4b-it",
  scores: { sexual: 0.01, violence: 0.02, weapons: 0.0, dangerous: 0.0 },
  submitted_at: "2026-10-06T08:00:00",
  media_kind: null,
};

const AVATAR: ModerationQueueEntry = {
  ...APPROVED,
  subject_type: "MEDIA",
  subject_id: "avatar-1",
  product_id: null,
  product_name: "Anna Nowak",
  photo_url: "https://cdn.example/a/w400.webp",
  media_kind: "AVATAR",
};

const ORG_LOGO: ModerationQueueEntry = {
  ...APPROVED,
  subject_type: "MEDIA",
  subject_id: "media-1",
  product_id: null,
  product_name: "Rodzinny Grajdołek",
  photo_url: "https://cdn.example/o/logo.webp",
  status: "NEEDS_REVIEW",
  media_kind: "LOGO",
};

function renderPage() {
  return render(
    <ChakraProvider value={system}>
      <PhotoModerationPage />
    </ChakraProvider>,
    { wrapper: createQueryWrapper() },
  );
}

describe("PhotoModerationPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("photos_defaultFilter_listsEveryStatusWithStatusLabel", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([APPROVED]));
    renderPage();

    expect(await screen.findByAltText("Zdjęcie: Wózek spacerowy")).toHaveAttribute("src", APPROVED.photo_url);
    expect(moderationApi.getModerationPhotos).toHaveBeenCalledWith(null, 1);
    expect(screen.getByRole("button", { name: "Wszystkie" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Odrzuć" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zatwierdź" })).not.toBeInTheDocument();
  });

  it("photos_statusFilter_requestsThatStatusFromPageOne", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([APPROVED], 30));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Następna" }));
    await waitFor(() => expect(moderationApi.getModerationPhotos).toHaveBeenLastCalledWith(null, 2));
    fireEvent.click(screen.getByRole("button", { name: "Odrzucone" }));

    await waitFor(() => expect(moderationApi.getModerationPhotos).toHaveBeenLastCalledWith("REJECTED", 1));
  });

  it("photos_rejectApproved_sendsDecisionAndReloads", async () => {
    vi.mocked(moderationApi.getModerationPhotos)
      .mockResolvedValueOnce(pageOf([APPROVED]))
      .mockResolvedValue(pageOf([{ ...APPROVED, status: "REJECTED" }]));
    vi.mocked(moderationApi.decideModeration).mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Odrzuć" }));

    await waitFor(() =>
      expect(moderationApi.decideModeration).toHaveBeenCalledWith({
        subject_type: "PHOTO",
        subject_id: "photo-1",
        outcome: "REJECTED",
      }),
    );
    expect(await screen.findByRole("button", { name: "Zatwierdź" })).toBeInTheDocument();
  });

  it("photos_deleteConfirmed_deletesPhotoAndReloads", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValueOnce(pageOf([APPROVED])).mockResolvedValue(pageOf([]));
    vi.mocked(moderationApi.deleteModerationPhoto).mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Usuń zdjęcie:/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Tego nie da się cofnąć/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));

    await waitFor(() => expect(moderationApi.deleteModerationPhoto).toHaveBeenCalledWith("photo-1"));
    expect(await screen.findByText("Brak zdjęć")).toBeInTheDocument();
  });

  it("photos_deleteFails_showsErrorInDialog", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([APPROVED]));
    vi.mocked(moderationApi.deleteModerationPhoto).mockRejectedValue(
      new ApiError(404, "Not Found", { title: "Not Found", status: 404, detail: "Nie znaleziono zdjęcia" }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Usuń zdjęcie:/ }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));

    expect(await within(dialog).findByText("Nie znaleziono zdjęcia")).toBeInTheDocument();
  });

  it("photos_deleteCancelled_doesNotDelete", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([APPROVED]));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Usuń zdjęcie:/ }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(moderationApi.deleteModerationPhoto).not.toHaveBeenCalled();
  });

  it("photos_pageMedia_titlesWithOwnerAndKind", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(
      pageOf([ORG_LOGO, { ...ORG_LOGO, subject_id: "media-2", media_kind: "GALLERY" }]),
    );
    renderPage();

    expect(await screen.findByText("Logo · Rodzinny Grajdołek")).toBeInTheDocument();
    expect(screen.getByText("Galeria · Rodzinny Grajdołek")).toBeInTheDocument();
    expect(screen.getByAltText("Zdjęcie: Logo · Rodzinny Grajdołek")).toHaveAttribute(
      "src",
      ORG_LOGO.photo_url,
    );
  });

  it("photos_decidePageMedia_sendsMediaSubject", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([ORG_LOGO]));
    vi.mocked(moderationApi.decideModeration).mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Zatwierdź" }));

    await waitFor(() =>
      expect(moderationApi.decideModeration).toHaveBeenCalledWith({
        subject_type: "MEDIA",
        subject_id: "media-1",
        outcome: "APPROVED",
      }),
    );
  });

  it("photos_photoAndProfileAvatar_titledByProductAndPageKind", async () => {
    vi.mocked(moderationApi.getModerationPhotos).mockResolvedValue(pageOf([APPROVED, AVATAR]));
    renderPage();

    expect(await screen.findByText("Wózek spacerowy")).toBeInTheDocument();
    expect(screen.getByText("Awatar · Anna Nowak")).toBeInTheDocument();
  });
});
