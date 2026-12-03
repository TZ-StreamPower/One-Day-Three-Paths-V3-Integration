// V3 Final Integration: one app, four entry points, working return paths, QR/deep links.
import { expect, test } from "@playwright/test";
import { gameReady, hydrated, noHorizontalOverflow, openPause } from "./helpers";

test("hub shows the four entry points and the version label", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "Your guide to UCL East" })).toBeVisible();
  const start = page.getByRole("navigation", { name: "Start here" });
  for (const l of ["Guide", "Play", "Sensory Map", "Community"]) await expect(start.getByRole("link", { name: new RegExp(`^\\d?\\s*${l}`) })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Main" });
  for (const l of ["Guide", "Play", "Sensory Map", "Community"]) await expect(tabs.getByRole("link", { name: l })).toBeVisible();
  await expect(page.getByText("V3 Final Integration").first()).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
});

test("bottom bar moves between Guide, Sensory Map and Community, and home returns", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  const tabs = page.getByRole("navigation", { name: "Main" });
  await tabs.getByRole("link", { name: "Guide" }).click();
  await expect(page).toHaveURL(/\/guide(\?cat=all)?$/);
  await expect(page.getByText("Applicant Support Questionnaire (ASQ)", { exact: true })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Guide" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Sensory Map" }).click();
  await expect(page).toHaveURL(/\/map/);
  await tabs.getByRole("link", { name: "Community" }).click();
  await expect(page).toHaveURL(/\/community/);
  await page.getByRole("link", { name: "UCL East home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("Guide renders V3 content with topic links into the map and the game", async ({ page }) => {
  await page.goto("/guide?cat=dining");
  await hydrated(page);
  await expect(page.getByText("Lunchtime peak hours")).toBeVisible();
  await expect(page.getByText("Still being checked").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Practise the café counter" })).toHaveAttribute("href", "/play/?lang=en-GB&play=cafe");
  await page.getByRole("link", { name: "Food places on the map" }).click();
  await expect(page).toHaveURL(/\/map\?cat=food/);
  await expect(page.getByRole("group", { name: "Categories" }).getByRole("button", { name: "Food" })).toHaveAttribute("aria-pressed", "true");
});

test("Play opens Pan's V3 game as a page; pause menu returns home", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Play" }).click();
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB/);
  await gameReady(page);
  await expect(page.locator('[data-tb="uncomfortable"]')).toBeVisible();
  await expect(page.getByText("Head to Stratford Station")).toBeVisible();
  await openPause(page);
  await page.locator('[data-p="home"]').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole("heading", { name: "Your guide to UCL East" })).toBeVisible();
});

test("V3 'Return to guide' opens the Guide", async ({ page }) => {
  await page.goto("/play/?lang=en-GB&play=cafe&preset=calm");
  await gameReady(page);
  await openPause(page);
  await page.locator('[data-p="exit"]').click();
  await expect(page).toHaveURL(/\/guide$/);
  await expect(page.getByRole("heading", { name: "Guide", level: 1 })).toBeVisible();
});

test("V3 safety controls still work: I'm uncomfortable pauses and offers Calm", async ({ page }) => {
  await page.goto("/play/?lang=en-GB&play=route");
  await gameReady(page);
  await page.locator('[data-tb="uncomfortable"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__UCL_EAST_GAME__.state.get().paused)).toBe(true);
  await expect(page.locator("#ui-modal-root")).not.toBeEmpty();
});

test("legacy V3 links and QR codes at the site root forward to the game", async ({ page }) => {
  await page.goto("/?lang=en-GB&play=cafe");
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB&play=cafe/);
  await gameReady(page);
  expect(await page.evaluate(() => (window as any).__UCL_EAST_GAME__.state.get().mode)).toBe("cafe");
  await page.goto("/?scene=station");
  await expect(page).toHaveURL(/\/play\/\?scene=station/);
  await gameReady(page);
  expect(await page.evaluate(() => (window as any).__UCL_EAST_GAME__.state.get().sceneId)).toBe("station");
  // The bare root (Appendix G.1 style, ?lang only) opens the combined app.
  await page.goto("/?lang=en-GB");
  await expect(page.getByRole("heading", { name: "Your guide to UCL East" })).toBeVisible();
});

