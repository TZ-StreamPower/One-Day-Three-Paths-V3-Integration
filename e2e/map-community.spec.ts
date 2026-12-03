// Sensory Map and Community flows, ported from Neuro Nook's e2e/ia.spec.ts (dev/phase-2).
// Changes: Explore now lives at /map; the bottom bar shows the four V3 Final Integration entries.
import { expect, test } from "@playwright/test";
import { hydrated } from "./helpers";

test("Sensory Map: sensory filters, category filter, featured rail and a real map view", async ({ page }) => {
  await page.goto("/explore");
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "Sensory Map", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Featured" })).toBeVisible();
  const status = page.getByRole("status").filter({ hasText: /results?$/ });
  const before = Number((await status.textContent())!.split(" ")[0]);
  await page.getByRole("button", { name: "Quiet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Quiet", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/feel=quiet/);
  const after = Number((await status.textContent())!.split(" ")[0]);
  expect(after).toBeLessThan(before);
  await page.getByRole("group", { name: "Categories" }).getByRole("button", { name: "Food" }).click();
  await expect(page).toHaveURL(/cat=food/);
  await page.goto("/explore");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.locator('[data-map-state="ready"], [data-map-state="fallback"]').first()).toBeVisible({ timeout: 20000 });
  await page.locator(".geo-pin").filter({ hasText: "Marshgate" }).first().click({ force: true });
  await expect(page.getByText("Open details")).toBeVisible();
});

test("Navigate: Calmest vs Quickest route selection, overlay, place sheet, expand", async ({ page }) => {
  await page.goto("/navigate?from=stratford&to=marshgate&mode=calm");
  await hydrated(page);
  await expect(page.locator('[data-map-state="ready"], [data-map-state="fallback"]').first()).toBeVisible({ timeout: 20000 });
  const calm = page.getByRole("button", { name: /Calmest/ });
  const quick = page.getByRole("button", { name: /Quickest/ });
  await expect(calm).toContainText("16 min");
  await expect(quick).toContainText("12 min");
  await quick.click();
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/mode=quick/);
  const overlay = page.getByRole("button", { name: "Sensory overlay" });
  await overlay.click();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Orbit plaza", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Orbit plaza" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Expand map" }).click();
  await expect(page.getByRole("dialog", { name: "Explore map" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Return path to the Sensory Map.
  await page.getByRole("link", { name: "Sensory Map" }).first().click();
  await expect(page).toHaveURL(/\/map/);
});

test("Navigate: finishing a walk opens Reflect", async ({ page }) => {
  await page.goto("/navigate?from=marshgate&to=one-pool-street&mode=calm&walk=1&step=1");
  await hydrated(page);
  await expect(page.getByText("You have arrived")).toBeVisible();
  await page.getByRole("button", { name: /Finish/ }).click();
  await expect(page).toHaveURL(/\/reflect/);
  await expect(page.getByRole("heading", { name: "How was your walk?" })).toBeVisible();
});

test("Condition reporting: Reflect ratings save, and share to Community", async ({ page }) => {
  await page.goto("/reflect?from=stratford&to=marshgate&mode=calm");
  await hydrated(page);
  const save = page.getByRole("button", { name: /^Save/ });
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Quiet" }).click();
  await page.getByRole("button", { name: "Crowded" }).click();
  await expect(page.getByRole("button", { name: "Quiet" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Loud" })).toHaveAttribute("aria-pressed", "false");
  await page.getByPlaceholder("What would help someone else?").fill("Calm after the bridge");
  await page.getByRole("switch").check();
  await page.getByRole("button", { name: "Save and share" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "See it in Community" }).click();
  await expect(page.getByText("Calm after the bridge")).toBeVisible();
});

test("Condition reporting: rate a place and see your rating", async ({ page }) => {
  await page.goto("/place/marshgate-cafe");
  await hydrated(page);
  await page.getByRole("button", { name: "Rate this space" }).click();
  await page.getByRole("button", { name: "Noise 1" }).click();
  await page.getByRole("button", { name: "Calm 5 of 5" }).click();
  await page.getByRole("button", { name: /^Preview/ }).click();
  await page.getByRole("button", { name: /^Confirm/ }).click();
  await expect(page.getByRole("button", { name: "Update your rating" })).toBeVisible();
});

test("Community: three post layouts and save", async ({ page }) => {
  await page.goto("/community");
  await hydrated(page);
  await expect(page.getByText("Demo post").first()).toBeVisible();
  await expect(page.getByLabel(/^Experience:/).first()).toBeVisible();
  await expect(page.getByLabel(/^Route review:/).first()).toBeVisible();
  await expect(page.getByText("Question", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Save post" }).first().click();
  await expect(page.getByRole("button", { name: "Remove from Saved" }).first()).toBeVisible();
});

test("Community: write a question, then reply to it, then report a post", async ({ page }) => {
  await page.goto("/community");
  await hydrated(page);
  await page.getByRole("link", { name: /Write a question/ }).click();
  await page.getByLabel("Your question").fill("Is there a quiet way into Marshgate at 9am?");
  await page.getByRole("button", { name: /Preview question/ }).click();
  await page.getByRole("button", { name: /Publish demo question/ }).click();
  await page.getByRole("button", { name: /Confirm and publish/ }).click();
  await expect(page).toHaveURL(/\/community\/q-/);
  await expect(page.getByRole("heading", { name: "Is there a quiet way into Marshgate at 9am?" })).toBeVisible();
  await page.getByRole("button", { name: /^Reply/ }).click();
  await page.getByLabel("Your reply").fill("Try the side path by the water.");
  await page.getByRole("button", { name: /Preview reply/ }).click();
  await page.getByRole("button", { name: /Publish reply/ }).click();
  await page.getByRole("button", { name: /Confirm and publish/ }).click();
  await expect(page.getByText("Try the side path by the water.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 reply" })).toBeVisible();
  await page.getByRole("button", { name: "Report post" }).click();
  await page.getByRole("button", { name: /Wrong or misleading/ }).click();
  await expect(page.getByText(/Reported, thanks/)).toBeVisible();
  // Persisted locally across reloads.
  await page.reload();
  await expect(page.getByText("Try the side path by the water.")).toBeVisible();
});

test("Navigate: offline tiles fall back to the schematic map and stay usable", async ({ page }) => {
  await page.route("**/tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/navigate?from=stratford&to=marshgate&mode=calm");
  await hydrated(page);
  await expect(page.locator('[data-map-state="fallback"]')).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Orbit plaza", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Orbit plaza" })).toBeVisible();
});
