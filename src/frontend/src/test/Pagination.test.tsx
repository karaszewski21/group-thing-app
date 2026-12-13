import { ChakraProvider } from "@chakra-ui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Pagination } from "../components/shared/Pagination";
import { system } from "../theme/system";

function renderPager(page: number, total: number, onPageChange = vi.fn()) {
  render(
    <ChakraProvider value={system}>
      <Pagination page={page} size={20} total={total} onPageChange={onPageChange} />
    </ChakraProvider>,
  );
  return onPageChange;
}

describe("Pagination", () => {
  it("renders nothing when everything fits on one page", () => {
    renderPager(1, 20);

    expect(screen.queryByRole("navigation", { name: "Strony" })).not.toBeInTheDocument();
  });

  it("disables Previous on the first page and moves forward with Next", () => {
    const onPageChange = renderPager(1, 41);

    expect(screen.getByText("Strona 1 z 3 · razem 41")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Następna" }));

    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("disables Next on the last page and moves back with Previous", () => {
    const onPageChange = renderPager(3, 41);

    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Poprzednia" }));

    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("steps back to the last page when the current one no longer exists", () => {
    const onPageChange = renderPager(3, 25);

    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
