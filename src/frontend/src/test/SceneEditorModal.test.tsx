import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as pluginsApi from "../api/plugins";
import type { PluginResponse } from "../api/plugins";
import type { PluginSaveState } from "../plugin-sdk/types";
import { UnsavedChangesDialog } from "../features/editor/UnsavedChangesDialog";
import { SceneEditorModal } from "../features/scenes/SceneEditorModal";
import { createTestQueryClient, withQueryClient } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

const load = vi.fn<(options?: { silent?: boolean }) => Promise<void>>();

vi.mock("../api/plugins", () => ({ getPlugins: vi.fn() }));
vi.mock("../features/panel/appDataStore", () => ({ useAppData: () => ({ load }) }));

const PLUGIN_URL = "http://plugins.test/plugins/scenes/";
const PLUGIN_ORIGIN = "http://plugins.test";

const scenesPlugin: PluginResponse = {
  id: "scenes",
  name: "Sceny",
  version: "1.0.0",
  url: PLUGIN_URL,
  description: null,
  enabled: true,
  extensionPoints: [{ type: "scene.editor", label: "Scena", path: "/customize", priority: 50 }],
};

const SCENE_PREFIXES = [
  "organizer-scene",
  "term",
  "groupAccess",
  "groupTerms",
  "organizationGroupTerms",
  "group",
  "search",
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue([scenesPlugin]);
  load.mockResolvedValue(undefined);
});

function renderModal(onClose = vi.fn(), client: QueryClient = createTestQueryClient()) {
  renderWithRoute(
    withQueryClient(
      <SceneEditorModal target="group" id="g-1" title="Piłka w sobotę" templateName="Boisko" onClose={onClose} />,
      client,
    ),
    { url: "/groups/g-1/edit" },
  );
  return { onClose, client };
}

async function frame(): Promise<HTMLIFrameElement> {
  return (await screen.findByTitle("Kreator sceny")) as HTMLIFrameElement;
}

async function post(type: string, payload: unknown) {
  const iframe = await frame();
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { requestId: "aj.plugin.1", type, payload },
        origin: PLUGIN_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
  });
}

async function setSaveState(state: PluginSaveState) {
  await post("saveState", { state });
}

function headerDone(): HTMLElement {
  return screen.getAllByRole("button", { name: "Gotowe" })[0];
}

