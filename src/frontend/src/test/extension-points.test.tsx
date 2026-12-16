import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import type { PluginResponse } from "../api/plugins";
import type { ProductResponse } from "../api/products";
import { MENU_MAIN, PRODUCT_DETAIL_TABS, PRODUCT_LIST_FILTERS } from "../plugins/extensionPoints";
import * as pluginsApi from "../api/plugins";
import * as productsApi from "../api/products";
import * as categoriesApi from "../api/categories";
import { useAuth } from "../auth/AuthContext";
import { pageOf } from "./page";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return {
    ...actual,
    useAuth: vi.fn(() => ({
      token: "test-token",
      username: "admin",
      displayName: "Admin User",
      permissions: ["EDIT", "PLUGIN_MANAGEMENT"],
      login: vi.fn(),
      logout: vi.fn(),
    })),
  };
});

vi.mock("../api/plugins", () => ({
  getPlugins: vi.fn(),
  getPlugin: vi.fn(),
  uploadManifest: vi.fn(),
  deletePlugin: vi.fn(),
  setPluginEnabled: vi.fn(),
}));

vi.mock("../api/products", () => ({
  getProductsPage: vi.fn(),
  getProduct: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
}));

vi.mock("../api/categories", () => ({
  getCategories: vi.fn(),
}));

const mockPlugins: PluginResponse[] = [
  {
    id: "warehouse",
    name: "Warehouse Management",
    version: "1.0.0",
    url: "http://localhost:3001",
    description: "Manages warehouse inventory",
    enabled: true,
    extensionPoints: [
      { type: MENU_MAIN, label: "Warehouse", path: "/warehouse", priority: 100 },
      { type: PRODUCT_DETAIL_TABS, label: "Stock", path: "/stock", priority: 50 },
      { type: PRODUCT_LIST_FILTERS, label: "Warehouse Filter", path: "/filters", priority: 10, filterKey: "zone", filterType: "string" },
    ],
  },
  {
    id: "analytics",
    name: "Analytics Dashboard",
    version: "2.0.0",
    url: "http://localhost:3002",
    description: "Product analytics",
    enabled: true,
    extensionPoints: [
      { type: MENU_MAIN, label: "Analytics", path: "/analytics", priority: 200 },
      { type: PRODUCT_DETAIL_TABS, label: "Insights", path: "/insights", priority: 30 },
    ],
  },
  {
    id: "disabled-plugin",
    name: "Disabled Plugin",
    version: "0.1.0",
    url: "http://localhost:3003",
    description: "Should not appear in sidebar",
    enabled: false,
    extensionPoints: [
      { type: MENU_MAIN, label: "Disabled", path: "/disabled", priority: 50 },
    ],
  },
];

const mockProduct: ProductResponse = {
  id: "42",
  name: "Wireless Headphones Pro",
  description: "Premium wireless headphones with noise cancellation",
  photo_url: "https://example.com/headphones.jpg",
  sku: "WHP-001",
  category_id: "1",
  plugin_data: null,
  created_at: "2026-03-28T10:00:00Z",
  updated_at: "2026-03-28T10:00:00Z",
};

const mockProducts: ProductResponse[] = [mockProduct];

const mockCategories: categoriesApi.Category[] = [
  { id: "1", name: "Zabawka", description: null, parent_id: null, sort_order: 1, product_count: 0, size_class: null, created_at: "", updated_at: "" },
];

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  return renderWithRoute(<ChakraProvider value={system}>{ui}</ChakraProvider>, {
    url: initialRoute,
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue(mockPlugins);
  vi.mocked(productsApi.getProductsPage).mockResolvedValue(pageOf(mockProducts));
  vi.mocked(productsApi.getProduct).mockResolvedValue(mockProduct);
  vi.mocked(categoriesApi.getCategories).mockResolvedValue(mockCategories);
});

describe("Sidebar with plugin menu items", () => {
  it("renders hardcoded items then plugin menu items", async () => {
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { Sidebar } = await import("../components/layout/Sidebar");

    renderWithProviders(
      <PluginProvider>
        <Sidebar />
      </PluginProvider>,
    );

    // Hardcoded items should be present immediately
    expect(screen.getByText("Rzeczy")).toBeInTheDocument();
    expect(screen.getByText("Pluginy")).toBeInTheDocument();

    // Plugin-contributed menu items appear after loading
    expect(await screen.findByText("Warehouse")).toBeInTheDocument();
    expect(screen.getByText("Analytics")).toBeInTheDocument();

    // Disabled plugins should NOT appear
    expect(screen.queryByText("Disabled")).not.toBeInTheDocument();
  });
});

