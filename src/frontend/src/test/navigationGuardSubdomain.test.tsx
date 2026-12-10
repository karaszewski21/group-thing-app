import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNavigationGuard, type NavigationTarget } from "../routing/navigationGuard";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

const stopDocumentNavigation = (event: MouseEvent) => event.preventDefault();

describe("navigation guard on an Organization subdomain", () => {
  beforeEach(() => {
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: "acme" });
    window.addEventListener("click", stopDocumentNavigation);
  });

  afterEach(() => {
    window.removeEventListener("click", stopDocumentNavigation);
    setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
    window.history.replaceState(null, "", "/");
    document.body.innerHTML = "";
  });

  it("hands the guard the internal path of a same-host link click", () => {
    const targets: NavigationTarget[] = [];
    renderHook(() =>
      useNavigationGuard((next) => {
        targets.push(next);
        return false;
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = "/items";
    anchor.textContent = "Rzeczy";
    document.body.append(anchor);

    act(() => anchor.click());

    expect(targets).toEqual([{ pathname: "/acme/items" }]);
  });

  it("hands the guard the internal path of a history step", () => {
    const targets: NavigationTarget[] = [];
    vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderHook(() =>
      useNavigationGuard((next) => {
        targets.push(next);
        return false;
      }),
    );

    act(() => {
      window.history.replaceState(null, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(targets).toEqual([{ pathname: "/acme" }]);
  });
});
