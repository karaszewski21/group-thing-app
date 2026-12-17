import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "../api/client";
import { getQueryClient } from "../api/queryClient";
import { sessionFromToken } from "../auth/session";
import { CATEGORIES_KEY } from "../hooks/useCategories";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import { createQueryWrapper } from "./queryClient";
import { authPath } from "../auth/authPaths";
import { replaceDocument } from "../routing/documentNavigation";
import { clearRecentlyViewed, recordView } from "../features/home/recentlyViewedStore";
import { CONSENT_COOKIE } from "../features/consent/consentCookie";
import { saveConsent } from "../features/consent/consentStore";
import { getTestRouter, renderWithRoute } from "./renderWithRoute";

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Mock window.location
const mockLocation = { href: "http://localhost/", pathname: "/" };
Object.defineProperty(window, "location", {
  value: mockLocation,
  writable: true,
});

// Keep a reference to the real implementations before mocking
let RealAuthProvider: typeof import("../auth/AuthContext").AuthProvider;
let realUseAuth: typeof import("../auth/AuthContext").useAuth;

// Mock the auth module for pages that use useAuth
const mockUseAuth = vi.fn((): {
  token: string | null;
  username: string | null;
  displayName: string | null;
  permissions: string[];
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
  }) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<{ created: boolean }>;
  logout: () => void;
} => ({
  token: "test-token",
  username: "admin",
  displayName: "Admin User",
  permissions: ["EDIT", "PLUGIN_MANAGEMENT"],
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  RealAuthProvider = actual.AuthProvider;
  realUseAuth = actual.useAuth;
  return {
    ...actual,
    useAuth: (...args: Parameters<typeof actual.useAuth>) => mockUseAuth(...args),
  };
});

vi.mock("../routing/documentNavigation", () => ({ replaceDocument: vi.fn() }));

vi.mock("../api/plugins", () => ({
  getPlugins: vi.fn().mockResolvedValue([]),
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

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  return renderWithRoute(<ChakraProvider value={system}>{ui}</ChakraProvider>, {
    url: initialRoute,
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  mockLocation.href = "http://localhost/";
  mockLocation.pathname = "/";
  // Restore default useAuth mock
  mockUseAuth.mockReturnValue({
    token: "test-token",
    username: "admin",
    displayName: "Admin User",
    permissions: ["EDIT", "PLUGIN_MANAGEMENT"],
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
  });
});

describe("API Client Auth", () => {
  it("includes Authorization header from localStorage token", async () => {
    localStorage.setItem("auth_token", "my-jwt-token");
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: "1" }), { status: 200 }));

    const { api } = await import("../api/client");
    await api.get("/products");

    expect(mockFetch).toHaveBeenCalledWith("/api/products", expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: "Bearer my-jwt-token",
      }),
    }));
  });

  it("redirects to /login on 401 response", async () => {
    localStorage.setItem("auth_token", "rejected-jwt-token");
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: () => Promise.resolve({ error: "Unauthorized" }),
    });

    const { api } = await import("../api/client");
    try {
      await api.get("/products");
    } catch {
      // expected
    }

    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(mockLocation.href).toContain("/login");
  });
});

describe("LoginPage", () => {
  it("renders email/password form and submits to /api/auth/login", async () => {
    // Configure mock login to actually call fetch (simulating real behavior)
    const mockLogin = vi.fn(async () => {
      // Simulate what real login does
      mockFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com", password: "pass123" }),
      });
    });
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: mockLogin,
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const { LoginPage } = await import("../features/auth/LoginPage");
    renderWithProviders(<LoginPage />);

    expect(screen.getByLabelText(/^email$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^hasło$/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "admin@example.com" } });
    fireEvent.change(screen.getByLabelText(/^hasło$/i), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: /zaloguj się/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("admin@example.com", "pass123");
    });
  });
  it("is one page with 'Zaloguj się' / 'Załóż konto' tabs kept in ?mode=", async () => {
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const { LoginPage } = await import("../features/auth/LoginPage");
    renderWithProviders(<LoginPage />, "/login?mode=register&returnTo=%2Faccount");

    const registerTab = screen.getByRole("tab", { name: "Załóż konto" });
    expect(registerTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Załóż konto" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Zaloguj się" }));

    expect(screen.getByRole("tab", { name: "Zaloguj się" })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tabpanel")).queryByRole("button", { name: "Załóż konto" })).not.toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toContainElement(screen.getByLabelText(/^hasło$/i));

    fireEvent.click(screen.getByRole("button", { name: "Załóż konto" }));
    expect(registerTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Masz już konto?")).toBeInTheDocument();
    expect(screen.getByText("Ta strona wymaga konta.")).toBeInTheDocument();
  });

  it("shows no account-needed note without a returnTo", async () => {
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });
    const { LoginPage } = await import("../features/auth/LoginPage");
    renderWithProviders(<LoginPage />, "/login");

    expect(screen.getByRole("heading", { level: 1, name: "Oddawaj, zamieniaj, spotykaj się" })).toBeInTheDocument();
    expect(screen.getByText("Pierwszy raz tutaj?")).toBeInTheDocument();
    expect(screen.queryByText("Ta strona wymaga konta.")).not.toBeInTheDocument();
  });
});

