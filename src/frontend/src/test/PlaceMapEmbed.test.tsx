import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlaceMapEmbed } from "../components/shared/PlaceMapEmbed";
import { CONSENT_COOKIE } from "../features/consent/consentCookie";
import { saveConsent } from "../features/consent/consentStore";

const PLACEHOLDER_TITLE = "Mapa Google jest ukryta";

function clearCookies(): void {
  for (const part of document.cookie.split("; ")) {
    const name = part.split("=")[0];
    if (name) document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
}

function setConsent(maps: 0 | 1, functional: 0 | 1): void {
  document.cookie = `${CONSENT_COOKIE}=1.${maps}.${functional}.2026-01-01; Path=/`;
}

function consentValue(): string | undefined {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  return entry ? decodeURIComponent(entry.slice(CONSENT_COOKIE.length + 1)) : undefined;
}

function renderTwoMaps() {
  return render(
    <>
      <PlaceMapEmbed query="Kęty" zoom={12} title="Mapa: Kęty" />
      <PlaceMapEmbed query="Bulowice" zoom={12} title="Mapa: Bulowice" />
    </>,
  );
}

beforeEach(() => {
  clearCookies();
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  clearCookies();
});

describe("PlaceMapEmbed", () => {
  it("without maps consent shows the placeholder in the iframe's slot and no Google iframe", () => {
    const { container } = render(<PlaceMapEmbed query="Kęty" zoom={12} title="Mapa: Kęty" />);

    const box = screen.getByRole("group", { name: "Mapa: Kęty" });
    expect(within(box).getByText(PLACEHOLDER_TITLE)).toBeInTheDocument();
    expect(
      within(box).getByText("Po wczytaniu Google może zapisać pliki cookie na Twoim urządzeniu."),
    ).toBeInTheDocument();
    expect(within(box).getByText("🗺️")).toHaveAttribute("aria-hidden", "true");
    const buttons = within(box).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Pokaż mapę", "Zawsze pokazuj mapy"]);
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("Pokaż mapę loads only this map, focuses it and saves no consent", () => {
    renderTwoMaps();

    const kety = screen.getByRole("group", { name: "Mapa: Kęty" });
    fireEvent.click(within(kety).getByRole("button", { name: "Pokaż mapę" }));

    const iframe = screen.getByTitle("Mapa: Kęty");
    expect(iframe.tagName).toBe("IFRAME");
    expect(new URL(iframe.getAttribute("src")!).pathname).toBe("/maps/embed/v1/place");
    expect(iframe).toHaveFocus();
    expect(screen.getByRole("group", { name: "Mapa: Bulowice" })).toBeInTheDocument();
    expect(consentValue()).toBeUndefined();
  });

  it("Zawsze pokazuj mapy saves maps consent, keeps the functional choice and loads every map", () => {
    setConsent(0, 1);
    const { container } = renderTwoMaps();

    const kety = screen.getByRole("group", { name: "Mapa: Kęty" });
    fireEvent.click(within(kety).getByRole("button", { name: "Zawsze pokazuj mapy" }));

    expect(consentValue()).toMatch(/^1\.1\.1\./);
    expect(container.querySelectorAll("iframe")).toHaveLength(2);
    expect(screen.queryByText(PLACEHOLDER_TITLE)).not.toBeInTheDocument();
  });

  it("with maps consent renders the iframe at once; withdrawing it brings the placeholder back", () => {
    setConsent(1, 0);
    const { container } = render(<PlaceMapEmbed query="Kęty" zoom={12} title="Mapa: Kęty" />);

    expect(screen.getByTitle("Mapa: Kęty").tagName).toBe("IFRAME");
    expect(screen.queryByText(PLACEHOLDER_TITLE)).not.toBeInTheDocument();

    act(() => saveConsent({ maps: false, functional: false }));
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("group", { name: "Mapa: Kęty" })).toBeInTheDocument();
  });

  it("renders nothing without a Maps key", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "");
    const { container } = render(<PlaceMapEmbed query="Kęty" zoom={12} title="Mapa: Kęty" />);
    expect(container).toBeEmptyDOMElement();
  });
});
