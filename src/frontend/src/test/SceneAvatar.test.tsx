import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMeetingAvatar } from "../api/scenes";
import { SceneAvatar } from "../features/scenes/SceneAvatar";
import { withQueryClient } from "./queryClient";

vi.mock("../api/scenes", () => ({
  getMeetingAvatar: vi.fn(),
  getSceneTemplates: vi.fn(),
}));

const AVATAR = {
  url: "/media/scenes/1/avatar/w1600.webp",
  thumb_url: "/media/scenes/1/avatar/w400.webp",
  fit: { zoom: 1, x: 0, y: 0 },
};

function renderAvatar(avatar: typeof AVATAR | null) {
  return render(withQueryClient(<SceneAvatar avatar={avatar} fallbackInitial="S" className="aspect-[4/5] w-40" />));
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("SceneAvatar", () => {
  it("shows the template avatar, decorative, without asking for the system avatar", () => {
    const { container } = renderAvatar(AVATAR);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", AVATAR.thumb_url);
    expect(img).toHaveAttribute("alt", "");
    expect(getMeetingAvatar).not.toHaveBeenCalled();
  });

  it("falls back to the system meeting avatar, then to the brand initial", async () => {
    vi.mocked(getMeetingAvatar).mockResolvedValueOnce({ url: "/media/sys/w1600.webp", thumb_url: "/media/sys/w400.webp" });
    const { container } = renderAvatar(null);
    await waitFor(() => expect(container.querySelector("img")).toHaveAttribute("src", "/media/sys/w400.webp"));
    cleanup();

    vi.mocked(getMeetingAvatar).mockResolvedValueOnce(null);
    const brand = renderAvatar(null);
    await waitFor(() => expect(getMeetingAvatar).toHaveBeenCalledTimes(2));
    const initial = await screen.findByText("S");
    expect(initial.parentElement).toHaveClass("bg-primary", "text-on-primary");
    expect(brand.container.querySelector("img")).toBeNull();
  });

  it("covers the frame centred until the image loads, then applies the fit", () => {
    const { container } = renderAvatar({ ...AVATAR, fit: { zoom: 1, x: 1, y: 0 } });
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toHaveClass("object-cover", "object-center", "h-full", "w-full");
    expect(img.style.left).toBe("");

    Object.defineProperty(img, "naturalWidth", { value: 1000 });
    Object.defineProperty(img, "naturalHeight", { value: 1000 });
    fireEvent.load(img);

    const fitted = container.querySelector("img") as HTMLImageElement;
    expect(fitted).not.toHaveClass("object-cover");
    expect(fitted).toHaveStyle({ left: "0%", top: "0%", width: "125%", height: "100%" });
  });
});