describe("Password field", () => {
  it("shows and hides the password with the eye button", async () => {
    const { LoginForm } = await import("../features/auth/LoginForm");
    renderWithProviders(<LoginForm />, "/login");

    const password = screen.getByLabelText(/^hasło$/i);
    const toggle = screen.getByRole("button", { name: "Pokaż hasło" });
    expect(password).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);
    expect(password).toHaveAttribute("type", "text");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Forgot password link", () => {
  it("sits by the password label, before the field, and points to /reset-password", async () => {
    const { LoginForm } = await import("../features/auth/LoginForm");
    renderWithProviders(<LoginForm />, "/login");

    const link = screen.getByRole("link", { name: "Nie pamiętasz hasła?" });
    expect(link).toHaveAttribute("href", "/reset-password");
    const password = screen.getByLabelText(/^hasło$/i);
    const submit = screen.getByRole("button", { name: /zaloguj się/i });
    expect(link.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closes the AuthSheet when followed", async () => {
    const onClose = vi.fn();
    const { AuthSheet } = await import("../features/auth/AuthSheet");
    renderWithProviders(<AuthSheet message="Zaloguj się, żeby wziąć rzecz." onClose={onClose} />, "/ania/product/1");

    fireEvent.click(screen.getByRole("link", { name: "Nie pamiętasz hasła?" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("RegisterForm", () => {
  it("asks only for email and password and registers with exactly {email, password}", async () => {
    const mockRegister = vi.fn(async () => {});
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: vi.fn(),
      register: mockRegister,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const onSwitchToLogin = vi.fn();
    const { RegisterForm } = await import("../features/auth/RegisterForm");
    renderWithProviders(<RegisterForm onSwitchToLogin={onSwitchToLogin} />);

    expect(screen.queryByRole("button", { name: "Gość" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Organizator" })).not.toBeInTheDocument();
    expect(screen.queryByText("Kim jesteś?")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText(/^hasło$/i), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: /załóż konto/i }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({ email: "new@example.com", password: "pass123" });
    });
  });

  it("renders the duplicate-email error message with a /login link", async () => {
    const mockRegister = vi.fn(async () => {
      throw new Error("Ten email jest już zarejestrowany, zaloguj się");
    });
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: vi.fn(),
      register: mockRegister,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const onSwitchToLogin = vi.fn();
    const { RegisterForm } = await import("../features/auth/RegisterForm");
    renderWithProviders(<RegisterForm onSwitchToLogin={onSwitchToLogin} />);

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "dup@example.com" } });
    fireEvent.change(screen.getByLabelText(/^hasło$/i), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: /załóż konto/i }));

    await waitFor(() => {
      expect(screen.getByText(/Ten email jest już zarejestrowany, zaloguj się/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /^zaloguj się$/i }));
    expect(onSwitchToLogin).toHaveBeenCalledTimes(1);
  });

  it("leaves the redirect after registering to the page's AuthGuard", async () => {
    const mockRegister = vi.fn(async () => {});
    mockUseAuth.mockReturnValue({
      token: null as string | null,
      username: null as string | null,
      displayName: null as string | null,
      permissions: [],
      login: vi.fn(),
      register: mockRegister,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const onSwitchToLogin = vi.fn();
    const { RegisterForm } = await import("../features/auth/RegisterForm");
    renderWithProviders(<RegisterForm onSwitchToLogin={onSwitchToLogin} />);

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText(/^hasło$/i), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: /załóż konto/i }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({ email: "new@example.com", password: "pass123" });
    });
    expect(getTestRouter().calls).toEqual([]);
  });

  it("after registering, the login page loads a returnTo that carries a multi-parameter query in full", async () => {
    const target = "/add/wanted?name=rowerek+biegowy&category=toys&offer_type=GIFT&locality=0950463&radius=10";
    const payload = btoa(JSON.stringify({ sub: "new", permissions: [], exp: Math.floor(Date.now() / 1000) + 3600 }));
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ token: `eyJhbGciOiJIUzI1NiJ9.${payload}.signature` }), { status: 200 }),
    );
    mockUseAuth.mockImplementation(realUseAuth);

    const { LoginPage } = await import("../features/auth/LoginPage");
    renderWithRoute(
      <ChakraProvider value={system}>
        <RealAuthProvider initialSession={null}>
          <LoginPage />
        </RealAuthProvider>
      </ChakraProvider>,
      { url: authPath("register", target), routes: { "/add/wanted": <p>Formularz</p> }, wrapper: createQueryWrapper() },
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText(/^hasło$/i), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: /załóż konto/i }));

    // A full page load, not a client navigation: the router may hold the
    // guest's proxy redirect to /login for this URL (E2E Major-1).
    await waitFor(() => expect(replaceDocument).toHaveBeenCalledExactlyOnceWith(target));
    expect(localStorage.getItem("auth_token")).not.toBeNull();
    expect(getTestRouter().calls).toEqual([]);
  });
});

