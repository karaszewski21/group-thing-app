import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as scenesApi from "../api/scenes";
import type { MySceneListResponse, MySceneResponse } from "../api/scenes";
import { MY_SCENES_KEY } from "../hooks/myScenesKey";
import { useMyScene } from "../hooks/useMyScene";
import { useMyScenes } from "../hooks/useMyScenes";
import { makeScene } from "./fixtures/scenes";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";

vi.mock("../api/scenes", () => ({
  getMyScenes: vi.fn(),
  getMyScene: vi.fn(),
  deleteMyScene: vi.fn(),
}));

function scene(overrides: Partial<MySceneResponse> = {}): MySceneResponse {
  return {
    ...makeScene({ id: "s-1", name: "Plac", is_published: false, is_user_scene: true }),
    blocked: false,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
    ...overrides,
  };
}

const LIST: MySceneListResponse = { scenes: [scene()], max_scenes: 20 };

describe("useMyScenes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue(LIST);
  });

  it("reads the list under the my-scenes key", async () => {
    const client = createTestQueryClient();
    const { result } = renderHook(() => useMyScenes(), { wrapper: createQueryWrapper(client) });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(LIST);
    expect(client.getQueryData([MY_SCENES_KEY])).toEqual(LIST);
  });

  it("remove awaits invalidation of the my-scenes prefix", async () => {
    const client = createTestQueryClient();
    client.setQueryData([MY_SCENES_KEY, "s-1"], scene());
    vi.mocked(scenesApi.deleteMyScene).mockResolvedValue(undefined);
    const { result } = renderHook(() => useMyScenes(), { wrapper: createQueryWrapper(client) });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.remove("s-1"));

    expect(scenesApi.deleteMyScene).toHaveBeenCalledWith("s-1");
    expect(client.getQueryState([MY_SCENES_KEY, "s-1"])?.isInvalidated).toBe(true);
    expect(scenesApi.getMyScenes).toHaveBeenCalledTimes(2);
  });

  it("useMyScene reads one scene only once an id is known", async () => {
    vi.mocked(scenesApi.getMyScene).mockResolvedValue(scene());
    const client = createTestQueryClient();
    const { result, rerender } = renderHook(({ id }: { id: string | null }) => useMyScene(id), {
      wrapper: createQueryWrapper(client),
      initialProps: { id: null as string | null },
    });
    expect(scenesApi.getMyScene).not.toHaveBeenCalled();

    rerender({ id: "s-1" });

    await waitFor(() => expect(result.current.data?.id).toBe("s-1"));
    expect(scenesApi.getMyScene).toHaveBeenCalledWith("s-1");
    expect(client.getQueryData([MY_SCENES_KEY, "s-1"])).toEqual(scene());
  });
});
