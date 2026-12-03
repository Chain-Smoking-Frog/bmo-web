import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { BROWSER_HOOK_MS, centreOf, fingerOn, touchReady } from "./touch";
import { shot } from "./shot";
import { wording } from "../../apps/web/shared/wording";
import { waitingMoment } from "../../apps/web/app/domain/todos";
import { withPlace } from "../support/item-place";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { ItemPlace, ItemWait, TodoBoard, TodoItem, WaitedItem } from "../../apps/web/shared/types";

// What the short waiting words on a TODO row stand for, read over them in the console's one shared tooltip
// (docs/web.md, the TODO panel's section and 「Tooltips」): the parts of the condition the item waits on, the note the
// orderer left and since when the reason has held, while the row's face keeps its short words and says the condition
// once. The words take a focus stop of their own, nothing else on that line being pressed, so a keyboard reaches
// them; a finger rests on them, the row being one a finger taps to open. A reason whose phrase is the whole of what
// is known carries no tooltip at all.
//
// It drives the console tests/support/browser-console.ts stands up, serving its board and the queue's standing
// through the page's own routes, at a desk's width and at a phone's. The suite stands up no console, so there it
// skips.

// The app configuration bmo-ui reads its zone and its date words from, as the console sets it (nuxt.config.ts), which
// a file that only drives a page does not bring with it — and this one reads the console's own moment writer to know
// what the screen should say.
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

const origin = process.env.BMO_CONSOLE_TEST_URL;
// Where a picture of the tooltip standing is kept, for the owner to look at; nothing is read back from it, since the
// checks below are read off the screen as values.
const shots = process.env.BMO_STANDING_TIP_SHOTS?.trim() ?? "";
const ACCOUNT = { name: "todo-standing-tip", password: "fixture-password-4712" };

const CONDITIONED = 4712; // waits on another item, a seat and a moment
const NAMED = 4713; // the item its condition names
const LIMITED = 4714; // waits because the model's server holds every run it serves, with no condition of its own
const SILENT = 4715; // a reason the standing gives no moment for
const NOW = Math.floor(Date.now() / 1000);
const MOMENT = 1_800_000_000_000; // a moment of the future, so the condition has plainly not come
const HELD_SINCE = (NOW - 600) * 1_000; // the agency keeps the moment a reason began to hold in milliseconds
const WIDTHS = [
  { width: 1_280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
// What a box's edge may stand off a whole pixel where the layout lands between two.
const SUBPIXEL = 0.5;

const NOTE = "the door is fixed before the release is cut";
const NAMED_TITLE = "fix the door";
// The waiting row's own title, which is what a press of the row is taken by.
const TITLED = `item-title-${CONDITIONED}`;

function place(id: number, wait: ItemWait | null): ItemPlace {
  return {
    item: id,
    state: "waiting",
    job: null,
    stage: null,
    stages: null,
    liveStage: null,
    reviewWaits: null,
    repository: null,
    commit: null,
    waitingCommits: [],
    wait,
    heldBy: null,
    at: null
  };
}

// The condition as the agency answers it: an item's end, a seat freeing and a moment, none of them come.
const CONDITION: ItemWait = {
  named: `#${NAMED},@coder-02,${MOMENT}`,
  reason: NOTE,
  parts: [
    { kind: "item-end", item: NAMED, seat: null, at: null, raw: `#${NAMED}`, come: false },
    { kind: "seat", item: null, seat: "coder-02", at: null, raw: "@coder-02", come: false },
    { kind: "moment", item: null, seat: null, at: MOMENT, raw: `${MOMENT}`, come: false }
  ]
};

const READ: WaitedItem[] = [{ item: NAMED, title: NAMED_TITLE, state: "working" }];

function row(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id,
    title: `item-title-${id}`,
    instruction: "Do the thing.",
    goal: null,
    background: null,
    conversation: [],
    requester: "requester-a",
    requesterId: null,
    chatId: null,
    approved: true,
    awaitingApproval: false,
    recommended: false,
    done: false,
    running: false,
    liveState: null,
    worker: null,
    priority: id - CONDITIONED + 1,
    position: id - CONDITIONED,
    status: "open",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
    rejections: 0,
    dropReason: null,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: null,
    heldReason: null,
    heldKind: null,
    noticesOff: null,
    mergedInto: null,
    mergedAt: null,
    mergedIntoTitle: null,
    mergedFrom: [],
    attempts: 0,
    progress: null,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    closing: null,
    deployHeld: false,
    holdPending: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: NOW - 4_000,
    doneAt: null,
    ...over
  });
}