describe("AuthContext", () => {
  it("provides token/permissions/login/logout via useAuth hook", async () => {
    // Create a valid JWT
    const payload = btoa(JSON.stringify({ sub: "testuser", permissions: ["EDIT", "PLUGIN_MANAGEMENT"], exp: Math.floor(Date.now() / 1000) + 3600 }));
    const mockToken = `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
    localStorage.setItem("auth_token", mockToken);

    // Use the real implementation by delegating to saved reference
    mockUseAuth.mockImplementation(realUseAuth);

    function TestConsumer() {
      const { token, username, permissions, logout } = mockUseAuth();
      return (
        <div>
          <span data-testid="token">{token ?? "none"}</span>
          <span data-testid="username">{username ?? "none"}</span>
          <span data-testid="permissions">{permissions.join(",")}</span>
          <button onClick={logout}>Logout</button>
        </div>
      );
    }

    render(
      <ChakraProvider value={system}>
        <RealAuthProvider initialSession={sessionFromToken(mockToken)}>
          <TestConsumer />
        </RealAuthProvider>
      </ChakraProvider>, { wrapper: createQueryWrapper() },
    );

    expect(screen.getByTestId("token")).toHaveTextContent(mockToken);
    expect(screen.getByTestId("username")).toHaveTextContent("testuser");
    expect(screen.getByTestId("permissions")).toHaveTextContent("EDIT,PLUGIN_MANAGEMENT");

    fireEvent.click(screen.getByRole("button", { name: /logout/i }));

    await waitFor(() => {
      expect(screen.getByTestId("token")).toHaveTextContent("none");
    });
  });
  it("register posts a GUEST account to /api/auth/register", async () => {
    const payload = btoa(JSON.stringify({ sub: "new", permissions: [], exp: Math.floor(Date.now() / 1000) + 3600 }));
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ token: `eyJhbGciOiJIUzI1NiJ9.${payload}.signature` }), { status: 200 }),
    );
    mockUseAuth.mockImplementation(realUseAuth);

    function TestConsumer() {
      const { register } = mockUseAuth();
      return <button onClick={() => void register({ email: "new@example.com", password: "pass123" })}>Register</button>;
    }

    render(
      <ChakraProvider value={system}>
        <RealAuthProvider initialSession={null}>
          <TestConsumer />
        </RealAuthProvider>
      </ChakraProvider>, { wrapper: createQueryWrapper() },
    );
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith("/api/auth/register", expect.anything()));
    const init = mockFetch.mock.calls.find(([url]) => url === "/api/auth/register")![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ role: "GUEST", email: "new@example.com", password: "pass123" });
  });

  it("loginWithGoogle posts the credential, stores the token and returns created, and throws an ApiError on failure", async () => {
    const payload = btoa(JSON.stringify({ sub: "google-user", permissions: [], exp: Math.floor(Date.now() / 1000) + 3600 }));
    const googleToken = `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
    mockFetch.mockImplementation(async (url: string) => {
      if (url === "/api/auth/google") {
        return new Response(JSON.stringify({ token: googleToken, created: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ display_name: "Google User" }), { status: 200 });
    });
    mockUseAuth.mockImplementation(realUseAuth);
    const results: unknown[] = [];

    function TestConsumer() {
      const { token, loginWithGoogle } = mockUseAuth();
      const run = (credential: string) =>
        loginWithGoogle(credential).then(
          (result) => results.push(result),
          (error: unknown) => results.push(error),
        );
      return (
        <div>
          <span data-testid="token">{token ?? "none"}</span>
          <button onClick={() => void run("google-id-token")}>Google</button>
        </div>
      );
    }

    render(
      <RealAuthProvider initialSession={null}>
        <TestConsumer />
      </RealAuthProvider>,
      { wrapper: createQueryWrapper() },
    );
    fireEvent.click(screen.getByRole("button", { name: "Google" }));

    await waitFor(() => expect(screen.getByTestId("token")).toHaveTextContent(googleToken));
    expect(results).toEqual([{ created: true }]);
    expect(localStorage.getItem("auth_token")).toBe(googleToken);
    const init = mockFetch.mock.calls.find(([url]) => url === "/api/auth/google")![1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ credential: "google-id-token" });

    const conflict = { status: 409, error: "Conflict", message: "Konto z tym adresem już istnieje." };
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify(conflict), { status: 409, statusText: "Conflict" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Google" }));

    await waitFor(() => expect(results).toHaveLength(2));
    const error = results[1];
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, statusText: "Conflict", body: conflict });
  });
});