describe("ProductDetailPage", () => {
  it("renders product info in Details tab and plugin tabs", async () => {
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { ProductDetailPage } = await import("../features/admin/ProductDetailPage");

    renderWithRoute(
      <ChakraProvider value={system}>
        <PluginProvider>
          <ProductDetailPage />
        </PluginProvider>
      </ChakraProvider>,
      { url: "/admin/products/42", pattern: "/admin/products/:id", wrapper: createQueryWrapper() },
    );

    // Product info should load
    expect(await screen.findByRole("heading", { name: "Wireless Headphones Pro" })).toBeInTheDocument();
    expect(screen.getByText("WHP-001")).toBeInTheDocument();

    // Tab navigation: Details tab plus plugin tabs
    expect(screen.getByRole("tab", { name: /szczegóły/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /insights/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /stock/i })).toBeInTheDocument();

    // Plugin tabs should render iframes (hidden initially since Details tab is active)
    const iframes = document.querySelectorAll("iframe");
    expect(iframes.length).toBe(2); // One per plugin tab
  });
});

describe("ProductListPage with plugin filters", () => {
  it("renders plugin filter controls in the filter bar", async () => {
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { ProductListPage } = await import("../features/admin/ProductListPage");

    renderWithProviders(
      <PluginProvider>
        <ProductListPage />
      </PluginProvider>,
    );

    // Product data loads (in the phone card list and the desktop table)
    expect((await screen.findAllByText("Wireless Headphones Pro")).length).toBeGreaterThan(0);

    // Plugin filters are native controls built from filterKey/filterType
    expect(await screen.findByPlaceholderText("Warehouse Filter")).toBeInTheDocument();

    // Product rows should link to detail page
    const productLinks = screen.getAllByRole("link", { name: /wireless headphones pro/i });
    const detailLink = productLinks.find((link) => link.getAttribute("href") === "/admin/products/42");
    expect(detailLink).toBeTruthy();
  });
});

describe("Plugin page route", () => {
  it("renders full-page PluginFrame for /plugins/:pluginId/*", async () => {
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { PluginPageRoute } = await import("../features/admin/PluginPageRoute");

    renderWithRoute(
      <ChakraProvider value={system}>
        <PluginProvider>
          <PluginPageRoute />
        </PluginProvider>
      </ChakraProvider>,
      { url: "/admin/plugins/warehouse/some/path", pattern: "/admin/plugins/:pluginId/*", wrapper: createQueryWrapper() },
    );

    // Wait for plugins to load and iframe to render
    await waitFor(() => {
      const iframe = document.querySelector("iframe");
      expect(iframe).toBeTruthy();
    });

    const iframe = document.querySelector("iframe");
    expect(iframe?.title).toContain("Warehouse Management");
  });
});

describe("ProductDetailPage with no plugins", () => {
  it("renders only Details tab when no plugins are loaded", async () => {
    vi.mocked(pluginsApi.getPlugins).mockResolvedValue([]);

    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { ProductDetailPage } = await import("../features/admin/ProductDetailPage");

    renderWithRoute(
      <ChakraProvider value={system}>
        <PluginProvider>
          <ProductDetailPage />
        </PluginProvider>
      </ChakraProvider>,
      { url: "/admin/products/42", pattern: "/admin/products/:id", wrapper: createQueryWrapper() },
    );

    // Product info should load
    expect(await screen.findByRole("heading", { name: "Wireless Headphones Pro" })).toBeInTheDocument();

    // Only Details tab should exist, no plugin tabs
    expect(screen.getByRole("tab", { name: /szczegóły/i })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /insights/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /stock/i })).not.toBeInTheDocument();

    // No iframes should be rendered
    const iframes = document.querySelectorAll("iframe");
    expect(iframes.length).toBe(0);
  });
});

describe("PluginListPage", () => {
  it("renders table of plugins with name, version, URL, enabled columns", async () => {
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { PluginListPage } = await import("../features/admin/PluginListPage");

    renderWithProviders(
      <PluginProvider>
        <PluginListPage />
      </PluginProvider>,
    );

    // All plugins should be listed (including disabled)
    expect(await screen.findByText("Warehouse Management")).toBeInTheDocument();
    expect(screen.getByText("Analytics Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Disabled Plugin")).toBeInTheDocument();

    // Version and URL columns
    expect(screen.getByText("1.0.0")).toBeInTheDocument();
    expect(screen.getByText("http://localhost:3001")).toBeInTheDocument();

    // Column headers
    expect(screen.getByText("Nazwa")).toBeInTheDocument();
    expect(screen.getByText("Wersja")).toBeInTheDocument();
    expect(screen.getByText("URL")).toBeInTheDocument();
    expect(screen.getByText("Włączony")).toBeInTheDocument();

    // Add Plugin button
    expect(screen.getByRole("link", { name: /dodaj plugin/i })).toBeInTheDocument();
  });

  it.each([
    [["READ", "EDIT", "ADMIN"], true],
    [["READ", "EDIT"], false],
  ])("with permissions %j shows the add link: %s", async (permissions, shown) => {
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
    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { PluginListPage } = await import("../features/admin/PluginListPage");

    renderWithProviders(
      <PluginProvider>
        <PluginListPage />
      </PluginProvider>,
    );

    expect(await screen.findByText("Warehouse Management")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /dodaj plugin/i }) !== null).toBe(shown);
  });
});
