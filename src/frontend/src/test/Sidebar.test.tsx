import { screen } from "@testing-library/react";
import { renderWithRoute } from "./renderWithRoute";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return {
    ...actual,
    useAuth: vi.fn(),
  };
});

vi.mock("../plugins/host/PluginHost", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../plugins/host/PluginHost")>();
  return {
    ...actual,
    usePluginContext: vi.fn(),
  };
});

vi.mock("../hooks/useAdminChatReports", () => ({ useAdminChatReportCount: vi.fn() }));

import { useAuth } from "../auth/AuthContext";
import { useAdminChatReportCount } from "../hooks/useAdminChatReports";
import { usePluginContext } from "../plugins/host/PluginHost";
import { Sidebar } from "../components/layout/Sidebar";

function mockAuth(permissions: string[]) {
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

function mockPlugins(menuItems: Array<{ pluginId: string; pluginName: string; path: string; label?: string; icon?: string }>) {
  vi.mocked(usePluginContext).mockReturnValue({
    plugins: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    getMenuItems: () =>
      menuItems.map((item) => ({
        ...item,
        pluginUrl: "http://localhost:3001",
        type: "menu.main",
        priority: 0,
      })),
    getProductDetailTabs: () => [],
    getProductListFilters: () => [],
    getProductDetailInfo: () => [],
    saveStateOf: () => "idle",
    routeOf: () => null,
    resetSaveState: vi.fn(),
  });
}

function renderSidebar() {
  return renderWithRoute(
    <ChakraProvider value={system}>
      <Sidebar />
    </ChakraProvider>,
    { url: "/" },
  );
}

const PLUGIN_MENU_ITEMS = [{ pluginId: "warehouse", pluginName: "Warehouse Management", path: "/", label: "Warehouse" }];

beforeEach(() => {
  vi.resetAllMocks();
  mockPlugins([]);
  vi.mocked(useAdminChatReportCount).mockReturnValue(0);
});

describe("Sidebar ADMIN gating", () => {
  it("shows Categories nav item only for ADMIN principals", () => {
    mockAuth(["ADMIN"]);
    const admin = renderSidebar();
    expect(screen.getByText("Categories")).toBeInTheDocument();
    admin.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    const pluginOnly = renderSidebar();
    expect(screen.queryByText("Categories")).not.toBeInTheDocument();
    pluginOnly.unmount();

    mockAuth([]);
    const neither = renderSidebar();
    expect(screen.queryByText("Categories")).not.toBeInTheDocument();
    neither.unmount();
  });

  it("shows the Points nav item linking to /admin/points only for ADMIN principals", () => {
    mockAuth(["ADMIN"]);
    const admin = renderSidebar();
    expect(screen.getByText("Points").closest("a")).toHaveAttribute("href", "/admin/points");
    admin.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    const pluginOnly = renderSidebar();
    expect(screen.queryByText("Points")).not.toBeInTheDocument();
    pluginOnly.unmount();

    mockAuth([]);
    renderSidebar();
    expect(screen.queryByText("Points")).not.toBeInTheDocument();
  });

  it("shows the Plans nav item between Points and Settings, linking to /admin/plans, only for ADMIN principals", () => {
    mockAuth(["ADMIN"]);
    const admin = renderSidebar();
    const labels = Array.from(admin.container.querySelectorAll("a"), (link) => link.textContent?.trim());
    const plans = labels.indexOf("Plans");
    expect(labels.slice(plans - 1, plans + 2)).toEqual(["Points", "Plans", "Settings"]);
    expect(screen.getByText("Plans").closest("a")).toHaveAttribute("href", "/admin/plans");
    admin.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    const pluginOnly = renderSidebar();
    expect(screen.queryByText("Plans")).not.toBeInTheDocument();
    pluginOnly.unmount();

    mockAuth([]);
    renderSidebar();
    expect(screen.queryByText("Plans")).not.toBeInTheDocument();
  });

  it("shows the Settings nav item right after Plans, linking to /admin/settings, only for ADMIN principals", () => {
    mockAuth(["ADMIN"]);
    const admin = renderSidebar();
    // The sidebar is hidden below `md`, so its links are not in the accessibility tree.
    const labels = Array.from(admin.container.querySelectorAll("a"), (link) => link.textContent?.trim());
    expect(labels[labels.indexOf("Plans") + 1]).toBe("Settings");
    expect(screen.getByText("Settings").closest("a")).toHaveAttribute("href", "/admin/settings");
    admin.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    renderSidebar();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
  });

  it("User scenes nav entry after Settings for admins", () => {
    mockAuth(["ADMIN"]);
    const admin = renderSidebar();
    const labels = Array.from(admin.container.querySelectorAll("a"), (link) => link.textContent?.trim());
    expect(labels[labels.indexOf("Settings") + 1]).toBe("User scenes");
    expect(screen.getByText("User scenes").closest("a")).toHaveAttribute("href", "/admin/user-scenes");
    admin.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    renderSidebar();
    expect(screen.queryByText("User scenes")).not.toBeInTheDocument();
  });

  it("shows Plugins NavItem and PluginMenuItems sub-items for PLUGIN_MANAGEMENT-only principal", () => {
    mockAuth(["PLUGIN_MANAGEMENT"]);
    mockPlugins(PLUGIN_MENU_ITEMS);
    renderSidebar();

    expect(screen.getByText("Plugins")).toBeInTheDocument();
    expect(screen.getByText("Warehouse")).toBeInTheDocument();
  });

  it("shows Plugins NavItem and PluginMenuItems sub-items for ADMIN-only principal (known-gap fix)", () => {
    mockAuth(["ADMIN"]);
    mockPlugins(PLUGIN_MENU_ITEMS);
    renderSidebar();

    expect(screen.getByText("Plugins")).toBeInTheDocument();
    expect(screen.getByText("Warehouse")).toBeInTheDocument();
  });

  it("hides Categories, Plugins, and PluginMenuItems sub-items for a principal with neither permission", () => {
    mockAuth([]);
    mockPlugins(PLUGIN_MENU_ITEMS);
    renderSidebar();

    expect(screen.queryByText("Categories")).not.toBeInTheDocument();
    expect(screen.queryByText("Plugins")).not.toBeInTheDocument();
    expect(screen.queryByText("Warehouse")).not.toBeInTheDocument();
  });

  it("shows Zgłoszenia with the NEW-report counter, then Zablokowane konta, before Points for admins", () => {
    mockAuth(["ADMIN"]);
    vi.mocked(useAdminChatReportCount).mockReturnValue(3);
    const admin = renderSidebar();
    const links = Array.from(admin.container.querySelectorAll("a"));
    const reports = links.find((link) => link.getAttribute("href") === "/admin/chat-reports");
    expect(reports).toHaveTextContent("Zgłoszenia");
    expect(reports?.querySelector("[data-counter]")).toHaveTextContent("3");
    const hrefs = links.map((link) => link.getAttribute("href"));
    const at = hrefs.indexOf("/admin/chat-reports");
    expect(hrefs.slice(at, at + 3)).toEqual(["/admin/chat-reports", "/admin/chat-bans", "/admin/points"]);
    expect(links[at + 1]).toHaveTextContent("Zablokowane konta");
    admin.unmount();

    vi.mocked(useAdminChatReportCount).mockReturnValue(0);
    const none = renderSidebar();
    const quiet = none.container.querySelector('a[href="/admin/chat-reports"]');
    expect(quiet).toHaveTextContent("Zgłoszenia");
    expect(quiet?.querySelector("[data-counter]")).toBeNull();
    none.unmount();

    mockAuth(["PLUGIN_MANAGEMENT"]);
    renderSidebar();
    expect(screen.queryByText("Zgłoszenia")).not.toBeInTheDocument();
    expect(screen.queryByText("Zablokowane konta")).not.toBeInTheDocument();
  });
});
