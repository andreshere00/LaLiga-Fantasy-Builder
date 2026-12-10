import { test, expect } from "@playwright/test";
import { mockApplication } from "./fixtures";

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
