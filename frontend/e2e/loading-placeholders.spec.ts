import { test, expect } from "@playwright/test";
import { mockApplication } from "./fixtures";

const never = () => new Promise<void>(() => undefined);

test("player details hold their layout while loading", async ({ page }) => {
  await mockApplication(page);
  await page.route("**/api/players/*/stats/detail*", never);
  await page.goto("/players/1");
  const loading = page.getByRole("status").filter({ hasText: "Loading player details…" });
  await expect(loading).toBeVisible();
  await expect(loading.locator(".player-detail-loading-photo")).toHaveCSS("height", /^(160|117)px$/);
  await expect(page.locator(".fb-pulse-ring")).toHaveCount(0);
});

test("the lineup holds its layout while loading", async ({ page }) => {
  await mockApplication(page);
  await page.route("**/api/leagues", never);
  await page.goto("/");
  const loading = page.getByRole("status").filter({ hasText: "Loading lineup…" });
  await expect(loading).toBeVisible();
  await expect(loading.locator(".fb-skeleton")).toHaveCount(3);
});
