import type { Page } from "@playwright/test";

/** Wait until React has hydrated the page's links. */
export const hydrated = (page: Page) =>
  page.waitForFunction(() =>
    Object.keys(document.querySelector("a") ?? {}).some((k) => k.startsWith("__reactProps")),
  );

/** Wait until Pan's V3 engine has booted inside /play/. */
export const gameReady = (page: Page) =>
  page.waitForFunction(() => Boolean((window as unknown as { __UCL_EAST_GAME__?: unknown }).__UCL_EAST_GAME__) && !!document.querySelector('[data-tb="pause"]'), null, { timeout: 30_000 });

export const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Open V3's pause menu (retries while the engine is still settling after boot). */
export async function openPause(page: Page) {
  const { expect } = await import("@playwright/test");
  await expect(async () => {
    await page.locator('[data-tb="pause"]').click();
    await expect(page.locator('[data-p="resume"]')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}