describe("SceneEditorModal", () => {
  it("mounts the scene editor plugin at /customize with the target and id", async () => {
    renderModal();

    const iframe = await frame();
    expect(iframe.src).toBe(`${PLUGIN_URL}customize#${encodeURIComponent(iframe.name)}`);
    expect(iframe.name.startsWith("RENDER{")).toBe(true);
    const context = JSON.parse(iframe.name.slice("RENDER".length)) as Record<string, unknown>;
    expect(context).toMatchObject({ pluginId: "scenes", target: "group", id: "g-1" });
    expect(screen.getByRole("dialog", { name: "Scena grupy „Piłka w sobotę”" })).toBeInTheDocument();
    expect(screen.getByText("Szablon: Boisko · zmiany zapisują się same")).toBeInTheDocument();
  });

  it.each<PluginSaveState>(["saving", "error"])(
    "guards Gotowe, ✕ and the overlay while the save state is %s",
    async (state) => {
      const { onClose } = renderModal();
      await setSaveState(state);

      fireEvent.click(headerDone());
      expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
        "Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Zamknięcie może je utracić.",
      );
      fireEvent.click(screen.getByRole("button", { name: "Wróć do edycji" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Wróć do edycji" }));

      fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Zamknij mimo to" }));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    },
  );

  it("closes at once with Gotowe while the save state is idle", async () => {
    const { onClose } = renderModal();
    await setSaveState("saving");
    await setSaveState("idle");
    expect(screen.getByText("Zapisano")).toBeInTheDocument();

    fireEvent.click(headerDone());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("invalidates exactly the scene query prefixes, then reloads the panel silently, before closing", async () => {
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const order: string[] = [];
    invalidate.mockImplementation(async () => {
      order.push("invalidate");
    });
    load.mockImplementation(async () => {
      order.push("load");
    });
    const onClose = vi.fn(() => order.push("close"));
    renderModal(onClose, client);
    await frame();

    fireEvent.click(headerDone());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      SCENE_PREFIXES.map((prefix) => [prefix]),
    );
    expect(load).toHaveBeenCalledWith({ silent: true });
    expect(order).toEqual([...SCENE_PREFIXES.map(() => "invalidate"), "load", "close"]);
  });

  it("ignores the plugin's routeChange messages", async () => {
    renderModal();
    const before = getTestLocation();

    await post("routeChange", { path: "/somewhere/else" });

    expect(getTestLocation()).toEqual(before);
    expect(getTestRouter().calls).toEqual([]);
  });

  it("keeps Tab inside the sheet with sentinels around the iframe", async () => {
    renderModal();
    const iframe = await frame();
    const leading = iframe.parentElement?.previousElementSibling as HTMLElement;
    const trailing = iframe.parentElement?.nextElementSibling as HTMLElement;
    expect(leading).toHaveAttribute("tabindex", "0");
    expect(trailing).toHaveAttribute("tabindex", "0");

    act(() => trailing.focus());
    fireEvent.keyDown(trailing, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Zamknij" })).toHaveFocus();

    act(() => leading.focus());
    fireEvent.keyDown(leading, { key: "Tab", shiftKey: true });
    expect(headerDone()).toHaveFocus();
  });

  it("sends Shift+Tab from the iframe to the bottom „Gotowe” when only that one is shown", async () => {
    renderModal();
    const iframe = await frame();
    const leading = iframe.parentElement?.previousElementSibling as HTMLElement;
    const [header, bottom] = screen.getAllByRole("button", { name: "Gotowe" });
    expect(header).toHaveClass("hidden", "min-[520px]:inline-flex");
    vi.spyOn(bottom, "getClientRects").mockReturnValue([new DOMRect(0, 0, 100, 40)] as unknown as DOMRectList);

    act(() => leading.focus());
    fireEvent.keyDown(leading, { key: "Tab", shiftKey: true });
    expect(bottom).toHaveFocus();
  });

  it("cycles repeated Shift+Tab ✕ → Gotowe → iframe → Gotowe on desktop, skipping the hidden bottom Gotowe", async () => {
    renderModal();
    const iframe = await frame();
    const leading = iframe.parentElement?.previousElementSibling as HTMLElement;
    const [header, bottom] = screen.getAllByRole("button", { name: "Gotowe" });
    const shown = [new DOMRect(0, 0, 100, 40)] as unknown as DOMRectList;
    const none = [] as unknown as DOMRectList;
    const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
      return this === bottom ? none : shown;
    });
    try {
      const close = screen.getByRole("button", { name: "Zamknij" });
      act(() => close.focus());
      // The browser moves ✕ → Gotowe natively; the trap must not step in there.
      const shiftTab = fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
      expect(shiftTab).toBe(true);
      act(() => header.focus());

      for (let round = 0; round < 2; round++) {
        fireEvent.keyDown(header, { key: "Tab", shiftKey: true });
        expect(iframe).toHaveFocus();

        // Leaving the plugin backwards lands on the leading sentinel with no host source.
        act(() => leading.focus());
        expect(header).toHaveFocus();
      }
    } finally {
      rects.mockRestore();
    }
  });

  it("wraps Shift+Tab from ✕ to the bottom Gotowe on a phone, then on into the iframe", async () => {
    renderModal();
    const iframe = await frame();
    const trailing = iframe.parentElement?.nextElementSibling as HTMLElement;
    const [header, bottom] = screen.getAllByRole("button", { name: "Gotowe" });
    const shown = [new DOMRect(0, 0, 100, 40)] as unknown as DOMRectList;
    const none = [] as unknown as DOMRectList;
    const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
      return this === header ? none : shown;
    });
    try {
      const close = screen.getByRole("button", { name: "Zamknij" });
      act(() => close.focus());
      fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
      expect(bottom).toHaveFocus();

      // The browser moves bottom Gotowe → trailing sentinel natively; host chrome as the source goes into the iframe.
      act(() => trailing.focus());
      expect(iframe).toHaveFocus();
    } finally {
      rects.mockRestore();
    }
  });

  it("switches the group title between the phone and desktop wording with CSS, keeping the full name", async () => {
    renderModal();
    await frame();

    expect(screen.getByRole("dialog", { name: "Scena grupy „Piłka w sobotę”" })).toBeInTheDocument();
    expect(screen.getByText("Scena grupy")).toHaveClass("min-[520px]:hidden");
    expect(screen.getByText("Scena grupy „Piłka w sobotę”")).toHaveClass("hidden", "min-[520px]:inline");
  });
});

describe("UnsavedChangesDialog discardLabel", () => {
  it("defaults to „Odrzuć” and shows the label it is given", () => {
    const { unmount } = render(<UnsavedChangesDialog onDiscard={() => {}} onKeepEditing={() => {}} />);
    expect(screen.getByRole("button", { name: "Odrzuć" })).toBeInTheDocument();
    unmount();

    render(<UnsavedChangesDialog discardLabel="Zamknij mimo to" onDiscard={() => {}} onKeepEditing={() => {}} />);
    expect(screen.getByRole("button", { name: "Zamknij mimo to" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Odrzuć" })).not.toBeInTheDocument();
  });
});
