import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import type { SceneTemplate } from "../domain";
import { useSceneAutosave } from "../hooks/useSceneAutosave";

type HostResponse = { status: number; headers: Record<string, string>; body: string };

function template(overrides: Partial<SceneTemplate> = {}): SceneTemplate {
  return {
    id: "t1",
    name: "Ognisko",
    category: "BASIC",
    organizer_role: null,
    layout: defaultLayout(),
    background: null,
    background_fit: null,
    avatar: null,
    dark: false,
    is_published: false,
    sort_order: 0,
    avatar_uploaded: false,
    is_default: false,
    created_at: "2026-11-30T10:00:00",
    updated_at: "2026-11-30T10:00:00",
    ...overrides,
  };
}

function reply(status: number, body: unknown): HostResponse {
  return { status, headers: {}, body: JSON.stringify(body) };
}

/** A host call that resolves when the test says so. */
function deferred() {
  let resolve!: (res: HostResponse) => void;
  const promise = new Promise<HostResponse>((r) => (resolve = r));
  return { promise, resolve };
}

const fetchMock = () => vi.mocked(window.PluginSDK.hostApp.fetch);
const sentBodies = () => fetchMock().mock.calls.map(([, init]) => JSON.parse(init?.body ?? "null"));

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setup() {
  const onMedia = vi.fn();
  const view = renderHook(() => useSceneAutosave({ template: template(), onMedia }));
  return { ...view, onMedia };
}

describe("useSceneAutosave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves at once on a drag end, after 600 ms of quiet for fields, and sends only the latest pending PUT", async () => {
    const first = deferred();
    fetchMock()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(reply(200, template({ updated_at: "2026-11-30T10:00:02" })));
    const { result } = setup();

    act(() => result.current.save(template({ name: "A" }), "debounced"));
    act(() => vi.advanceTimersByTime(300));
    act(() => result.current.save(template({ name: "AB" }), "debounced"));
    act(() => vi.advanceTimersByTime(599));
    expect(fetchMock()).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    expect(sentBodies()[0]).toMatchObject({ name: "AB", updated_at: "2026-11-30T10:00:00" });

    // While the first PUT is in flight, two drag ends queue a single PUT with the latest draft.
    act(() => result.current.save(template({ name: "ABC" }), "now"));
    act(() => result.current.save(template({ name: "ABCD" }), "now"));
    expect(fetchMock()).toHaveBeenCalledTimes(1);

    first.resolve(reply(200, template({ updated_at: "2026-11-30T10:00:01" })));
    await flush();
    expect(fetchMock()).toHaveBeenCalledTimes(2);
    expect(sentBodies()[1]).toMatchObject({ name: "ABCD", updated_at: "2026-11-30T10:00:01" });
    await flush();
    expect(result.current.status).toBe("saved");
    expect(result.current.message).toBe("Zapisano");
  });

  it("keeps the change after an error and sends it again on „Ponów”", async () => {
    fetchMock()
      .mockResolvedValueOnce(reply(500, {}))
      .mockResolvedValue(reply(200, template({ updated_at: "2026-11-30T10:00:05" })));
    const { result } = setup();

    act(() => result.current.save(template({ name: "Boisko" }), "now"));
    await flush();
    expect(result.current.status).toBe("error");
    expect(result.current.message).toBe("Nie udało się zapisać");

    act(() => result.current.retry());
    await flush();
    expect(fetchMock()).toHaveBeenCalledTimes(2);
    expect(sentBodies()[1]).toMatchObject({ name: "Boisko" });
    expect(result.current.status).toBe("saved");
  });

  it("shows the server's message on a 409 and stops saving until a refresh", async () => {
    fetchMock().mockResolvedValue(reply(409, { message: "Ktoś inny zmienił tę scenę. Odśwież stronę." }));
    const { result } = setup();

    act(() => result.current.save(template({ name: "X" }), "now"));
    await flush();
    expect(result.current.status).toBe("conflict");
    expect(result.current.message).toBe("Ktoś inny zmienił tę scenę. Odśwież stronę.");

    act(() => result.current.save(template({ name: "Y" }), "now"));
    await flush();
    expect(fetchMock()).toHaveBeenCalledTimes(1);
  });

  it("reports saveState on every status change", async () => {
    fetchMock()
      .mockResolvedValueOnce(reply(200, template({ updated_at: "2026-11-30T10:00:01" })))
      .mockResolvedValueOnce(reply(500, {}));
    const { result } = setup();
    const saveState = vi.mocked(window.PluginSDK.thisPlugin.saveState);

    act(() => result.current.save(template(), "debounced"));
    expect(saveState).toHaveBeenLastCalledWith("saving");
    act(() => vi.advanceTimersByTime(600));
    await flush();
    expect(saveState).toHaveBeenLastCalledWith("idle");

    act(() => result.current.save(template(), "now"));
    await flush();
    expect(saveState.mock.calls.map(([state]) => state)).toEqual(["idle", "saving", "idle", "saving", "error"]);
  });

  it("reports idle again when a new editor mounts after a conflict", async () => {
    fetchMock().mockResolvedValue(reply(409, { message: "Ktoś inny zmienił tę scenę. Odśwież stronę." }));
    const saveState = vi.mocked(window.PluginSDK.thisPlugin.saveState);
    const first = setup();

    act(() => first.result.current.save(template({ name: "X" }), "now"));
    await flush();
    expect(saveState).toHaveBeenLastCalledWith("error");

    first.unmount();
    setup();
    expect(saveState).toHaveBeenLastCalledWith("idle");
  });

  it("runs uploads and the avatar DELETE through the same queue and hands their result over", async () => {
    const saved = template({ avatar_uploaded: false, updated_at: "2026-11-30T10:00:09" });
    fetchMock().mockResolvedValue(reply(200, saved));
    vi.mocked(window.PluginSDK.hostApp.uploadImage).mockResolvedValue(
      reply(200, template({ avatar_uploaded: true, updated_at: "2026-11-30T10:00:08" })),
    );
    const { result, onMedia } = setup();
    const file = new File(["x"], "a.png", { type: "image/png" });

    act(() => result.current.upload("avatar", file));
    act(() => result.current.clearAvatar());
    await flush();
    await flush();

    expect(window.PluginSDK.hostApp.uploadImage).toHaveBeenCalledWith("/api/admin/scene-templates/t1/avatar", file);
    expect(fetchMock()).toHaveBeenCalledWith("/api/admin/scene-templates/t1/avatar", { method: "DELETE" });
    expect(onMedia).toHaveBeenCalledTimes(2);
    expect(onMedia).toHaveBeenLastCalledWith(saved);
  });
});
