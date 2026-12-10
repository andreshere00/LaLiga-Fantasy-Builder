import { expect, test } from "@playwright/test";
import { mockApplication } from "./fixtures";

test.use({ screenshot: "only-on-failure" });

for (const route of ["/market", "/players"]) {
  test(`${route} keeps most of a landscape phone for content`, async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto(route);
    await expect(page.locator(".market-data-row").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 300));
    // Sticky and fixed chrome must not cover more than 40% of the viewport.
    const pinned = await page.evaluate(() => {
      let covered = 0;
      for (const element of Array.from(document.querySelectorAll("body *"))) {
        const position = getComputedStyle(element).position;
        if (position !== "sticky" && position !== "fixed") continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < innerWidth * 0.5 || rect.bottom <= 0 || rect.top >= innerHeight) continue;
        covered += Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0);
      }
      return covered / innerHeight;
    });
    expect(pinned).toBeLessThanOrEqual(0.4);
  });
}

test("a failed standings request shows retry without scroll bars", async ({ page }) => {
  await mockApplication(page);
  await page.route(/\/api\/competitions\/\d+\/standings/, (route) => route.fulfill({ status: 500, json: {} }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Retry standings" });
  await retry.scrollIntoViewIfNeeded();
  await expect(retry).toBeVisible();
  await expect(page.locator(".standings-panel .fb-scroll-bar:visible")).toHaveCount(0);
});

for (const route of ["/market", "/players"]) {
  test(`${route} offers one Filters button on phones`, async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(route);
    const trigger = page.getByRole("button", { name: /^Filters/ });
    await expect(trigger).toBeVisible();
    expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator(".market-head-cell:visible")).toHaveCount(0);
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Apply filters" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 375);
  });
}

for (const [width, height] of [
  [1024, 768],
  [820, 1180],
] as const) {
  test(`the stacked lineup pitch is as wide as the squad panel at ${width}x${height}`, async ({
    page,
  }) => {
    await mockApplication(page);
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".squad-grid--ready")).toBeVisible();
    const widths = await page.evaluate(() => {
      const width = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect().width;
      return { pitch: width(".pitch"), squad: width(".squad-panel") };
    });
    expect(Math.abs(widths.pitch - widths.squad)).toBeLessThanOrEqual(1);
  });
}