// Why each row does not start, as the agency's queue standing kept it.
const STANDING = {
  readAt: NOW * 1_000,
  items: {
    [CONDITIONED]: { code: "seat-wait", source: "orderer", since: HELD_SINCE },
    [LIMITED]: { code: "server-concurrency", source: "system", since: HELD_SINCE },
    [SILENT]: { code: "agents_busy", source: "system", since: 0 }
  },
  agents: {}
};

// The words of the condition, as the console puts them: the item the wait names with its title and the state its own
// row wears, the seat, the moment in the reader's own form, and since when the reason has held.
const parts = {
  item: `${wording("todo.label.wait_ref_state", { id: NAMED, title: NAMED_TITLE, state: wording("todo.label.state_working") })} ${wording("todo.label.wait_form_end")}`,
  seat: wording("todo.label.wait_form_seat", { seat: "coder-02" }),
  moment: wording("todo.label.wait_form_moment", { at: waitingMoment(MOMENT) }),
  note: wording("todo.label.wait_note"),
  since: wording("todo.label.standing_since", { since: waitingMoment(HELD_SINCE) }),
  short: wording("todo.label.standing_wait"),
  limit: wording("todo.label.standing_server")
};

// The tooltip's lines as the screen drew them, top to bottom. The library lays the words it hands a screen reader
// into the same box behind a clip, and counts the lines it was given rather than the lines it drew, so those are
// asked for by what is actually seen: a leaf of the box with no clip over it.
async function tipLines(tip: Locator): Promise<string[]> {
  return await tip.evaluate((node) =>
    [...node.querySelectorAll<HTMLElement>("span")]
      .filter((one) => one.childElementCount === 0 && !getComputedStyle(one).clipPath.includes("inset(50%)"))
      .map((one) => one.innerText.trim())
      .filter((one) => one !== "")
  );
}

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  if (shots !== "") mkdirSync(shots, { recursive: true });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function stood(viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

  // The board's rows carry each waiting item's condition and the items it names, read once for the whole board, and
  // the standing gives each row its reason.
  await context.route(/\/api\/todos(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    const board = (await (await route.fetch()).json()) as TodoBoard;

    await route.fulfill({
      json: {
        ...board,
        queue: [
          row(CONDITIONED, { place: place(CONDITIONED, CONDITION), waitingOn: READ }),
          row(LIMITED, { place: place(LIMITED, null) }),
          row(SILENT, { place: place(SILENT, null) })
        ],
        pending: [],
        held: [],
        merged: []
      }
    });
  });
  await context.route(/\/api\/queue-standing(\?|$)/, (route) => route.fulfill({ json: STANDING }));
  // The row pressed open answers as the board's row does, condition and all, so the window and the tooltip are read
  // off one item.
  await context.route(/\/api\/todos\/\d+($|\?)/, (route) =>
    route.fulfill({ json: row(CONDITIONED, { place: place(CONDITIONED, CONDITION), waitingOn: READ }) })
  );

  return context;
}

// The panel stood open with its three waiting rows settled: on a desk beside the page, on a phone behind the title
// bar's button.
async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });

  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });

  const waiting = page.locator(`[data-todo-id="${CONDITIONED}"]:visible`).first();
  const opener = page.getByRole("button", { name: wording("todo.action.open_todo") });

  await waiting.or(opener).first().waitFor({ timeout: 30_000 });

  if (!(await waiting.isVisible())) {
    await opener.click();
    await waiting.waitFor({ timeout: 10_000 });
  }

  for (const id of [CONDITIONED, LIMITED, SILENT]) await page.locator(`[data-todo-id="${id}"]:visible`).first().scrollIntoViewIfNeeded();

  await page.waitForFunction(() => document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 10_000 });

  return page;
}

