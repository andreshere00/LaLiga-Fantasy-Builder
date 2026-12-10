import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SECTION_MENU_SLOT_ID, SectionMenu } from "./SectionMenu";

// ---- Mocks, fixtures & helpers ---- #

const SECTIONS = [
  { id: "one", label: "First" },
  { id: "two", label: "Second" },
  { id: "three", label: "Third" },
];

function renderPage(onSelect?: (id: string) => void) {
  return render(<>
    <SectionMenu label="Page sections" sections={SECTIONS} onSelect={onSelect} />
    {SECTIONS.map(({ id, label }) => <section key={id} id={id}><h2>{label}</h2></section>)}
  </>);
}

function placeSections(tops: Record<string, number>) {
  for (const [id, top] of Object.entries(tops)) {
    (document.getElementById(id) as HTMLElement).getBoundingClientRect = () => ({ top } as DOMRect);
  }
}

afterEach(cleanup);

describe("SectionMenu", () => {
  // ---- Happy path ---- #

  it("SectionMenu_collapsed_shows_one_trigger_naming_the_current_section", () => {
    renderPage();
    expect(screen.getByRole("navigation", { name: "Page sections" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Page sections: First" })).toBeTruthy();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("SectionMenu_open_lists_every_section_and_marks_the_current_one", async () => {
    renderPage();
    placeSections({ one: 0, two: 500, three: 900 });
    fireEvent.click(screen.getByRole("button", { name: /^Page sections/ }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["First", "Second", "Third"]);
    expect(items[0].getAttribute("aria-current")).toBe("location");
  });

  it("SectionMenu_choosing_a_section_scrolls_to_it_and_reports_it", async () => {
    const onSelect = vi.fn();
    renderPage(onSelect);
    const target = document.getElementById("three") as HTMLElement;
    target.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByRole("button", { name: /^Page sections/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Third" }));
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(target.getAttribute("tabindex")).toBe("-1");
    expect(onSelect).toHaveBeenCalledWith("three");
    await waitFor(() => expect(screen.getByRole("button", { name: "Page sections: Third" })).toBeTruthy());
  });

  it("SectionMenu_scrolling_follows_the_section_being_read", async () => {
    renderPage();
    placeSections({ one: -500, two: 10, three: 900 });
    act(() => { window.dispatchEvent(new Event("scroll")); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Page sections: Second" })).toBeTruthy());
  });

  // ---- Edge cases ---- #

  it("SectionMenu_without_sections_renders_nothing", () => {
    render(<SectionMenu label="Page sections" sections={[]} />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("SectionMenu_with_two_sections_renders_nothing", () => {
    render(<SectionMenu label="Page sections" sections={SECTIONS.slice(0, 2)} />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("SectionMenu_with_header_slot_docks_into_it", () => {
    const slot = document.createElement("div");
    slot.id = SECTION_MENU_SLOT_ID;
    document.body.append(slot);
    try {
      render(<SectionMenu label="Page sections" sections={SECTIONS} />);
      expect(slot.querySelector("nav[aria-label='Page sections']")).not.toBeNull();
    } finally {
      cleanup();
      slot.remove();
    }
  });
});
