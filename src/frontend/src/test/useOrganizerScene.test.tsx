import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as scenesApi from "../api/scenes";
import type { OrganizerSceneResponse } from "../api/scenes";
import { ORGANIZER_SCENE_KEY } from "../hooks/organizerSceneKey";
import { useOrganizerScene } from "../hooks/useOrganizerScene";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();

vi.mock("../api/scenes", () => ({ getOrganizerScene: vi.fn(), restoreOrganizerScene: vi.fn() }));
vi.mock("../features/panel/appDataStore", () => ({ useAppData: () => ({ load }) }));

const scene: OrganizerSceneResponse = {
  target: "group",
  inherits: false,
  template: null,
  layout: null,
  layout_customized: false,
  background: null,
  avatar: null,
  background_fit: null,
  background_dim: 0,
  scene_updated_at: null,
  own_template_id: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(scenesApi.getOrganizerScene).mockResolvedValue(scene);
  vi.mocked(scenesApi.restoreOrganizerScene).mockResolvedValue(scene);
  load.mockResolvedValue(undefined);
});

describe("useOrganizerScene", () => {
  it("does not read the scene unless enabled", () => {
    const { result } = renderHook(() => useOrganizerScene("group", "g-1", false), {
      wrapper: createQueryWrapper(),
    });

    expect(scenesApi.getOrganizerScene).not.toHaveBeenCalled();
    expect(result.current.data).toBeNull();
  });

  it("reads the scene under [organizer-scene, target, id]", async () => {
    const client = createTestQueryClient();
    const { result } = renderHook(() => useOrganizerScene("term", "t-1", true), {
      wrapper: createQueryWrapper(client),
    });

    await waitFor(() => expect(result.current.data).toEqual(scene));
    expect(ORGANIZER_SCENE_KEY).toBe("organizer-scene");
    expect(scenesApi.getOrganizerScene).toHaveBeenCalledWith("term", "t-1");
    expect(client.getQueryData([ORGANIZER_SCENE_KEY, "term", "t-1"])).toEqual(scene);
  });

  it("restores the template, then awaits the scene invalidation and a silent panel reload", async () => {
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useOrganizerScene("group", "g-1", true), {
      wrapper: createQueryWrapper(client),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.restore());

    expect(scenesApi.restoreOrganizerScene).toHaveBeenCalledWith("group", "g-1");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ORGANIZER_SCENE_KEY] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["search"] });
    expect(load).toHaveBeenCalledWith({ silent: true });
  });
});
