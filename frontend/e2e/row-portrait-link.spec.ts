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

test("market title shares the page background until the page scrolls under it", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/market");
  const toolbar = page.locator(".market-toolbar");
  await expect(page.locator(".market-data-row").first()).toBeVisible();
  await expect(toolbar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(toolbar).toHaveCSS("background-color", "rgb(243, 243, 244)");
});

for (const route of ["/market", "/players"]) {
  test(`${route} card save button never covers the portrait`, async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(route);
    const row = page.locator(".market-data-row").first();
    const photo = (await row.locator(".market-card").boundingBox())!;
    const save = (await row.locator(".player-bookmark-btn").boundingBox())!;
    expect(save.x).toBeGreaterThanOrEqual(photo.x + photo.width);
  });
}

for (const theme of ["light", "dark"]) {
  for (const route of ["/market", "/players"]) {
    test(`${route} portrait hover names its destination: ${theme}`, async ({ page }, info) => {
      await mockApplication(page);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
      await page.setViewportSize({ width: 390, height: 900 });
      await page.goto(route);
      const row = page.locator(".market-data-row").first();
      const card = row.locator(".market-card");
      const hint = card.locator(".player-portrait-hint");
      await expect(hint).toHaveCSS("opacity", "0");
      await card.hover();
      await expect(hint).toHaveCSS("opacity", "1");
      await expect(hint).toHaveText("Details");
      await expect(card.locator(".player-portrait-link")).toHaveAttribute("title", "Player details");
      await page.screenshot({ path: info.outputPath(`portrait-hint-${theme}.png`), clip: (await row.boundingBox())! });
    });
  }
}

for (const [route, width] of [["/market", 390], ["/market", 1440], ["/players", 390], ["/players", 1440]] as const) {
  test(`${route} player name leads the card at ${width}px`, async ({ page }) => {
    await mockApplication(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    const name = page.locator(".market-data-row").first().locator(".market-name").first();
    await expect(name).toHaveCSS("font-size", "16px");
    await expect(name).toHaveCSS("font-weight", "700");
  });
}

for (const theme of ["light", "dark"]) {
  test(`players card footer sits on its own band: ${theme}`, async ({ page }, info) => {
    await mockApplication(page);
    await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/players");
    const row = page.locator(".players-row.market-data-row").first();
    await expect(row).toBeVisible();
    const band = await row.evaluate((el) => {
      const style = getComputedStyle(el, "::before");
      return { content: style.content, top: style.borderTopStyle, bg: style.backgroundColor };
    });
    expect(band.content).toBe('""');
    expect(band.top).toBe("solid");
    expect(band.bg).toBe(theme === "light" ? "rgb(237, 237, 239)" : "rgb(48, 48, 57)");
    await row.screenshot({ path: info.outputPath(`players-footer-${theme}.png`) });
  });
}

test("players card centres the form arrows and the value change", async ({ page }) => {
  await mockApplication(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/players");
  const row = page.locator(".players-row.market-data-row").first();
  await expect(row).toBeVisible();
  const arrow = row.locator(".market-form-nav-btn").first();
  await expect(arrow).toHaveCSS("justify-content", "center");
  await expect(arrow).toHaveCSS("align-items", "center");
  const value = (await row.locator(".market-value-primary").boundingBox())!;
  const change = (await row.locator(".market-value-change").boundingBox())!;
  expect(Math.abs((value.y + value.height / 2) - (change.y + change.height / 2))).toBeLessThanOrEqual(1);
});

test("team masthead badge shares the page background", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/teams/4");
  // The mocked clubs carry no badge URL, so measure the masthead rule on a stand-in image.
  const background = await page.locator(".team-masthead").evaluate((masthead) => {
    const img = masthead.insertBefore(document.createElement("img"), masthead.firstChild);
    const value = getComputedStyle(img).backgroundColor;
    img.remove();
    return value;
  });
  expect(background).toBe("rgba(0, 0, 0, 0)");
});

for (const motion of ["no-preference", "reduce"] as const) {
  test(`team next-match label blinks unless motion is reduced: ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await mockApplication(page);
    await page.goto("/teams/4");
    await expect(page.locator(".team-masthead")).toBeVisible();
    // The mocked fixtures may hold no upcoming match, so measure the rule on a stand-in label.
    const name = await page.locator("body").evaluate((body) => {
      const when = body.appendChild(document.createElement("div"));
      when.className = "team-fixture-when";
      const label = when.appendChild(document.createElement("span"));
      label.className = "team-next-label";
      const value = getComputedStyle(label).animationName;
      when.remove();
      return value;
    });
    expect(name).toBe(motion === "reduce" ? "none" : "fb-pulse");
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`team news links keep a space before the arrow: ${theme}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
    await mockApplication(page);
    await page.goto("/teams/4");
    await expect(page.locator(".team-masthead")).toBeVisible();
    const gap = await page.locator("body").evaluate((body) => {
      const link = body.appendChild(document.createElement("a"));
      link.className = "team-news-read";
      const value = getComputedStyle(link).columnGap;
      link.remove();
      return value;
    });
    expect(gap).toBe("4px");
  });

  test(`team news feed sits on a surface panel: ${theme}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
    await mockApplication(page);
    await page.goto("/teams/4");
    await expect(page.locator(".team-masthead")).toBeVisible();
    const styles = await page.locator("body").evaluate((body) => {
      const feed = body.appendChild(document.createElement("div"));
      feed.className = "team-feed";
      const probe = body.appendChild(document.createElement("div"));
      probe.style.background = "var(--fb-surface)";
      const value = {
        background: getComputedStyle(feed).backgroundColor,
        border: getComputedStyle(feed).borderTopStyle,
        surface: getComputedStyle(probe).backgroundColor,
      };
      feed.remove();
      probe.remove();
      return value;
    });
    expect(styles.background).toBe(styles.surface);
    expect(styles.border).toBe("solid");
  });
}
