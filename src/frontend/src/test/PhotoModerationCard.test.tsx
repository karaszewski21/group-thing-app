import { ChakraProvider } from "@chakra-ui/react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModerationQueueEntry } from "../api/moderation";
import { PhotoModerationCard } from "../features/admin/moderation/PhotoModerationCard";
import { system } from "../theme/system";

const SCENE_BACKGROUND: ModerationQueueEntry = {
  subject_type: "MEDIA",
  subject_id: "media-bg",
  product_id: null,
  product_name: "Scene: Piłka w sobotę",
  photo_url: "https://cdn.example/s/bg-w400.webp",
  status: "APPROVED",
  model_id: null,
  scores: null,
  submitted_at: "2026-12-01T08:00:00",
  media_kind: "SCENE_BACKGROUND",
};

const SCENE_AVATAR: ModerationQueueEntry = {
  ...SCENE_BACKGROUND,
  subject_id: "media-avatar",
  product_name: "Scene: Piłka w sobotę · term 2026-12-13",
  media_kind: "SCENE_AVATAR",
};

function renderCard(entry: ModerationQueueEntry) {
  return render(
    <ChakraProvider value={system}>
      <ul>
        <PhotoModerationCard entry={entry} onDecide={vi.fn()} onDelete={vi.fn()} />
      </ul>
    </ChakraProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("PhotoModerationCard", () => {
  it("labels scene images „Scene background” and „Scene avatar” after the target", () => {
    renderCard(SCENE_BACKGROUND);
    expect(screen.getByText("Page · Scene: Piłka w sobotę · Scene background")).toBeInTheDocument();
    cleanup();

    renderCard(SCENE_AVATAR);
    expect(screen.getByText("Page · Scene: Piłka w sobotę · term 2026-12-13 · Scene avatar")).toBeInTheDocument();
  });
});
