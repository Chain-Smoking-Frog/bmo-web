import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";
import { placeOf, withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ItemPlace, TodoBoard, TodoItem } from "../../apps/web/shared/types";

// Where the TODO panel stands what waits (docs/web.md, the TODO panel's section): the waiting tab holds every wait that
// starts by itself, each told apart by its chip — an item waiting on an earlier one, a hold somebody else set, a
// deployment — and the held tab holds only what the owner set aside. The tabs stand in the order work takes them with
// no tab of its own for the deployment wait, and the counts on the queue and the held tabs say the same. It works the
// console that tests/support/browser-console.ts stands up at a desk's width and a phone's, serving the board through
// the page's own routes; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "todo-queue-chips", password: "fixture-password-5185" };
const NOW = Math.floor(Date.now() / 1000);

const FOLLOW = 518_501; // waits for an earlier item that has not ended
const CHECK = 518_502; // held by somebody who is not the owner
const DEPLOY = 518_503; // waits for its commit's deployment
const PLAIN = 518_504; // waits in the queue, nothing else
const OWNER = 518_505; // set aside by the owner
const RUNNING = 518_506; // a job is at work on it
const DEPLOYING = 518_507; // its change is being deployed

const WIDTHS = [
  { width: 1_280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

const COMMIT = "0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f";

function item(id: number, place: ItemPlace, held: TodoItem["heldKind"] | "owner" = null): TodoItem {
  const isHeld = place.state === "held";

  return withPlace({
    id,
    title: `item-title-${id}`,
    instruction: "item-instruction",
    goal: null,
    background: null,
    conversation: [],
    requester: "Owner",
    requesterId: 42,
    chatId: 42,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: false,
    place,
    worker: null,
    priority: id,
    position: 0,
    status: isHeld ? "held" : "open",
    dropReason: null,
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
    rejections: 0,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: isHeld ? NOW - 60 : null,
    heldReason: isHeld ? "kept-for-the-test" : null,
    heldKind: held === "owner" ? null : held,
    noticesOff: null,
    mergedInto: null,
    mergedAt: null,
    mergedIntoTitle: null,
    mergedFrom: [],
    attempts: 0,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 120,
    doneAt: null
  });
}

const WAITING = [
  item(FOLLOW, placeOf(FOLLOW, "held"), "follow"),
  item(CHECK, placeOf(CHECK, "held"), "check"),
  item(DEPLOY, placeOf(DEPLOY, "awaiting-deploy", { repository: "repo-a", commit: COMMIT, waitingCommits: [{ repository: "repo-a", commit: COMMIT }] })),
  item(PLAIN, placeOf(PLAIN, "waiting"))
];
const QUEUE = [
  item(RUNNING, placeOf(RUNNING, "working")),
  ...WAITING,
  item(DEPLOYING, placeOf(DEPLOYING, "deploying", { repository: "repo-a", commit: COMMIT, waitingCommits: [{ repository: "repo-a", commit: COMMIT }] }))
];
const HELD = [item(OWNER, placeOf(OWNER, "held"), "owner")];

const words = {
  follow: () => wording("todo.label.held_follow"),
  check: () => wording("todo.label.held_check"),
  deploy: () => wording("todo.label.state_awaiting_deploy"),
  waiting: () => wording("todo.label.state_waiting"),
  owner: () => wording("todo.label.held_plain")
};

// The tabs in the order work takes them, by the word each wears.
const TAB_ORDER = () => [
  wording("common.label.all"),
  wording("todo.label.state_awaiting_approval"),
  wording("todo.label.state_waiting"),
  wording("todo.label.state_working"),
  wording("todo.label.state_deploying"),
  wording("todo.label.state_held"),
  wording("todo.label.state_merged"),
  wording("todo.label.state_dropped"),
  wording("todo.label.state_done")
];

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

async function open(width: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: width.width, height: width.height },
    isMobile: width.phone,
    hasTouch: width.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: {
        ...board,
        queue: QUEUE,
        held: HELD,
        pending: [],
        merged: [],
        done: [],
        dropped: [],
        standing: { queue: QUEUE.length, running: 1, deploy: 2, deploying: 1, pending: 0, held: HELD.length, merged: 0 }
      }
    });
  });

  return context;
}

// The panel open and settled: beside the page on a desk, behind the title bar's button on a phone.
async function shown(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });

  const row = page.locator(`[data-todo-id="${PLAIN}"]:visible`).first();
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await row.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await row.isVisible())) {
    await opener.click();
    await row.waitFor({ timeout: 10_000 });
  }

  await settled(page);

  return page;
}

// Nothing on the panel is still moving, so a read row is a row at rest.
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(
    () => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 10_000 }
  );
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The tab of that word, whose name carries its count after it: the word ends where a letter does not follow, so the
// queue's tab is not found by the shorter word it begins with.
function tabOf(page: Page, label: string) {
  return page.getByRole("tab", { name: new RegExp(`^${escaped(label)}(?![\\p{L}])`, "u") }).filter({ visible: true }).first();
}

const rowOf = (page: Page, id: number) => page.locator(`[data-todo-id="${id}"]:visible`).first();

// The row's words once it has drawn any: the browser draws a row a panel has only just slid in a moment after it stands.
async function textOf(page: Page, id: number): Promise<string> {
  await page.waitForFunction(
    (todo) => {
      const shown = [...document.querySelectorAll<HTMLElement>(`[data-todo-id="${todo}"]`)].find((one) => one.getBoundingClientRect().width > 0);

      return shown !== undefined && shown.innerText.trim() !== "";
    },
    id,
    { timeout: 10_000 }
  );

  return await rowOf(page, id).innerText();
}