test("/qr/<code> resolves to places, routes, guide topics and game chapters", async ({ page }) => {
  await page.goto("/qr/marshgate-cafe");
  await expect(page).toHaveURL(/\/place\/marshgate-cafe$/);
  await page.goto("/qr/stratford-marshgate");
  await expect(page).toHaveURL(/\/route\/stratford-marshgate/);
  await page.goto("/qr/matchday");
  await expect(page).toHaveURL(/\/guide\?cat=matchday/);
  await page.goto("/qr/cafe");
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB&play=cafe/);
  await page.goto("/qr/visit-3210");
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB&scene=visit-3210/);
  await page.goto("/qr/not-a-code");
  await expect(page.getByRole("heading", { name: "We couldn't find that code" })).toBeVisible();
});

test("map places and routes link into matching V3 scenes", async ({ page }) => {
  await page.goto("/place/marshgate-cafe");
  await hydrated(page);
  await expect(page.getByRole("link", { name: /Practise this in the game/ })).toHaveAttribute("href", "/play/?lang=en-GB&play=cafe");
  await page.goto("/route/stratford-marshgate");
  await hydrated(page);
  await page.getByRole("link", { name: /Practise this in the game/ }).click();
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB&play=route/);
  await gameReady(page);
  // Old Neuro Nook iframe links now open the game page itself.
  await page.goto("/route/stratford-marshgate?game=1");
  await expect(page).toHaveURL(/\/play\/\?lang=en-GB&play=route/);
});

test("a tip saved in the V3 ending appears in the Community forum", async ({ page }) => {
  await page.goto("/play/?lang=en-GB");
  await gameReady(page);
  await page.evaluate(() => (window as any).__UCL_EAST_GAME__.api.enterEnding());
  await page.locator('[data-ending-tab="community"]').click();
  const forum = page.locator('[data-community-card="forum"]');
  await expect(forum.getByRole("link", { name: /Open Community/ })).toHaveAttribute("href", /\/community$/);
  await expect(forum.getByRole("link", { name: /Open Sensory Map/ })).toHaveAttribute("href", /\/map$/);
  // Save a tip through V3's own local community adapter.
  await page.evaluate(async () => {
    const m = await import("/play/src/community/adapter.js" as string);
    await m.submitTip({ sceneId: "visit-3199", sceneTitle: "Café counter", helpful: "Point at the menu", line: "Staff were patient", lang: "en-GB" });
  });
  await page.goto("/community");
  await hydrated(page);
  await expect(page.getByText("Point at the menu — Staff were patient")).toBeVisible();
  await expect(page.getByText("From Play (V3)").first()).toBeVisible();
  await page.goto("/place/marshgate-cafe");
  await expect(page.getByText("Point at the menu — Staff were patient")).toBeVisible();
});

test("language choice is shared between the app and the game", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("button", { name: "切换到中文" }).click();
  await expect(page.getByRole("heading", { name: "你的 UCL East 指南" })).toBeVisible();
  const play = page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "体验" });
  await expect(play).toHaveAttribute("href", "/play/?lang=zh-CN");
  await play.click();
  await gameReady(page);
  expect(await page.evaluate(() => (window as any).__UCL_EAST_GAME__.state.get().lang)).toBe("zh-CN");
  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "指南", level: 1 })).toBeVisible();
});

test("mobile: no horizontal overflow on any section", async ({ page }) => {
  for (const p of ["/", "/guide", "/map", "/navigate", "/community", "/place/marshgate", "/route/stratford-marshgate", "/credits"]) {
    await page.goto(p);
    await hydrated(page);
    expect(await noHorizontalOverflow(page), p).toBe(true);
  }
});
