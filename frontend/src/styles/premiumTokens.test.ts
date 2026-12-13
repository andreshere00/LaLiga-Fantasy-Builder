import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles/design-system.css"), "utf8");

type Theme = "light" | "dark";

/** Declarations of one theme: `:root` for light, `:root[data-theme="dark"]` layered on top. */
function tokens(theme: Theme): Record<string, string> {
  const blocks = [...css.matchAll(/(:root(?:\[data-theme="dark"\])?)\s*\{([^}]*)\}/g)]
    .filter(([, selector]) => theme === "dark" || selector === ":root");
  const result: Record<string, string> = {};
  for (const [, selector, body] of blocks) {
    if (theme === "light" && selector !== ":root") continue;
    for (const [, name, value] of body.matchAll(/(--fb-[\w-]+)\s*:\s*([^;]+);/g)) result[name] = value.trim();
  }
  return result;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe.each<Theme>(["light", "dark"])("premium tokens in the %s theme", (theme) => {
  const t = tokens(theme);

  it("defines every premium token", () => {
    for (const name of ["--fb-premium", "--fb-premium-surface", "--fb-premium-line", "--fb-premium-ink"]) {
      expect(t[name], name).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("keeps premium text legible on the page, the card and the tinted fill", () => {
    for (const surface of [t["--fb-bg"], t["--fb-surface"], t["--fb-premium-surface"]]) {
      expect(contrast(t["--fb-premium"], surface), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the premium border visible against the card and the tinted fill", () => {
    expect(contrast(t["--fb-premium-line"], t["--fb-surface"])).toBeGreaterThanOrEqual(3);
    expect(contrast(t["--fb-premium-line"], t["--fb-premium-surface"])).toBeGreaterThanOrEqual(3);
  });

  it("keeps text legible on the filled accent", () => {
    expect(contrast(t["--fb-premium-ink"], t["--fb-premium"])).toBeGreaterThanOrEqual(4.5);
  });

  it("stays distinct from the general purple accent", () => {
    expect(t["--fb-premium"]).not.toBe(t["--fb-purple"]);
  });
});