describe("AuthProvider session change", () => {
  it("marks the cached category tree stale when the session ends, since its product counts depend on the viewer", async () => {
    const payload = btoa(JSON.stringify({ sub: "admin", permissions: ["EDIT"], exp: Math.floor(Date.now() / 1000) + 3600 }));
    const adminToken = `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
    localStorage.setItem("auth_token", adminToken);
    getQueryClient().setQueryData(CATEGORIES_KEY, []);
    mockUseAuth.mockImplementation(realUseAuth);

    function TestConsumer() {
      const { expireSession } = mockUseAuth() as ReturnType<typeof realUseAuth>;
      return <button onClick={expireSession}>Expire</button>;
    }

    render(
      <RealAuthProvider initialSession={sessionFromToken(adminToken)}>
        <TestConsumer />
      </RealAuthProvider>,
      { wrapper: createQueryWrapper() },
    );
    expect(getQueryClient().getQueryState(CATEGORIES_KEY)?.isInvalidated).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Expire" }));

    await waitFor(() => expect(getQueryClient().getQueryState(CATEGORIES_KEY)?.isInvalidated).toBe(true));
  });
});

describe("AuthProvider recently viewed", () => {
  const VIEWED_ID = "4f1c2b3a-5d6e-4f70-8a9b-0c1d2e3f4a5b";

  function renderSession(action: "logout" | "expireSession") {
    const payload = btoa(JSON.stringify({ sub: "viewer", permissions: [], exp: Math.floor(Date.now() / 1000) + 3600 }));
    const viewerToken = `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
    localStorage.setItem("auth_token", viewerToken);
    mockUseAuth.mockImplementation(realUseAuth);

    function TestConsumer() {
      const auth = mockUseAuth() as ReturnType<typeof realUseAuth>;
      return <button onClick={auth[action]}>End</button>;
    }

    render(
      <RealAuthProvider initialSession={sessionFromToken(viewerToken)}>
        <TestConsumer />
      </RealAuthProvider>,
      { wrapper: createQueryWrapper() },
    );
    fireEvent.click(screen.getByRole("button", { name: "End" }));
  }

  beforeEach(() => {
    clearRecentlyViewed();
    saveConsent({ maps: false, functional: true });
    recordView(VIEWED_ID);
  });

  afterEach(() => {
    document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
  });

  it("logout clears the recently viewed cookie", () => {
    expect(document.cookie).toContain(`recently_viewed=${VIEWED_ID}`);

    renderSession("logout");

    expect(document.cookie).not.toContain("recently_viewed=");
    expect(mockLocation.href).toContain("/login");
  });

  it("expireSession clears the recently viewed cookie", () => {
    renderSession("expireSession");

    expect(document.cookie).not.toContain("recently_viewed=");
  });

  it("an expired stored token found at boot clears the recently viewed cookie", () => {
    const payload = btoa(JSON.stringify({ sub: "viewer", permissions: [], exp: Math.floor(Date.now() / 1000) - 60 }));
    localStorage.setItem("auth_token", `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`);
    mockUseAuth.mockImplementation(realUseAuth);

    render(<RealAuthProvider initialSession={null}>{null}</RealAuthProvider>, { wrapper: createQueryWrapper() });

    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(document.cookie).not.toContain("recently_viewed=");
  });

  it("a guest boot without any token keeps the recently viewed cookie", () => {
    localStorage.removeItem("auth_token");
    mockUseAuth.mockImplementation(realUseAuth);

    render(<RealAuthProvider initialSession={null}>{null}</RealAuthProvider>, { wrapper: createQueryWrapper() });

    expect(document.cookie).toContain(`recently_viewed=${VIEWED_ID}`);
  });
});

describe("Permission-based UI visibility", () => {
  it("hides New Product button for users without EDIT permission", async () => {
    mockUseAuth.mockReturnValue({
      token: "test-token",
      username: "reader",
      displayName: null,
      permissions: [],
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });

    const { PluginProvider } = await import("../plugins/host/PluginHost");
    const { ProductListPage } = await import("../features/admin/ProductListPage");

    renderWithRoute(
      <ChakraProvider value={system}>
        <PluginProvider>
          <ProductListPage />
        </PluginProvider>
      </ChakraProvider>,
      { url: "/admin/products", wrapper: createQueryWrapper() },
    );

    await waitFor(() => {
      expect(screen.queryByText("+ Add Product")).not.toBeInTheDocument();
    });
  });
});
