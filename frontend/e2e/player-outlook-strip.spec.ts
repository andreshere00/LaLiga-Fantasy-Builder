import { test, expect } from "@playwright/test";
import { mockApplication } from "./fixtures";

for (const width of [390, 1024, 1440]) {
  test(`market cards summarise form, starter, hierarchy and injury risk as icons: ${width}`, async ({ page }, info) => {
    await mockApplication(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/market");
    const strip = page.getByTestId("player-outlook-strip").first();
    await expect(strip).toBeVisible();
    await expect(strip).toHaveAccessibleName(
      "Form: Good. Starter likelihood: 85%. Hierarchy: Key player. Injury risk: Low",
    );
    await expect(strip.locator(".player-outlook-chip")).toHaveCount(4);
    expect((await strip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await strip.hover();
    await expect(page.getByRole("tooltip")).toContainText("Injury risk");
    await page.screenshot({ path: info.outputPath(`market-outlook-${width}.png`) });
  });
}

test("players rows show the same outlook icons", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/players?q=Player");
  await expect(page.getByTestId("player-outlook-strip").first()).toBeVisible();
});

test("the section menu bars morph into a close mark while open", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const trigger = page.locator(".app-header .fb-section-menu-trigger");
  await expect(trigger).toBeVisible();
  const middle = trigger.locator(".fb-section-menu-bar.is-mid");
  await expect(middle).toHaveCSS("opacity", "1");
  await trigger.click();
  await expect(middle).toHaveCSS("opacity", "0");
  await expect(trigger.locator(".fb-section-menu-bar.is-top")).not.toHaveCSS("transform", "none");
});

test("the options dials slide on hover", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/");
  const trigger = page.locator(".nav-options-trigger");
  const knob = trigger.locator(".nav-options-knob.is-top");
  await expect(knob).toHaveCSS("transform", "none");
  await trigger.hover();
  await expect(knob).not.toHaveCSS("transform", "none");
});

test("market card photos span the name line and the outlook icons", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/market");
  const row = page.locator(".market-data-row").first();
  await expect(row.getByTestId("player-outlook-strip")).toBeVisible();
  const photo = (await row.locator(".market-card .player-tile").boundingBox())!;
  const name = (await row.locator(".player-identity-layout").boundingBox())!;
  const strip = (await row.getByTestId("player-outlook-strip").boundingBox())!;
  expect(Math.abs(photo.y - name.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(photo.y + photo.height - (strip.y + strip.height))).toBeLessThanOrEqual(1);
});

test.describe("header preference icons", () => {
  test.use({ reducedMotion: "no-preference" });
  test("the globe turns, the theme swaps sun and moon and the door leaves on log out", async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/market");
    await page.locator("[aria-controls='nav-actions-panel']").first().click();
    await page.locator(".language-select").hover();
    await expect(page.locator(".language-globe-meridian").first()).not.toHaveCSS("animation-name", "none");
    const theme = page.locator(".theme-btn");
    await expect(theme.locator(".theme-icon--sun")).toHaveCSS("opacity", "1");
    await theme.click();
    await expect(theme.locator(".theme-icon--moon")).toHaveCSS("opacity", "1");
    await expect(theme.locator(".theme-icon--sun")).toHaveCSS("opacity", "0");
    await page.locator(".logout-btn").hover();
    await expect(page.locator(".logout-icon-door")).toHaveCSS("opacity", "0");
  });
});

test("the favorite help lists what saving does as bullet points", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/market");
  await page.locator(".player-bookmark-btn").first().hover();
  await expect(page.getByRole("tooltip").locator("li")).toHaveCount(3);
});
