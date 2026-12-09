import { expect, test } from "@playwright/test";
import { mockApplication } from "./fixtures";

for (const [route, width] of [["/market", 390], ["/market", 1440], ["/players", 390], ["/players", 1440]] as const) {
  test(`${route} portrait opens player details at ${width}px`, async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    const card = page.locator(".market-data-row .market-card").first();
    await expect(card).toBeVisible();
    // The crest keeps its own club link above the portrait link.
    const crest = card.locator(".player-badge-link");
    const crestBox = (await crest.boundingBox())!;
    const onCrest = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("a")?.getAttribute("href"),
      [crestBox.x + crestBox.width / 2, crestBox.y + crestBox.height / 2]);
    expect(onCrest).toMatch(/^\/teams\//);
    // Pointer-only shortcut: the name link already reaches the page by keyboard.
    await expect(card.locator(".player-portrait-link")).toHaveAttribute("tabindex", "-1");
    const box = (await card.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.75);
    await expect(page).toHaveURL(/\/players\/\d+$/);
  });
}
