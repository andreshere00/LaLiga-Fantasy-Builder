import { test, expect, type Page } from "@playwright/test";
import { mockApplication, standingsFixture } from "./fixtures";

test.use({ screenshot: "only-on-failure" });

test("standings crests fit their squares for tall and wide images", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApplication(page);
  await page.route("https://badges.test/*", (route) => {
    const tall = route.request().url().endsWith("tall.svg");
    return route.fulfill({ contentType: "image/svg+xml", body:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${tall ? 20 : 60}" height="${tall ? 60 : 20}"><rect width="100%" height="100%" fill="red"/></svg>` });
  });
  await page.route("**/api/competitions/1/standings?*", (route) => route.fulfill({ json: {
    ...standingsFixture,
    rows: standingsFixture.rows.map((row: { team: Record<string, unknown> }, index: number) => ({
      ...row, team: { ...row.team, badgeUrl: index < 2
        ? `https://badges.test/${index === 0 ? "tall" : "wide"}.svg` : null },
    })),
  } }));
  await page.goto("/");
  for (const index of [0, 1]) {
    const badge = page.locator(".standing-club-badge").nth(index);
    await badge.scrollIntoViewIfNeeded();
    const image = badge.locator("img");
    await expect(image).toBeVisible();
    await expect(image).toHaveCSS("object-fit", "contain");
    const imageBox = await image.boundingBox();
    const badgeBox = await badge.boundingBox();
    expect(imageBox!.x).toBeGreaterThanOrEqual(badgeBox!.x);
    expect(imageBox!.y).toBeGreaterThanOrEqual(badgeBox!.y);
    expect(imageBox!.x + imageBox!.width).toBeLessThanOrEqual(badgeBox!.x + badgeBox!.width);
    expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(badgeBox!.y + badgeBox!.height);
  }
});

function panels(page: Page) {
  return {
    managers: page.getByRole("region", { name: "Fantasy manager rankings", exact: true }),
    standings: page.getByRole("region", { name: "LALIGA standings table", exact: true }),
    heading: page.getByRole("heading", { name: "LALIGA standings", exact: true }),
    refresh: page.getByRole("button", { name: "Refresh LALIGA standings" }),
  };
}

for (const theme of ["light", "dark"]) {
  for (const width of [375, 800, 1024, 1440]) {
    test(`standings scroll independently ${theme} ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 1000 });
      await mockApplication(page, { rankingSize: 20 });
      await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
      await page.goto("/");
      const { managers, standings, heading } = panels(page);
      await expect(page.getByRole("table")).toBeVisible();
      await expect(page.getByRole("columnheader")).toHaveCount(10);
      const rankings = page.getByRole("region", { name: "Players Ranking", exact: true });
      const firstRow = rankings.locator(".rank-row").first();
      const fixtureChip = firstRow.locator(".rank-fixture");
      const seasonTotal = firstRow.locator(".rank-points");
      await expect(fixtureChip).toHaveText("40");
      await fixtureChip.hover();
      await expect(page.getByRole("tooltip")).toHaveText("Fixture 7");
      await expect(seasonTotal).toContainText("85 p");
      await expect(page.getByRole("button", {
        name: /Demo Manager\s+Fixture 7 40\s+Season\s+85 p/,
      })).toBeVisible();
      await expect(page.getByRole("button", {
        name: /Another Manager\s+Fixture 7 0\s+Season\s+80 p/,
      })).toBeVisible();
      const nameBox = await firstRow.locator(".rank-name").boundingBox();
      const chipBox = await fixtureChip.boundingBox();
      const totalBox = await seasonTotal.boundingBox();
      expect(nameBox).not.toBeNull();
      expect(chipBox).not.toBeNull();
      expect(totalBox).not.toBeNull();
      expect(chipBox!.y).toBeGreaterThan(nameBox!.y);
      expect(chipBox!.x + chipBox!.width).toBeLessThan(totalBox!.x);
      const rankingBox = await page.getByRole("region", { name: "Players Ranking", exact: true }).boundingBox();
      const standingsBox = await page.getByRole("region", { name: "LALIGA standings", exact: true }).boundingBox();
      expect(standingsBox!.y).toBeGreaterThanOrEqual(rankingBox!.y + rankingBox!.height);
      const fixturesBox = await page.locator(".fixture-matches-panel").boundingBox();
      expect(standingsBox!.y).toBeGreaterThanOrEqual(fixturesBox!.y + fixturesBox!.height);
      expect(standingsBox!.width).toBeCloseTo(fixturesBox!.width, 0);
      expect(standingsBox!.x).toBeCloseTo(fixturesBox!.x, 0);
      await managers.scrollIntoViewIfNeeded();
      await managers.focus();
      await page.keyboard.press("End");
      await expect.poll(() => managers.evaluate((el) =>
        Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThan(2);
      await expect(page.getByRole("button", { name: /20 Manager 20/ })).toBeInViewport();
      const managerScroll = await managers.evaluate((el) => el.scrollTop);
      expect(await standings.evaluate((el) => el.scrollTop)).toBe(0);
      await standings.scrollIntoViewIfNeeded();
      await standings.focus();
      await page.keyboard.press("End");
      await expect.poll(() => standings.evaluate((el) =>
        Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThan(2);
      await expect(page.getByRole("rowheader", { name: "Club 20", exact: true })).toBeInViewport();
      expect(await managers.evaluate((el) => el.scrollTop)).toBe(managerScroll);
      await expect(heading).toBeInViewport();
      await expect(page.getByRole("columnheader", { name: "Ranking", exact: true })).toBeInViewport();
      if (width === 375) {
        await standings.hover();
        await page.mouse.wheel(800, 0);
        await expect.poll(() => standings.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
        await expect(page.getByRole("rowheader", { name: "Club 20", exact: true })).toBeInViewport();
        await expect(page.getByRole("columnheader", { name: "Last 5 matches" })).toBeInViewport();
      }
      expect(await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth })))
        .toEqual({ width, viewport: width });
      if (width === 1440) {
        expect(await standings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      // Capture the bottom standings section after exercising overflow.
      await managers.evaluate((el) => { el.scrollTop = 0; });
      await standings.evaluate((el) => { el.scrollTop = 0; el.scrollLeft = 0; el.blur(); });
      await page.evaluate(() => document.fonts.ready);
      await page.getByRole("region", { name: "LALIGA standings", exact: true }).screenshot({ path: info.outputPath(`lineup-standings-${theme}-${width}.png`) });
    });
  }
}

test("manager selection and standings refresh preserve selection, scroll, and focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApplication(page, { rankingSize: 20 });
  let requests = 0;
  await page.route("**/api/competitions/1/standings?*", async (route) => {
    requests++;
    await route.fulfill({ json: standingsFixture });
  });
  await page.goto("/");
  await expect(page.getByRole("table")).toBeVisible();
  const initialRequests = requests;
  const opponent = page.getByRole("button", { name: /Another Manager/ });
  await opponent.click();
  await expect(opponent).toHaveAttribute("aria-current", "true");
  expect(requests).toBe(initialRequests);
  const { managers, standings, refresh } = panels(page);
  await managers.hover();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => managers.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await standings.hover();
  await page.mouse.wheel(10000, 10000);
  await expect.poll(() => standings.evaluate((el) =>
    Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThan(2);
  const before = await standings.evaluate((el) => [el.scrollTop, el.scrollLeft]);
  await refresh.click();
  await expect.poll(() => requests).toBe(initialRequests + 1);
  await expect(refresh).toBeFocused();
  expect(await standings.evaluate((el) => [el.scrollTop, el.scrollLeft])).toEqual(before);
  await expect(opponent).toHaveAttribute("aria-current", "true");
});

test("provider failure stays inside the panel and retry recovers", async ({ page }) => {
  await mockApplication(page);
  let unavailable = true;
  await page.route("**/api/competitions/1/standings?*", (route) => unavailable
    ? route.fulfill({ status: 503, json: { error: "standings_unavailable", detail: "Unavailable" } })
    : route.fulfill({ json: standingsFixture }));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("standings are unavailable");
  await expect(page.getByRole("heading", { level: 1, name: /Demo Manager.*lineup/i })).toBeVisible();
  await page.getByRole("button", { name: /Another Manager/ }).click();
  await expect(page.getByRole("button", { name: /Another Manager/ })).toHaveAttribute("aria-current", "true");
  unavailable = false;
  await page.getByRole("button", { name: "Retry standings" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  unavailable = true;
  await panels(page).refresh.click();
  await expect(page.getByRole("alert")).toContainText("previously retrieved");
  await expect(page.getByRole("table")).toBeVisible();
});

test("form details work by keyboard and tap, with focus restored on dismissal", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await mockApplication(page);
  await page.goto("/");
  const { standings } = panels(page);
  await expect(page.getByRole("table")).toBeVisible();
  await standings.scrollIntoViewIfNeeded();
  await standings.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  const result = page.getByRole("button", { name: /Win against Club 3,/ });
  await result.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Club 1 1–0 Club 3");
  await page.keyboard.press("Escape");
  await expect(result).toBeFocused();
  // Touch uses the same click/tap trigger rather than hover-only help.
  await result.tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(result).toBeFocused();
  await context.close();
});

const longClubNames = [
  "FC Barcelona",
  "Atlético de Madrid",
  "Real Madrid",
  "Real Betis",
  "Real Sociedad",
  "Sevilla FC",
];

test("long club names stay on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApplication(page);
  await page.route("**/api/competitions/1/standings?*", (route) => route.fulfill({
    json: {
      ...standingsFixture,
      rows: standingsFixture.rows.map((row: { team: { name: string } }, index: number) => ({
        ...row,
        team: { ...row.team, name: longClubNames[index] ?? row.team.name },
      })),
    },
  }));
  await page.goto("/");
  const standings = page.getByRole("region", { name: "LALIGA standings", exact: true });
  await standings.scrollIntoViewIfNeeded();
  await expect(page.getByRole("table")).toBeVisible();
  for (const name of longClubNames) {
    const label = page.locator(".standing-club-name", { hasText: name });
    await expect(label).toHaveCSS("font-weight", "700");
    await expect(label).toHaveCSS("white-space", "nowrap");
    const fit = await label.evaluate((element) => ({
      clipped: element.scrollWidth > element.clientWidth + 1,
      wrapped: element.getClientRects().length > 1,
    }));
    expect(fit.clipped, name).toBe(false);
    expect(fit.wrapped, name).toBe(false);
  }
  const points = await page.locator(".standing-points").first().boundingBox();
  expect(points!.width).toBeGreaterThan(28);
  await page.setViewportSize({ width: 800, height: 900 });
  const narrow = page.locator(".standing-club-name", { hasText: "Atlético de Madrid" });
  const narrowFit = await narrow.evaluate((element) => (
    element.scrollWidth <= element.clientWidth + 1
  ));
  expect(narrowFit).toBe(true);
});

test("two cards remain usable at a 200 percent zoom equivalent viewport", async ({ browser }) => {
  // 1440×1000 physical pixels at 200% zoom provide a 720×500 CSS-pixel viewport.
  // CSS zoom alone does not trigger the application's responsive media queries.
  const context = await browser.newContext({
    viewport: { width: 720, height: 500 }, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await mockApplication(page, { rankingSize: 20 });
  await page.goto("/");
  await expect(page.getByRole("table")).toBeVisible();
  const { standings, refresh } = panels(page);
  await standings.scrollIntoViewIfNeeded();
  await standings.focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("rowheader", { name: "Club 20", exact: true })).toBeInViewport();
  await expect(refresh).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("abbreviated standings headers explain themselves on hover", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const table = page.getByRole("region", { name: "LALIGA standings table", exact: true });
  await table.getByRole("columnheader", { name: "Matches won" }).locator(".standings-head-help").hover();
  await expect(page.getByRole("tooltip")).toHaveText("Matches won");
});
