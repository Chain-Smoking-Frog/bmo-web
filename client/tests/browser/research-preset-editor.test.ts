import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page, Route } from "playwright-core";
import type { ResearchPresetPut } from "../../apps/web/shared/research";
import type { Finger, TouchPoint } from "./touch";

// The research screen's mind maps at a phone's width, worked by a finger (docs/web.md, 「Research screen」): a preset's
// map edited and saved, and a run's map in its sheet. It drives the console tests/support/browser-console.ts stands
// up, which stands no research unit, so the console's research routes are answered in the page; the suite stands up no
// console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "research-road", password: "fixture-password-4532" };

const NODE_KEYS = ["claims", "figures", "verification", "community", "measurement", "capabilities", "purpose"];
const preset = (name: string) => ({
  name,
  purpose: "what a thing is mapped by",
  updatedAt: 0,
  map: {
    nodes: NODE_KEYS.map((key) => ({ key, ko: `${key} node`, en: `${key} node`, holds: `what ${key} holds`, optional: key === "measurement" })),
    links: [{ from: "verification", to: "claims", label: "checks" }]
  }
});

const ITEM = {
  id: 1, categoryName: "topic-a", name: "item-a", maker: null, address: null, kind: "asked", shape: "manual", asked: true,
  origin: { kind: "asked", source: null, because: null, itemId: null, documentId: null, title: null, shareUrl: null },
  state: "reported", tries: 1, retryAt: null, runId: 7, documentId: null, title: null, shareUrl: null, languages: [], narrations: [],
  fit: false, fitNodes: [], repairItemId: null, error: null, errorAt: null, createdAt: 0, changedAt: 0
};
const RUN = {
  run: {
    runId: 7, key: "search:thorough", query: "what is it", provider: "provider-a", model: "model-a", state: "closed", outcome: "answered",
    startedAt: 0, closesAt: null, finishedAt: null, documentId: null, link: null, error: null, branches: 0
  },
  lines: []
};
const RUN_MAP = {
  subject: "a thing",
  nodes: [
    ...NODE_KEYS.slice(0, 6).map((key) => ({ key, name: `${key} node`, parent: null, required: true, stands: key !== "community" })),
    { key: "a finer point", name: "a finer point", parent: "verification", required: false, stands: true }
  ],
  links: [{ from: "verification", to: "claims", label: "checks" }]
};

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

interface Phone {
  context: BrowserContext;
  page: Page;
  finger: Finger;
  saved: ResearchPresetPut[];
}

