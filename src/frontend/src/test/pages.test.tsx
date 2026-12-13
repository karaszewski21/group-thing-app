import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithRoute } from "./renderWithRoute";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import type { ProductResponse } from "../api/products";
import * as productsApi from "../api/products";
import { PluginProvider } from "../plugins/host/PluginHost";
import * as pluginsApi from "../api/plugins";
import * as categoriesApi from "../api/categories";
import { pageOf } from "./page";
import { createQueryWrapper } from "./queryClient";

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

// Mock the API modules
vi.mock("../api/products", () => ({
  getProductsPage: vi.fn(),
  getProduct: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
}));

vi.mock("../api/plugins", () => ({
  getPlugins: vi.fn().mockResolvedValue([]),
  getPlugin: vi.fn(),
  uploadManifest: vi.fn(),
  deletePlugin: vi.fn(),
  setPluginEnabled: vi.fn(),
}));

vi.mock("../api/categories", () => ({
  getCategories: vi.fn(),
}));

const mockCategories: categoriesApi.Category[] = [
  { id: "9", name: "Dzieci", description: null, parent_id: null, sort_order: 0, product_count: 0, size_class: null, created_at: "", updated_at: "" },
  { id: "1", name: "Zabawka", description: null, parent_id: "9", sort_order: 0, product_count: 1, size_class: null, created_at: "", updated_at: "" },
  { id: "4", name: "Ubranie", description: null, parent_id: null, sort_order: 1, product_count: 1, size_class: null, created_at: "", updated_at: "" },
];

const mockProducts: ProductResponse[] = [
  {
    id: "1",
    name: "Wireless Headphones Pro",
    description: "Premium wireless headphones",
    photo_url: "https://example.com/headphones.jpg",
    sku: "WHP-001",
    category_id: "1",
    plugin_data: null,
    created_at: "2026-03-28T10:00:00Z",
    updated_at: "2026-03-28T10:00:00Z",
  },
  {
    id: "2",
    name: "Classic Watch",
    description: "Analog watch",
    photo_url: null,
    sku: "CAW-042",
    category_id: "4",
    plugin_data: null,
    created_at: "2026-03-27T10:00:00Z",
    updated_at: "2026-03-27T10:00:00Z",
  },
];

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  return renderWithRoute(
    <ChakraProvider value={system}>
      <PluginProvider>
        {ui}
      </PluginProvider>
    </ChakraProvider>, { url: initialRoute, wrapper: createQueryWrapper() },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pluginsApi.getPlugins).mockResolvedValue([]);
  vi.mocked(categoriesApi.getCategories).mockResolvedValue(mockCategories);
  vi.mocked(productsApi.getProductsPage).mockResolvedValue(pageOf(mockProducts));
  vi.mocked(productsApi.getProduct).mockResolvedValue(mockProducts[0]!);
});

describe("ProductListPage", () => {
  it("renders name, description, category and created date with filter controls", async () => {
    const { ProductListPage } = await import("../features/admin/ProductListPage");
    renderWithProviders(<ProductListPage />);

    // The phone card list renders too (hidden by CSS), so read the desktop table.
    const table = await screen.findByRole("table");
    expect(await within(table).findByText("Wireless Headphones Pro")).toBeInTheDocument();
    expect(within(table).getByText("Premium wireless headphones")).toBeInTheDocument();
    expect(await within(table).findByText("Dzieci › Zabawka", { selector: "td span" })).toBeInTheDocument();
    expect(within(table).getByText("28 mar 2026")).toBeInTheDocument();
    expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
    expect(screen.queryByText("WHP-001")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(/szukaj/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Filtruj po kategorii" })).toBeInTheDocument();
  });

  it("lists only leaf categories in the filter, labelled and sorted by full path", async () => {
    const { ProductListPage } = await import("../features/admin/ProductListPage");
    renderWithProviders(<ProductListPage />);
    await screen.findByRole("option", { name: "Ubranie" });

    const select = screen.getByRole("combobox", { name: "Filtruj po kategorii" }) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Wszystkie kategorie",
      "Dzieci › Zabawka",
      "Ubranie",
    ]);
  });

  it("filters products by the selected category", async () => {
    const { ProductListPage } = await import("../features/admin/ProductListPage");
    renderWithProviders(<ProductListPage />);
    await screen.findByRole("table");
    await screen.findByRole("option", { name: "Ubranie" });

    fireEvent.change(screen.getByRole("combobox", { name: "Filtruj po kategorii" }), {
      target: { value: "4" },
    });

    await waitFor(() =>
      expect(productsApi.getProductsPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ category_id: "4" }),
        1,
      ),
    );
  });
});

describe("ProductFormPage", () => {
  it("renders form fields for product creation", async () => {
    const { ProductFormPage } = await import("../features/admin/ProductFormPage");
    renderWithProviders(<ProductFormPage />, "/admin/products/new");

    expect(await screen.findByLabelText(/^Nazwa/)).toBeInTheDocument();
    expect(screen.getByLabelText(/sku/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Kategoria/ })).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.getByLabelText(/^Opis/)).toBeInTheDocument();
    expect(screen.getByLabelText(/adres zdjęcia/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /zapisz/i })).toBeInTheDocument();
  });
});
