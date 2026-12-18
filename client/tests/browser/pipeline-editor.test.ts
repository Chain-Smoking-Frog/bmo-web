import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import ahasDev from "../fixtures/app/domain/ahas-dev-pipeline.json";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page, Route } from "playwright-core";
import type { PipelineDefinition } from "../../apps/web/shared/agency";
import type { Finger, TouchPoint } from "./touch";

// The pipeline screen's node graph at a phone's width, worked by a finger (docs/web.md, 「Pipeline screen」): the
// default pipeline opened, a node added from the palette, wires drawn by pressing two ports, one chosen and given its
// most and deleted, a fork drawn into a join, and a save the agency refuses marking the node it names. It drives the
// console tests/support/browser-console.ts stands up, which stands no job service, so the console's pipeline routes are
// answered in the page; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "pipeline-editor", password: "fixture-password-5388" };

const NAME = "AHAS Dev";
const record = (version: number) => ({
  name: NAME,
  version,
  default: true,
  versions: [{ version: 1, writtenBy: "tester", writtenAt: 0 }, ...(version > 1 ? [{ version, writtenBy: "tester", writtenAt: 1 }] : [])],
  ...(ahasDev as PipelineDefinition)
});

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

interface Session {
  context: BrowserContext;
  page: Page;
  saved: PipelineDefinition[];
}

interface Phone extends Session {
  finger: Finger;
}

// A signed-in context at the given viewport with the pipeline routes answered in the page. `refuse` is
// what the first save is answered with: the node the agency's sentence names.
async function session(viewport: { width: number; height: number }, touch: boolean, refuse: string | null): Promise<Session> {
  const context = await browser!.newContext({ viewport, isMobile: touch, hasTouch: touch, reducedMotion: "reduce" });
  const at = cookie.indexOf("=");
  const saved: PipelineDefinition[] = [];
  let refused = refuse === null;

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route("**/api/tab-states/pipeline-layouts", async (route: Route) => await route.fulfill({ json: { state: {} } }));
  await context.route("**/api/pipeline-choices", async (route: Route) =>
    await route.fulfill({ json: { roles: [{ name: "scout", label: "scout" }, { name: "coder", label: "coder" }, { name: "verifier", label: "verifier" }], agents: [] } })
  );
  await context.route("**/api/pipelines**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (request.method() === "PUT") {
      saved.push(request.postDataJSON() as PipelineDefinition);

      if (!refused) {
        refused = true;

        return await route.fulfill({ status: 400, json: { statusCode: 400, message: wording("pipelines.error.invalid"), data: { code: "pipeline-invalid", nodes: [refuse], edges: [] } } });
      }

      return await route.fulfill({ json: { ...record(2), ...saved.at(-1) } });
    }

    if (path.endsWith("/api/pipelines")) return await route.fulfill({ json: { default: NAME, pipelines: [{ name: NAME, version: 1, default: true, writtenBy: "tester", writtenAt: 0 }] } });

    return await route.fulfill({ json: record(1) });
  });

  const page = await context.newPage();

  return { context, page, saved };
}

async function phone(refuse: string | null): Promise<Phone> {
  const { context, page, saved } = await session({ width: 360, height: 780 }, true, refuse);

  return { context, page, saved, finger: await fingerOn(page) };
}

