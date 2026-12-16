import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return { ...actual, useAuth: vi.fn() };
});

vi.mock("../plugins/host/PluginHost", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../plugins/host/PluginHost")>();
  return { ...actual, usePluginContext: vi.fn() };
});

vi.mock("../hooks/useAdminChatReports", () => ({ useAdminChatReportCount: vi.fn() }));

import { useAuth } from "../auth/AuthContext";
import { useAdminChatReportCount } from "../hooks/useAdminChatReports";
import { usePluginContext } from "../plugins/host/PluginHost";
import { MobileDrawer } from "../components/layout/MobileDrawer";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useAdminChatReportCount).mockReturnValue(0);
  vi.mocked(usePluginContext).mockReturnValue({
    plugins: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    getMenuItems: () => [
      {
        pluginId: "scenes",
        pluginName: "Sceny",
        pluginUrl: "http://localhost:3005/plugins/scenes/",
        type: "menu.main",
        path: "/",
        label: "Sceny",
        icon: "drama",
        priority: 10,
      },
    ],
    getProductDetailTabs: () => [],
    getProductListFilters: () => [],
    getProductDetailInfo: () => [],
    saveStateOf: () => "idle",
    routeOf: () => null,
    resetSaveState: vi.fn(),
  });
});

function mockPermissions(permissions: string[]) {
  vi.mocked(useAuth).mockReturnValue({
    token: "test-token",
    username: "admin",
    displayName: "Admin User",
    permissions,
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    expireSession: vi.fn(),
  });
}

function renderDrawer(onClose: () => void) {
  return renderWithRoute(
    <ChakraProvider value={system}>
      <MobileDrawer open onClose={onClose} />
    </ChakraProvider>,
    { url: "/admin/products" },
  );
}

describe("MobileDrawer plugin items", () => {
  it("shows the plugin items in the Konfiguracja section for an admin and closes the drawer on a click", async () => {
    mockPermissions(["ADMIN"]);
    const onClose = vi.fn();
    renderDrawer(onClose);

    const group = await screen.findByRole("group", { name: "Konfiguracja" });
    const link = screen.getByRole("link", { name: "Sceny" });
    expect(group).toContainElement(link);
    expect(link).toHaveAttribute("href", "/admin/plugins/scenes/");

    fireEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it("hides the plugin items without plugin management or admin", async () => {
    mockPermissions([]);
    renderDrawer(vi.fn());

    await screen.findByRole("link", { name: "Rzeczy" });
    expect(screen.queryByRole("group", { name: "Konfiguracja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sceny" })).not.toBeInTheDocument();
  });
});

describe("MobileDrawer admin items", () => {
  it("Plans nav entry between Points and Settings for admins only", async () => {
    mockPermissions(["ADMIN"]);
    const admin = renderDrawer(vi.fn());

    const link = await screen.findByRole("link", { name: "Plany kont" });
    expect(link).toHaveAttribute("href", "/admin/plans");
    const labels = screen.getAllByRole("link").map((item) => item.textContent?.trim());
    const plans = labels.indexOf("Plany kont");
    expect(labels.slice(plans - 1, plans + 2)).toEqual(["Punkty", "Plany kont", "Ustawienia"]);
    admin.unmount();

    mockPermissions(["PLUGIN_MANAGEMENT"]);
    renderDrawer(vi.fn());
    await screen.findByRole("link", { name: "Rzeczy" });
    expect(screen.queryByRole("link", { name: "Plany kont" })).not.toBeInTheDocument();
  });

  it("User scenes nav entry after Settings for admins", async () => {
    mockPermissions(["ADMIN"]);
    renderDrawer(vi.fn());

    const link = await screen.findByRole("link", { name: "Sceny użytkowników" });
    expect(link).toHaveAttribute("href", "/admin/user-scenes");
    const labels = screen.getAllByRole("link").map((item) => item.textContent?.trim());
    expect(labels[labels.indexOf("Terminy") + 1]).toBe("Sceny użytkowników");
  });

  it("Konta nav entry first in Społeczność for admins only", async () => {
    mockPermissions(["ADMIN"]);
    const admin = renderDrawer(vi.fn());

    const link = await screen.findByRole("link", { name: "Konta" });
    expect(link).toHaveAttribute("href", "/admin/users");
    const labels = screen.getAllByRole("link").map((item) => item.textContent?.trim());
    expect(labels[labels.indexOf("Konta") + 1]).toBe("Grupy");
    admin.unmount();

    mockPermissions(["PLUGIN_MANAGEMENT"]);
    renderDrawer(vi.fn());
    await screen.findByRole("link", { name: "Rzeczy" });
    expect(screen.queryByRole("link", { name: "Konta" })).not.toBeInTheDocument();
  });

  it("hides User scenes without admin", async () => {
    mockPermissions(["PLUGIN_MANAGEMENT"]);
    renderDrawer(vi.fn());

    await screen.findByRole("link", { name: "Rzeczy" });
    expect(screen.queryByRole("link", { name: "Sceny użytkowników" })).not.toBeInTheDocument();
  });

  it("Zgłoszenia with the counter and Zablokowane konta for admins, no counter at 0", async () => {
    mockPermissions(["ADMIN"]);
    vi.mocked(useAdminChatReportCount).mockReturnValue(4);
    const admin = renderDrawer(vi.fn());

    const reports = await screen.findByRole("link", { name: /^Zgłoszenia/ });
    expect(reports).toHaveAttribute("href", "/admin/chat-reports");
    expect(reports).toHaveAccessibleName("Zgłoszenia 4 nowe zgłoszenia");
    const bans = screen.getByRole("link", { name: "Zablokowane konta" });
    expect(bans).toHaveAttribute("href", "/admin/chat-bans");
    const links = screen.getAllByRole("link");
    expect(links.indexOf(bans)).toBe(links.indexOf(reports) + 1);
    admin.unmount();

    vi.mocked(useAdminChatReportCount).mockReturnValue(0);
    renderDrawer(vi.fn());
    expect(await screen.findByRole("link", { name: "Zgłoszenia" })).toBeInTheDocument();
  });
});