// The line of the row's standing, and the words inside it a pointer, a keyboard or a finger asks the tooltip of.
function line(page: Page, id: number): Locator {
  return page.locator(`[data-todo-id="${id}"]:visible [data-item-standing]`).first();
}

// The words the tooltip stands on, which take a focus stop of their own.
function words(page: Page, id: number): Locator {
  return line(page, id).locator("[data-item-standing-tip]").first();
}

// The shared tooltip standing with these words in it, or nothing where none stands.
function tooltip(page: Page, held: string): Locator {
  return page.locator("[data-reka-popper-content-wrapper]").filter({ hasText: held }).first();
}

describe.skipIf(!origin || !touchReady())("what a waiting row's short words stand for", () => {
  test("stands on the row's face as short words alone, and says its condition over them at a desk", async () => {
    const context = await stood(WIDTHS[0]!);

    try {
      const page = await opened(context);

      // The row says its reason in its own short words and keeps the condition out of its face: a title that only the
      // tooltip names must not be read on the row as well.
      const face = await line(page, CONDITIONED).innerText();

      expect(face.trim()).toBe(parts.short);
      expect(await page.locator(`[data-todo-id="${CONDITIONED}"]:visible`).first().innerText()).not.toContain(NAMED_TITLE);

      // A pointer brings the condition up whole: each part on a line of its own, then the note, then since when the
      // reason has held.
      await words(page, CONDITIONED).hover();
      const tip = tooltip(page, parts.item);

      await expect(tip.waitFor({ timeout: 10_000 })).resolves.toBeUndefined();

      const drawn = await tipLines(tip);

      expect(drawn).toEqual([parts.item, parts.seat, parts.moment, `${parts.note}: ${NOTE}`, parts.since]);

      // The reason that waits on no condition of its own has nothing to add but since when it has held, and says
      // that alone. Leaving the words puts the first tooltip away, so it stands neither over the next row's words nor
      // twice on the screen.
      await page.mouse.move(4, 4);
      await expect(tip.waitFor({ state: "hidden", timeout: 10_000 })).resolves.toBeUndefined();
      await words(page, LIMITED).hover();
      const held = tooltip(page, parts.since);

      await expect(held.waitFor({ timeout: 10_000 })).resolves.toBeUndefined();
      expect(await tipLines(held)).toEqual([parts.since]);

      // A reason the standing gives no moment and no condition for carries no tooltip at all: nothing stands where
      // there is nothing to say.
      await page.mouse.move(4, 4);
      await expect(held.waitFor({ state: "hidden", timeout: 10_000 })).resolves.toBeUndefined();
      await words(page, SILENT).hover();

      expect(await page.locator("[data-reka-popper-content-wrapper]:visible").count()).toBe(0);

      // A word named only inside the tooltip is still a way to the row: the row stands, and under itself it names
      // what the phrase was found in, the way a row found in its instruction does.
      await page.getByRole("textbox", { name: wording("todo.aria.search") }).fill(NAMED_TITLE);

      const hit = page.locator(`[data-todo-id="${CONDITIONED}"]:visible p`).filter({ hasText: wording("todo.label.wait_condition") }).first();

      await expect(hit.waitFor({ timeout: 20_000 })).resolves.toBeUndefined();
      expect(await hit.innerText()).toContain(NAMED_TITLE);
    } finally {
      await context.close();
    }
  }, 180_000);

  test("is reached by a keyboard focus, and the ring stands on the words the keyboard came to", async () => {
    const context = await stood(WIDTHS[0]!);

    try {
      const page = await opened(context);
      const wordsOf = words(page, CONDITIONED);

      await wordsOf.scrollIntoViewIfNeeded();

      // The focus the keyboard brought, since one it did not bring opens nothing: off the words and onto them again.
      await wordsOf.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");

      const at = await page.evaluate(() => {
        const one = document.activeElement as HTMLElement | null;

        return { focused: one?.matches("[data-item-standing-tip]") === true, visible: one?.matches(":focus-visible") === true, ring: one === null ? "" : getComputedStyle(one).outlineStyle };
      });

      expect(at.focused).toBe(true);
      expect(at.visible).toBe(true);
      expect(at.ring).toBe("solid");

      const tip = tooltip(page, parts.item);

      await expect(tip.waitFor({ timeout: 10_000 })).resolves.toBeUndefined();
      expect((await tip.innerText()).split("\n").map((one) => one.trim())).toContain(parts.seat);

      // Leaving it puts the tooltip away again.
      await page.keyboard.press("Tab");
      await expect(tip.waitFor({ state: "hidden", timeout: 10_000 })).resolves.toBeUndefined();
    } finally {
      await context.close();
    }
  }, 180_000);

  for (const viewport of WIDTHS) {
    test(`reads whole inside ${viewport.width}px, and the row still opens by its title`, async () => {
      const context = await stood(viewport);

      try {
        const page = await opened(context);
        const finger = viewport.phone ? await fingerOn(page) : null;
        const at = await centreOf(page, `[data-todo-id="${CONDITIONED}"]:visible [data-item-standing-tip]`);

        if (finger === null) await words(page, CONDITIONED).hover();
        // A finger has no hover, so it rests: the row is one a finger taps to open, and the rest presses nothing.
        else await finger.press(at, { holdMs: 1_000 });

        const tip = tooltip(page, parts.item);

        await expect(tip.waitFor({ timeout: 10_000 })).resolves.toBeUndefined();

        // The whole of the condition is read inside the box the tooltip was given: no line of it cut, and the box
        // stands inside the screen, so a phone holds nothing beside what a finger reaches.
        const box = await tip.boundingBox();

        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(-SUBPIXEL);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + SUBPIXEL);

        const said = await tipLines(tip);

        // What the reader sees is measured, not the copy the library keeps clipped for a screen reader.
        const cut = await tip.evaluate((node) => {
          const drawn = [...node.querySelectorAll<HTMLElement>("span")].filter((one) => one.childElementCount === 0 && !getComputedStyle(one).clipPath.includes("inset(50%)"));
          const box = node.querySelector<HTMLElement>("[data-slot=content]") ?? node;

          return {
            across: Math.max(0, ...drawn.map((one) => one.scrollWidth - one.clientWidth)),
            down: [...drawn, box].some((one) => one.scrollHeight - one.clientHeight > 0.5)
          };
        });

        expect(cut.across).toBeLessThanOrEqual(SUBPIXEL);
        expect(cut.down).toBe(false);

        if (shots !== "") await shot(page, join(shots, `standing-tip-${viewport.width}.png`), { width: viewport.width });

        // The page does not scroll sideways, whatever the tooltip stands over.
        const across = await page.evaluate(() => ({ scroll: (document.scrollingElement as HTMLElement | null)?.scrollWidth ?? 0, view: window.innerWidth }));

        expect(across.scroll).toBeLessThanOrEqual(across.view + SUBPIXEL);

        // The next touch, or leaving the words, puts it away, and the row still opens by its title. A finger lands on
        // the words themselves, which the shared tooltip puts away without opening again; a touch outside the panel
        // would let go of the panel itself on a phone.
        if (finger === null) await page.mouse.move(4, 4);
        else await finger.tap(at);

        await expect(tooltip(page, parts.item).waitFor({ state: "hidden", timeout: 10_000 })).resolves.toBeUndefined();

        // The row is opened by the button carrying its title: the drag handle at the row's head is a button too, and
        // answers nothing where the row is not being carried.
        const chip = page.getByRole("dialog").locator("[data-item-state]").first();
        const press = async () => await page.locator(`[data-todo-id="${CONDITIONED}"]:visible`).first().locator(`button:has-text("${TITLED}")`).click();

        await press();

        try {
          await chip.waitFor({ timeout: 6_000 });
        } catch {
          await press();
          await chip.waitFor({ timeout: 20_000 });
        }

        // The window says the same condition on a line of its own, in the same words the tooltip said: the whole of
        // the tooltip's condition, part for part, is read there too, and the note with it.
        const wait = page.locator("[data-item-wait]").first();

        await wait.waitFor({ timeout: 10_000 });

        const windowText = (await wait.innerText()).replace(/\s+/g, " ");

        for (const one of said.slice(0, 3)) expect(windowText).toContain(one.replace(/\s+/g, " "));
        expect(windowText).toContain(NOTE);
      } finally {
        await context.close();
      }
    }, 180_000);
  }
});