async function middle(target: Locator): Promise<TouchPoint> {
  const box = (await target.boundingBox())!;

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

describe.skipIf(!origin || !touchReady())("a pipeline's node graph on a phone", () => {
  test("the default pipeline is opened, a node added, wired, a wire given its most and deleted, and a fork drawn into a join", async () => {
    const { context, page, finger, saved } = await phone(null);

    try {
      const node = (key: string): Locator => page.locator(`[data-pipeline-node="${key}"]`);
      const card = (key: string): Locator => node(key).locator("[data-pipeline-card]");
      const out = (key: string, port: string): Locator => node(key).locator(`[data-pipeline-port-out="${port}"]`);
      const into = (key: string): Locator => node(key).locator("[data-pipeline-port-in]");
      const wires = page.locator(".pipeline-canvas .vue-flow__edge");
      const drawer = page.getByRole("dialog");
      const save = page.locator("[data-pipeline-save]");

      await page.goto(`${origin}/pipelines`, { waitUntil: "load" });
      await node("verification").waitFor({ timeout: 60_000 });
      await page.waitForTimeout(500);

      // The nine wires of the default pipeline are drawn, and the page is no wider than the screen.
      expect(await wires.count()).toBe(9);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(await save.isDisabled()).toBe(true);
      expect(await page.locator("[data-pipeline-version]").isVisible()).toBe(true);

      // The palette opens as a drawer, a node pressed is added in the middle of the view and the drawer closes.
      await page.locator("[data-pipeline-palette-open]").tap();
      await page.locator('[data-palette-kind="instruction"]').tap();
      await node("instruction").waitFor({ timeout: 10_000 });
      await drawer.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await save.isDisabled()).toBe(false);

      // Dragged by a finger, it moves, and clears the card it was set down on.
      const before = await middle(card("instruction"));

      await finger.swipe(before, { x: before.x, y: before.y + 140 });
      await page.waitForTimeout(200);
      expect((await middle(card("instruction"))).y - before.y).toBeGreaterThan(60);

      // Wired by pressing the output port, then the input port.
      const wire = async (from: Locator, to: Locator): Promise<void> => {
        await finger.tap(await middle(from));
        await page.locator(".pipeline-canvas.linking").waitFor({ timeout: 10_000 });
        await finger.tap(await middle(to));
        await page.locator(".pipeline-canvas.linking").waitFor({ state: "detached", timeout: 10_000 });
      };
      const count = async (wanted: number): Promise<void> => {
        await page.waitForFunction((n) => document.querySelectorAll(".pipeline-canvas .vue-flow__edge").length === n, wanted, { timeout: 10_000 });
      };

      await wire(out("investigation", "always"), into("instruction"));
      await count(10);

      // A wire is chosen by pressing its words, its panel opens as a drawer, and the most of a fail wire is written there.
      const label = page.locator(".vue-flow__edge[data-id='investigation-review>fail>investigation'] .vue-flow__edge-text");

      await finger.tap(await middle(label));
      await drawer.locator("[data-pipeline-edge-panel]").waitFor({ timeout: 10_000 });
      await drawer.locator("[data-edge-max] input, input[data-edge-max]").first().fill("4");
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden", timeout: 10_000 });
      expect(await page.locator(".vue-flow__edge-text", { hasText: wording("pipelines.label.wire_max", { when: wording("pipelines.label.port_send_back"), max: 4 }) }).count()).toBe(1);

      // The wire just drawn has no words, so it is chosen by pressing the curve, and deleted by its panel.
      const drawn = page.locator(".vue-flow__edge[data-id='investigation>always>instruction'] .vue-flow__edge-interaction");

      await finger.tap(await middle(drawn));
      await drawer.locator("[data-edge-delete]").tap();
      await count(9);
      await drawer.waitFor({ state: "hidden", timeout: 10_000 });

      // A fork into a join: the first node leads to the new node and to the join, and the new node leads into the join.
      await page.locator("[data-pipeline-palette-open]").tap();
      await page.locator('[data-palette-kind="join"]').tap();
      await node("join").waitFor({ timeout: 10_000 });
      await drawer.waitFor({ state: "hidden", timeout: 10_000 });

      const joined = await middle(card("join"));

      await finger.swipe(joined, { x: joined.x - 20, y: joined.y - 160 });
      await page.waitForTimeout(200);

      await wire(out("investigation", "always"), into("instruction"));
      await wire(out("investigation", "always"), into("join"));
      await wire(out("instruction", "always"), into("join"));
      await count(12);

      await save.tap();
      await page.waitForFunction(() => document.querySelector("[data-pipeline-save]")?.hasAttribute("disabled"), undefined, { timeout: 15_000 });
      expect(saved).toHaveLength(1);

      const written = saved[0]!;
      const from = (key: string) => written.edge.filter((edge) => edge.from === key).map((edge) => `${edge.when}>${edge.to}`).sort();

      expect(written.node.map((one) => one.key)).toEqual([...(ahasDev as PipelineDefinition).node.map((one) => one.key), "instruction", "join"]);
      expect(from("investigation")).toEqual(["always>instruction", "always>investigation-review", "always>join"]);
      expect(from("instruction")).toEqual(["always>join"]);
      expect(written.edge.find((edge) => edge.from === "investigation-review" && edge.to === "investigation")?.max).toBe(4);
      expect(written.edge).toHaveLength(12);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("a save the agency refuses marks the node its sentence names", async () => {
    const { context, page, finger } = await phone("implementation");

    try {
      const node = (key: string): Locator => page.locator(`[data-pipeline-node="${key}"]`);

      await page.goto(`${origin}/pipelines`, { waitUntil: "load" });
      await node("implementation").waitFor({ timeout: 60_000 });
      await page.waitForTimeout(500);

      await page.locator("[data-pipeline-palette-open]").tap();
      await page.locator('[data-palette-kind="instruction"]').tap();
      await node("instruction").waitFor({ timeout: 10_000 });
      await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });
      expect(await page.locator("[data-fault]").count()).toBe(0);

      await page.locator("[data-pipeline-save]").tap();
      await page.locator("[data-pipeline-refusal]").waitFor({ timeout: 15_000 });

      expect((await page.locator("[data-pipeline-refusal]").innerText()).trim()).toBe(wording("pipelines.error.invalid"));
      expect(await page.locator("[data-pipeline-node][data-fault]").evaluateAll((all) => all.map((one) => one.getAttribute("data-pipeline-node")))).toEqual(["implementation"]);
      expect(await node("implementation").locator("[data-pipeline-fault]").isVisible()).toBe(true);

      // Changing the draft again takes the marks off, since they were about what was sent.
      await finger.tap(await middle(node("instruction").locator("[data-pipeline-card]")));
      await page.getByRole("dialog").locator("[data-node-delete]").tap();
      await page.locator("[data-pipeline-refusal]").waitFor({ state: "hidden", timeout: 10_000 });
      expect(await page.locator("[data-pipeline-node][data-fault]").count()).toBe(0);
    } finally {
      await context.close();
    }
  }, 120_000);
});

describe.skipIf(!origin || !touchReady())("the pipeline list's search on a desk", () => {
  test("stands as a button where the list's column leaves no room for a box, and drops the field open when pressed", async () => {
    const { context, page } = await session({ width: 1280, height: 800 }, false, null);

    try {
      await page.goto(`${origin}/pipelines`, { waitUntil: "load" });
      await page.locator("[data-choice-sidebar-list]").first().waitFor({ timeout: 60_000 });

      const searchName = wording("common.aria.search_named", { name: wording("pipelines.title.list") });
      const button = page.locator(`[data-choice-sidebar-list] button[aria-label="${searchName}"]`);

      // The list's column is narrower than a search box needs, so the search stands as the layer's button.
      await button.waitFor({ timeout: 20_000 });
      expect(await page.locator("[data-choice-sidebar-list] input").count()).toBe(0);

      await button.click();

      // The field drops open below the button and takes the focus, at a comfortable width.
      await page.waitForFunction((name: string) => document.activeElement?.getAttribute("aria-label") === name, searchName, { timeout: 20_000 });
      const box = await page.locator("[data-choice-sidebar-search]").boundingBox();

      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(240);

      await page.keyboard.press("Escape");
    } finally {
      await context.close();
    }
  }, 120_000);
});
