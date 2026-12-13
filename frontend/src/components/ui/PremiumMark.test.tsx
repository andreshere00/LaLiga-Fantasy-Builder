import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PremiumBadge } from "./PremiumBadge";
import { PremiumMark } from "./PremiumMark";

afterEach(cleanup);

describe("PremiumMark", () => {
  it("names itself Premium when it stands alone", () => {
    render(<PremiumMark />);
    expect(screen.getByRole("img", { name: "Premium" })).toBeTruthy();
  });

  it("hides from assistive technology when a visible label already says Premium", () => {
    const { container } = render(<PremiumMark decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("PremiumBadge", () => {
  it("shows the crown with the Premium label by default", () => {
    const { container } = render(<PremiumBadge />);
    const badge = container.querySelector(".fb-badge--premium");
    expect(badge?.textContent).toBe("Premium");
    expect(badge?.querySelector(".fb-premium-mark")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows a custom label next to the crown", () => {
    render(<PremiumBadge>Premium · until 2026/27</PremiumBadge>);
    expect(screen.getByText("Premium · until 2026/27")).toBeTruthy();
  });
});