async function standing(page: Page, id: number): Promise<boolean> {
  return await rowOf(page, id).isVisible().catch(() => false);
}

describe.skipIf(!origin || !touchReady())("what waits stands in the queue under its chip, and only the owner's hold stands held", () => {
  for (const width of WIDTHS) {
    test(`the tabs stand in work's order with no tab of their own for a deployment wait, ${width.width}px wide`, async () => {
      const context = await open(width);

      try {
        const page = await shown(context);
        const tabs = page.locator('[role="tablist"]:visible').filter({ has: tabOf(page, wording("todo.label.state_waiting")) }).first();

        await tabs.waitFor({ timeout: 10_000 });

        const names = (await tabs.getByRole("tab").allInnerTexts()).map((text) => text.replace(/\s*\d+\s*$/, "").trim());

        expect(names).toEqual(TAB_ORDER());
        expect(names).not.toContain(words.deploy());

        // The waiting count and the held count stand on their tabs: four waits, one hold the owner set.
        const count = async (label: string): Promise<string> => (await tabOf(page, label).innerText()).replace(/\D/g, "");

        expect(await count(wording("todo.label.state_waiting"))).toBe(String(WAITING.length));
        expect(await count(wording("todo.label.state_held"))).toBe(String(HELD.length));
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the queue tab stands each wait under its chip and leaves the owner's hold out, ${width.width}px wide`, async () => {
      const context = await open(width);

      try {
        const page = await shown(context);

        await tabOf(page, wording("todo.label.state_waiting")).click();
        await rowOf(page, FOLLOW).waitFor({ timeout: 10_000 });
        await settled(page);

        const text = (id: number): Promise<string> => textOf(page, id);

        expect(await text(FOLLOW)).toContain(words.follow());
        expect(await text(CHECK)).toContain(words.check());
        expect(await text(DEPLOY)).toContain(words.deploy());
        expect(await text(PLAIN)).toContain(words.waiting());

        // No chip says another's word, and no hold the owner set stands among the waits.
        expect(await text(FOLLOW)).not.toContain(words.check());
        expect(await text(CHECK)).not.toContain(words.follow());
        expect(await text(PLAIN)).not.toContain(words.follow());
        expect(await text(PLAIN)).not.toContain(words.check());
        expect(await standing(page, OWNER)).toBe(false);

        // Each chip is whole on the screen, and nothing runs the page sideways.
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        expect(wide).toBeLessThanOrEqual(0);

        for (const id of [FOLLOW, CHECK, DEPLOY]) {
          const box = await rowOf(page, id).boundingBox();

          expect(box).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(width.width + 1);
        }
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the whole list stands the tabs' own sections, in their order, under their names, ${width.width}px wide`, async () => {
      const context = await open(width);

      try {
        const page = await shown(context);
        const sectionsOf = async (): Promise<[string, number[]][]> =>
          await page.locator("section:visible").evaluateAll((sections) =>
            sections
              .filter((one) => one.querySelector(":scope > p") !== null)
              .map((one): [string, number[]] => [
                one.querySelector(":scope > p")!.textContent!.trim(),
                [...one.querySelectorAll<HTMLElement>("[data-todo-id]")].map((row) => Number(row.dataset.todoId))
              ])
          );

        await tabOf(page, wording("common.label.all")).click();
        await rowOf(page, RUNNING).waitFor({ timeout: 10_000 });
        await settled(page);

        const whole = await sectionsOf();

        expect(whole.map(([title]) => title)).toEqual(TAB_ORDER().slice(1));

        const tabs: [string, number[]][] = [
          [wording("todo.label.state_waiting"), WAITING.map((one) => one.id)],
          [wording("todo.label.state_working"), [RUNNING]],
          [wording("todo.label.state_deploying"), [DEPLOYING]],
          [wording("todo.label.state_held"), [OWNER]]
        ];

        for (const [label, ids] of tabs) {
          expect(whole.find(([title]) => title === label)?.[1].sort()).toEqual([...ids].sort());

          await tabOf(page, label).click();
          await rowOf(page, ids[0]!).waitFor({ timeout: 10_000 });
          await settled(page);

          // The tab slides its list in over the one it replaces, so the sections are read once only the new one stands.
          await page.waitForFunction(
            (title) => {
              const titled = [...document.querySelectorAll("section")].filter((one) => one.getBoundingClientRect().width > 0 && one.querySelector(":scope > p") !== null);

              return titled.length === 1 && titled[0]!.querySelector(":scope > p")!.textContent!.trim() === title;
            },
            label,
            { timeout: 10_000 }
          );

          const own = await sectionsOf();

          expect(own[0]![1].sort()).toEqual([...ids].sort());
          await tabOf(page, wording("common.label.all")).click();
          await rowOf(page, RUNNING).waitFor({ timeout: 10_000 });
        }
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the held tab stands the owner's hold alone, ${width.width}px wide`, async () => {
      const context = await open(width);

      try {
        const page = await shown(context);

        await tabOf(page, wording("todo.label.state_held")).click();
        // The owner's row stands under every tab that lists it too, so the held tab is chosen once the waits are gone.
        for (const id of [FOLLOW, CHECK, DEPLOY, PLAIN]) await rowOf(page, id).waitFor({ state: "hidden", timeout: 10_000 });

        await rowOf(page, OWNER).waitFor({ timeout: 10_000 });
        await settled(page);

        expect(await textOf(page, OWNER)).toContain(words.owner());

        for (const id of [FOLLOW, CHECK, DEPLOY, PLAIN]) expect(await standing(page, id)).toBe(false);

        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

        expect(wide).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
