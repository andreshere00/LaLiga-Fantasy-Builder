import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketAllFilters, MarketListHead } from "./MarketListHead";
import { createEmptyMarketFilters } from "./marketFilters";
import { marketColumnHeadings } from "./marketColumnHeadings";

afterEach(cleanup);

describe("Market filter editing", () => {
  it("applies the draft only on confirmation and discards cancelled edits", async () => {
    const filters = createEmptyMarketFilters();
    const apply = vi.fn();
    render(<ul><MarketListHead filters={filters} headings={marketColumnHeadings(filters)}
      sellers={[]} onFiltersChange={apply} /></ul>);
    const trigger = screen.getByRole("button", { name: "Filter Player" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.change(await screen.findByLabelText("Player name"), { target: { value: "Pedri" } });
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    expect((await screen.findByLabelText("Player name") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Player name"), { target: { value: "Pedri" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(apply).toHaveBeenCalledWith({ ...filters, player: "Pedri" });
  });

  it("MarketListHead_active_filter_names_its_state_for_screen_readers", () => {
    const filters = { ...createEmptyMarketFilters(), player: "Pedri" };
    render(<ul><MarketListHead filters={filters} headings={marketColumnHeadings(filters)}
      sellers={[]} onFiltersChange={vi.fn()} /></ul>);
    const trigger = screen.getByRole("button", { name: "Filter Player · filtered" });
    expect(trigger.classList.contains("is-active")).toBe(true);
    expect(screen.getByRole("button", { name: "Filter Position" }).classList.contains("is-active")).toBe(false);
  });

  it("MarketAllFilters_filters_button_edits_every_column_and_applies_once", async () => {
    const filters = { ...createEmptyMarketFilters(), player: "Pedri" };
    const apply = vi.fn();
    render(<MarketAllFilters filters={filters} headings={marketColumnHeadings(filters)}
      sellers={[]} onFiltersChange={apply} />);
    const trigger = screen.getByRole("button", { name: /^Filters/ });
    expect(trigger.textContent).toContain("1");
    fireEvent.click(trigger);
    const name = await screen.findByLabelText("Player name") as HTMLInputElement;
    expect(name.value).toBe("Pedri");
    fireEvent.change(name, { target: { value: "Gavi" } });
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(apply).toHaveBeenCalledWith({ ...filters, player: "Gavi" });
  });
});