async function phone(): Promise<Phone> {
  const context = await browser!.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const saved: ResearchPresetPut[] = [];
  const category = { name: "topic-a", purpose: "", shape: "manual", cadenceMinutes: 60, gatherMinutes: null, provider: null, model: null, instruction: null, calendar: null, preset: null, state: "running", stateAt: null, waitingCount: 0, runningCount: 0, stuckCount: 0 };

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/research/**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (path.endsWith("/api/research/state")) return await route.fulfill({ json: { state: "running", changedAt: null, categories: [category], holds: [] } });
    if (path.endsWith("/api/research/queue")) return await route.fulfill({ json: { items: [ITEM], more: false } });
    if (path.endsWith("/api/research/runs/7")) return await route.fulfill({ json: RUN });
    if (path.endsWith("/api/research/runs/7/map")) return await route.fulfill({ json: RUN_MAP });
    if (path.endsWith("/api/research/presets")) return await route.fulfill({ json: [preset("default"), preset("preset-a")] });
    if (request.method() === "PUT") {
      const body = request.postDataJSON() as ResearchPresetPut;

      saved.push(body);

      return await route.fulfill({ json: { ...body, name: path.split("/").at(-1), updatedAt: 1 } });
    }
    if (request.method() === "DELETE") return await route.fulfill({ status: 409, json: { statusCode: 409, message: wording("research.error.preset_held") } });

    return await route.fulfill({ status: 404, json: {} });
  });

  const page = await context.newPage();

  return { context, page, finger: await fingerOn(page), saved };
}

async function middle(target: Locator): Promise<TouchPoint> {
  const box = (await target.boundingBox())!;

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Whether what a finger lands on at the middle of `target` is the target itself or inside it.
async function reached(target: Locator): Promise<boolean> {
  return await target.evaluate((element, at) => {
    const hit = document.elementFromPoint(at.x, at.y);

    return hit !== null && (element === hit || element.contains(hit));
  }, await middle(target));
}

const sideways = async (target: Locator): Promise<number> => await target.evaluate((element) => element.scrollWidth - element.clientWidth);

describe.skipIf(!origin || !touchReady())("a research's mind map on a phone", () => {
  test("a preset's map is edited by a finger and saved whole", async () => {
    const { context, page, finger, saved } = await phone();

    try {
      const dialog = page.getByRole("dialog").first();
      const card = (key: string): Locator => dialog.locator("[data-map-node]", { hasText: `${key} node` });
      const dot = (key: string): Locator => dialog.getByLabel(wording("research.aria.link_handle", { name: `${key} node` }), { exact: true });
      const save = dialog.getByRole("button", { name: wording("common.action.save"), exact: true });
      const panel = dialog.locator("[data-preset-panel]");
      const links = dialog.locator(".vue-flow__edge-text");
      // The panel saying which two nodes the chosen link runs between.
      const chosen = async (ends: string): Promise<void> => await panel.getByText(ends, { exact: true }).waitFor({ timeout: 10_000 });
      const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
      const open = async (): Promise<void> => {
        await page.getByRole("button", { name: wording("research.aria.edit_preset_named", { name: "preset-a" }), exact: true }).tap();
        await dialog.getByRole("tab", { name: wording("common.label.tab_structure"), exact: true }).tap();
        await card("claims").waitFor({ timeout: 20_000 });
        await dialog.locator("[data-research-map]").scrollIntoViewIfNeeded();
      };

      await page.goto(`${origin}/research?tab=presets`, { waitUntil: "load" });
      await page.getByRole("button", { name: wording("research.aria.edit_preset_named", { name: "preset-a" }), exact: true }).waitFor({ timeout: 30_000 });
      expect(await reached(page.getByRole("button", { name: wording("research.title.preset_add"), exact: true }))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      // Opened and left by Back untouched, it closes, asks nothing and the page stays.
      await open();
      await page.goBack();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await discard.count()).toBe(0);
      expect(new URL(page.url()).search).toBe("?tab=presets");

      await open();
      await page.waitForTimeout(300);
      expect(await sideways(dialog)).toBeLessThanOrEqual(0);
      expect(await save.isDisabled()).toBe(true);

      for (const key of NODE_KEYS) {
        expect(await reached(card(key))).toBe(true);
      }

      // The words on the map are drawn no smaller than twelve pixels, and a card stands clear of every other.
      const drawn = await dialog.locator("[data-map-node]").evaluateAll((cards) => cards.map((one) => {
        const box = one.getBoundingClientRect();

        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, size: (parseFloat(getComputedStyle(one).fontSize) * box.width) / (one as HTMLElement).offsetWidth };
      }));

      expect(Math.min(...drawn.map((one) => one.size))).toBeGreaterThanOrEqual(12);
      expect(drawn.some((one, at) => drawn.slice(at + 1).some((other) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom))).toBe(false);

      // A card added is brought into the map's view, and writing in its fields leaves the view where it is.
      const added = dialog.locator("[data-map-node]").nth(NODE_KEYS.length);
      const within = async (): Promise<boolean> => await added.evaluate((element) => {
        const card = element.getBoundingClientRect();
        const frame = element.closest("[data-research-map]")!.getBoundingClientRect();

        return card.top >= frame.top && card.bottom <= frame.bottom && card.left >= frame.left && card.right <= frame.right;
      });

      await dialog.locator("[data-node-add]").tap();
      await page.waitForFunction((count) => document.querySelectorAll("[role=dialog] [data-map-node]").length === count, NODE_KEYS.length + 1);
      await page.waitForTimeout(300);
      expect(await within()).toBe(true);

      const stood = await middle(dialog.locator("[data-map-subject]"));

      await panel.getByLabel(wording("research.label.node_ko"), { exact: true }).fill("one more node");
      await page.waitForTimeout(300);
      await dialog.locator("[data-research-map]").scrollIntoViewIfNeeded();
      expect((await middle(dialog.locator("[data-map-subject]"))).x).toBeCloseTo(stood.x, 0);
      await panel.getByRole("button", { name: wording("common.action.delete"), exact: true }).tap();
      await added.waitFor({ state: "detached", timeout: 10_000 });

      // Changed and changed back, it closes asking nothing; opened again, the map is fitted afresh.
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await discard.count()).toBe(0);
      await open();
      await page.waitForTimeout(300);

      // Dragged, a card moves with the finger.
      const before = await middle(card("community"));

      // The card sets off from the first move the browser hands on, a finger's slop in.
      await finger.swipe(before, { x: before.x - 60, y: before.y - 30 });
      await page.waitForTimeout(200);

      const after = await middle(card("community"));

      expect(before.x - after.x).toBeGreaterThan(30);
      expect(await save.isDisabled()).toBe(false);

      // A link drawn by dragging from a card's mark to another card, and one by pressing the mark, then the card.
      expect(await reached(dot("purpose"))).toBe(true);
      await finger.swipe(await middle(dot("purpose")), await middle(card("claims")));
      await chosen("purpose node → claims node");
      // The browser makes no click of a press sent the instant a drag ends, which no hand does.
      await page.waitForTimeout(300);

      await dialog.locator("[data-research-map]").scrollIntoViewIfNeeded();
      await finger.tap(await middle(dot("capabilities")));
      await dialog.locator("[data-research-map].linking").waitFor({ timeout: 10_000 });
      await finger.tap(await middle(card("figures")));
      await chosen("capabilities node → figures node");
      await panel.getByLabel(wording("research.label.link_label"), { exact: true }).fill("feeds");
      await dialog.locator("[data-research-map]").scrollIntoViewIfNeeded();
      expect(await links.filter({ hasText: "feeds" }).count()).toBe(1);

      // A card pressed shows its fields, brought into view; a link is chosen by its label.
      await finger.tap(await middle(card("claims")));

      const name = panel.getByLabel(wording("research.label.node_ko"), { exact: true });

      await name.waitFor({ timeout: 10_000 });
      await page.waitForTimeout(200);
      expect(await panel.evaluate((element) => element.getBoundingClientRect().top < window.innerHeight)).toBe(true);
      await name.fill("claims renamed");

      await dialog.locator("[data-research-map]").scrollIntoViewIfNeeded();
      // A link's label steps its ground under a pointer and while it is pressed.
      const ground = async () => await links.filter({ hasText: "checks" }).evaluate((text) => getComputedStyle(text.parentElement!.querySelector(".vue-flow__edge-textbg")!).fill);
      const rest = await ground();
      const label = await middle(links.filter({ hasText: "checks" }));

      await page.mouse.move(label.x, label.y);
      expect(await ground()).not.toBe(rest);
      await page.mouse.move(0, 0);
      expect(await ground()).toBe(rest);

      await finger.tap(await middle(links.filter({ hasText: "checks" })));
      await panel.getByLabel(wording("research.label.link_label"), { exact: true }).waitFor({ timeout: 10_000 });
      expect(await panel.innerText()).toContain("verification node → claims renamed");

      // A link is drawn dashed and the chosen one thicker; what a node hangs under is a solid line.
      const drawnAs = async (selector: string) => await dialog.locator(selector).first().evaluate((path) => ({ dashed: getComputedStyle(path).strokeDasharray !== "none", width: getComputedStyle(path).strokeWidth }));

      expect(await drawnAs("path.map-link.map-chosen")).toEqual({ dashed: true, width: "2.5px" });
      expect(await drawnAs("path.vue-flow__edge-path:not(.map-link)")).toEqual({ dashed: false, width: "1.5px" });

      // Changed, leaving asks first, and staying keeps every change.
      await page.keyboard.press("Escape");
      await discard.waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await discard.waitFor({ state: "hidden", timeout: 10_000 });

      expect(await reached(save)).toBe(true);
      await save.tap();
      await dialog.waitFor({ state: "hidden", timeout: 10_000 });
      expect(saved).toHaveLength(1);

      const map = saved[0]!.map;

      expect(map.nodes.map((node) => node.key)).toEqual(NODE_KEYS);
      expect(map.nodes[0]!.ko).toBe("claims renamed");
      expect(map.nodes.every((node) => Number.isInteger(node.x) && Number.isInteger(node.y))).toBe(true);
      expect(map.links).toEqual([
        { from: "verification", to: "claims", label: "checks" },
        { from: "purpose", to: "claims", label: "" },
        { from: "capabilities", to: "figures", label: "feeds" }
      ]);

      // The default is held by the unit, whose sentence is said.
      await page.getByRole("button", { name: wording("research.aria.delete_preset_named", { name: "default" }), exact: true }).tap();
      await page.getByRole("button", { name: wording("common.action.delete"), exact: true }).tap();
      await page.getByText(wording("research.error.preset_held")).first().waitFor({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  }, 180_000);

  test("a run's map stands in its sheet, what it lacks marked, and moves under a finger", async () => {
    const { context, page, finger } = await phone();

    try {
      const sheet = page.getByRole("dialog");
      const card = (name: string): Locator => sheet.locator("[data-map-node]", { hasText: name });

      await page.goto(`${origin}/research`, { waitUntil: "load" });
      await page.getByRole("button", { name: wording("research.aria.open_run_named", { name: "item-a" }), exact: true }).tap();
      await card("a finer point").waitFor({ timeout: 30_000 });
      await sheet.locator("[data-research-map]").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);

      expect(await sideways(sheet)).toBeLessThanOrEqual(0);
      expect((await sheet.locator("[data-map-subject]").innerText()).trim()).toBe("a thing");
      expect(await card("community node").innerText()).toContain(wording("research.label.node_missing"));
      expect(await card("claims node").innerText()).not.toContain(wording("research.label.node_missing"));
      expect(await sheet.locator(".vue-flow__edge-text").textContent()).toBe("checks");

      const subject = sheet.locator("[data-map-subject]");
      const before = await middle(subject);
      const frame = (await sheet.locator("[data-research-map]").boundingBox())!;
      const corner = { x: frame.x + 30, y: frame.y + frame.height - 30 };

      await finger.swipe(corner, { x: corner.x + 60, y: corner.y - 40 });
      await page.waitForTimeout(200);
      expect((await middle(subject)).x - before.x).toBeGreaterThan(30);
    } finally {
      await context.close();
    }
  }, 120_000);
});
