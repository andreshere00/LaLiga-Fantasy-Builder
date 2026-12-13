import { test, expect } from "@playwright/test";
import { mockMarketBids, mockApplication } from "./fixtures";

const rule = (id: number, side: "sell" | "buy", state: string, playerName: string) => ({
  id, leagueId: "l1", side, target: "market", playerId: String(id), playerTeamId: side === "sell" ? `s${id}` : null,
  playerName, triggerKind: "relative", triggerPercent: 5, triggerAmount: null, baselineValue: 10_000_000,
  thresholdAmount: 10_500_000, priceMode: "threshold", bidAmount: null, maxSpend: side === "buy" ? 12_000_000 : null,
  state, armedAt: "2026-11-24T10:00:00Z", expiresAt: null, listedPrice: null, acceptFloor: null, listedAt: null,
  lastExecution: null,
});

for (const { theme, width } of [{ theme: "light", width: 1440 }, { theme: "dark", width: 375 }]) {
  test(`auto market separates selling and buying and collapses history: ${theme} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
    await mockApplication(page);
    await page.route("**/api/auto-market/leagues/*/rules", (route) => route.fulfill({ json: {
      rules: [rule(1, "sell", "armed", "Seller One"), rule(2, "buy", "armed", "Buyer Two"),
        rule(3, "sell", "executed", "Done Three")],
      status: "active", checkedAt: null, grantExpiresAt: "2099-02-15T12:00:00Z",
    } }));
    await page.goto("/market");
    await page.getByRole("button", { name: /^Market options/ }).click();
    await page.getByRole("menuitem", { name: /^Auto market, 2 active/ }).click();
    const sheet = page.getByRole("dialog", { name: "Auto market" });
    const selling = sheet.getByRole("tab", { name: "Selling (1)" });
    await expect(selling).toHaveAttribute("aria-selected", "true");
    await expect(sheet.getByText("Seller One")).toBeVisible();
    await expect(sheet.getByText("Buyer Two")).toHaveCount(0);
    await expect(sheet.getByText("Done Three")).not.toBeVisible();

    await expect(sheet.getByText(/^Permission to act expires on /)).toBeVisible();
    await sheet.getByRole("button", { name: "Renew permission" }).click();
    const renewal = sheet.getByRole("group", { name: "Confirm renewal" });
    await expect(renewal.getByRole("button", { name: "Not now" })).toBeFocused();
    await sheet.screenshot({ path: info.outputPath(`auto-market-renewal-${theme}-${width}.png`) });
    await renewal.getByRole("button", { name: "Not now" }).click();
    await expect(sheet.getByRole("button", { name: "Renew permission" })).toBeFocused();

    await selling.focus();
    await page.keyboard.press("ArrowRight");
    const buying = sheet.getByRole("tab", { name: "Buying (1)" });
    await expect(buying).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(buying).toHaveAttribute("aria-selected", "true");
    await expect(sheet.getByText("Buyer Two")).toBeVisible();

    await sheet.getByText("History (1)").click();
    await expect(sheet.getByText("Done Three")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await sheet.screenshot({ path: info.outputPath(`auto-market-${theme}-${width}.png`) });
  });
}

for (const { theme, width } of [{ theme: "light", width: 1440 }, { theme: "dark", width: 375 }]) {
  test(`auto market sets up rules around the clause protection: ${theme} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((value) => localStorage.setItem("lfb-theme", value), theme);
    await mockMarketBids(page);
    await page.route("**/api/auto-market/leagues/*/rules", (route) => route.fulfill({ json: {
      rules: [], status: "inactive", checkedAt: null, grantExpiresAt: null,
    } }));
    await page.goto("/market");
    const setUp = async (button: string) => {
      await page.getByRole("button", { name: /^Market options/ }).click();
      await page.getByRole("menuitem", { name: /^Auto market, 0 active/ }).click();
      const sheet = page.getByRole("dialog", { name: "Auto market" });
      await sheet.getByRole("radio").first().check();
      await sheet.getByRole("button", { name: button }).click();
    };

    await setUp("Raise clause automatically…");
    const raise = page.getByRole("dialog", { name: "Raise release clause" });
    await expect(raise.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expect(raise.getByText(/^Raises the clause from 10,000,000 € to 10,500,000 €/)).toBeVisible();
    await raise.screenshot({ path: info.outputPath(`clause-raise-${theme}-${width}.png`) });
    await raise.getByRole("button", { name: "Cancel" }).click();

    await setUp("Set up auto-sell");
    const sell = page.getByRole("dialog", { name: "Auto-sell" });
    await sell.getByRole("button", { name: "Before the clause protection ends" }).click();
    await expect(sell.getByLabel("Hours before the protection ends")).toHaveValue("24");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await sell.screenshot({ path: info.outputPath(`sell-before-unlock-${theme}-${width}.png`) });
    await sell.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Bid placed" }).first().click();
    await page.getByText("Auto-buy…").click();
    const buy = page.getByRole("dialog", { name: "Auto-buy" });
    await buy.getByRole("button", { name: "Pay the release clause" }).click();
    await buy.getByRole("button", { name: "Its protection ends" }).click();
    await expect(buy.getByLabel("Over the market value (%)")).toHaveValue("0");
    await buy.screenshot({ path: info.outputPath(`buy-at-unlock-${theme}-${width}.png`) });
  });
}
