import { test, expect } from "@playwright/test";
import { mockApplication } from "./fixtures";

test("the players list is exposed as a table with a header per column", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/players");
  const table = page.getByRole("table", { name: "Players", exact: true });
  await expect(table).toBeVisible();
  const headers = table.getByRole("columnheader");
  await expect(headers).toHaveCount(10);
  const rows = table.getByRole("row");
  const first = rows.nth(1);
  // Each data row has one cell per header, and the player name heads the row.
  await expect(first.locator(':scope > [role="cell"], :scope > [role="rowheader"]')).toHaveCount(10);
  await expect(first.getByRole("rowheader")).not.toBeEmpty();
});
