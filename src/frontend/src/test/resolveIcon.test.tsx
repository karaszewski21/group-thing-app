import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { resolveIcon } from "../components/shared/Icons";

describe("resolveIcon", () => {
  it("turns a kebab-case lucide name into its icon", () => {
    const Icon = resolveIcon("drama");
    const { container } = render(<Icon />);
    expect(container.querySelector("svg.lucide-drama")).not.toBeNull();
  });

  it("falls back to the plug icon for an unknown name", () => {
    const Icon = resolveIcon("no-such-icon");
    const { container } = render(<Icon />);
    expect(container.querySelector("svg.lucide-plug")).not.toBeNull();
  });
});
