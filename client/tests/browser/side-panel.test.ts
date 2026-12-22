import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wordingIn } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { ClaudeAccountView, JobQuestion } from "../../apps/web/shared/types";

// The side panel (docs/web.md, 「The side panel」): its tabs stand over the TODO panel, the title bar's notices button
// counts what waits on the owner and opens the panel on the tab as the reader left it — the choice kept across a close
// and an open and a reload — a notice row is what a press on it reaches, the system's notices stand at the head of the
// list, a row marked important stands first of its kind and stays marked, and a press on a link to a share page, or on
// one marked to open there, opens that page in the artifacts tab instead of leaving the console. Read at 1280 pixels, where the panel stands beside
// the page, and at 360 on a touch screen, where it is the drawer.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "stepper", password: "fixture-password-2206" };
const NOW = Math.floor(Date.now() / 1000);
const QUESTION: JobQuestion = {
  id: 81,
  todoId: 1,
  asker: "job-1",
  answerer: null,
  question: "question-words",
  options: ["way-a", "way-b"],
  recommended: 0,
  recommendation: null,
  why: "Both work.",
  askedAt: NOW - 60,
  dueAt: NOW + 3_600,
  chosen: null,
  answer: null,
  pausedLeft: null,
  settledAt: null,
  settledBy: null
};
const LATER_QUESTION: JobQuestion = { ...QUESTION, id: 82, question: "later-question-words", dueAt: NOW + 7_200 };

function login(id: string, over: Partial<ClaudeAccountView>): ClaudeAccountView {
  return {
    id,
    name: id === "a" ? "claude-01" : "claude-02",
    place: 1,
    enabled: true,
    credentialKind: "directory",
    credentialPath: "/home/user/.claude",
    login: "standing",
    loginCommand: `CLAUDE_CONFIG_DIR=/home/user/a-directory-with-a-long-name/.claude-${id} claude /login`,
    onToken: false,
    nodeToken: null,
    nodeTokenCommand: null,
    nodeTokenEndsAt: null,
    loginEndsAt: null,
    roads: 0,
    restUntil: null,
    ...over
  };
}

const ENDING = login("a", { login: "ending", loginEndsAt: NOW + 2 * 24 * 3_600 + 600, onToken: true, nodeTokenEndsAt: NOW + 200 * 24 * 3_600 });
const GONE = login("b", { login: "gone" });

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNT)
  });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// What a test's console answers in place of the units: the questions and the Claude accounts. `important` holds the
// account's kept important marks, and `refuse` makes the next write of them fail.
interface Held {
  questions?: JobQuestion[];
  accounts?: Partial<ClaudeAccountView>[];
  important?: { kept: unknown; refuse: boolean };
}

async function open(width: number, height: number, marks: Promise<void> = Promise.resolve(), held: Held = {}): Promise<BrowserContext> {
  const phone = width < 640;
  const context = await browser!.newContext({ viewport: { width, height }, locale: "en-US", isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await context.route(/\/api\/questions(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    await route.fulfill({ json: held.questions ?? [QUESTION] });
  });
  await context.route(/\/api\/fallback$/, async (route) => {
    if (route.request().method() !== "GET") return await route.continue();

    await route.fulfill({ json: { accounts: held.accounts ?? [] } });
  });
  const important = held.important ?? { kept: null, refuse: false };

  await context.route(/\/api\/tab-states\/notice-marks$/, async (route) => {
    if (route.request().method() === "PUT") {
      if (important.refuse) {
        important.refuse = false;

        return await route.fulfill({ status: 500, json: {} });
      }

      important.kept = (route.request().postDataJSON() as { state: unknown }).state;
    }

    await route.fulfill({ json: { state: important.kept } });
  });
  // The account's kept read marks, none until the panel's "read all" writes them.
  let kept: unknown = null;

  await context.route(/\/api\/tab-states\/notice-reads$/, async (route) => {
    if (route.request().method() === "PUT") kept = (route.request().postDataJSON() as { state: unknown }).state;
    else await marks;

    await route.fulfill({ json: { state: kept } });
  });

  return context;
}

// Whether a press at the centre of what the selector names lands on it.
async function reached(page: Page, selector: string): Promise<boolean> {
  return await page.evaluate((named) => {
    const target = document.querySelector(named)!;
    const box = target.getBoundingClientRect();
    const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

    return hit !== null && (hit === target || target.contains(hit) || hit.contains(target));
  }, selector);
}

// Whether the app has stood: hydration is done, so a press lands. A loaded machine's development server takes its
// time over the hydration, and one made before its handlers land is lost.
async function stood(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

    return root?.__vue_app__?.$nuxt?.isHydrating === false;
  }, undefined, { timeout: 60_000 });
}

const CASES = [
  { width: 1280, height: 900 },
  { width: 360, height: 780 }
];

describe.skipIf(!origin || !touchReady())("the side panel", () => {
  for (const one of CASES) {
    test(`counts what waits and shows a share page in its artifacts tab, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });

        // The app has stood once hydration is done: a loaded machine's development server takes its time over it,
        // and a press made before its handlers land is lost.
        await stood(page);

        // Beside the page, the count stands on the folded panel's strip, not in the title bar: the panel is folded
        // first, and the strip's notices icon is the button counted, reached and pressed; below the width the
        // title bar's one button is it.
        if (one.width >= 1280) {
          const fold = page.getByRole("button", { name: "Close panel" }).first();

          await fold.waitFor({ state: "visible", timeout: 20_000 });
          await fold.click();
        }

        const bell = one.width >= 1280 ? '[data-side-strip-tab="notices"]' : "[data-notice-count]";
        const bellButton = page.locator(bell).first();

        await bellButton.waitFor({ state: "visible", timeout: 20_000 });
        await page.waitForFunction((named) => document.querySelector(named)?.getAttribute("aria-label")?.endsWith("· 1") ?? false, bell, { timeout: 20_000 });
        expect(await reached(page, bell)).toBe(true);

        await bellButton.click();

        // The drawer opens on the tab as it was left — TODO until another is chosen — so its notices tab is pressed
        // for the row; beside the page the strip's own press opened on the notices already.
        if (one.width < 1280) {
          await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();
        }

        // The question's words stand in the bar over the page as well, so the row is the panel's question carrying
        // them, waited for as such: taken before the panel draws its list, the words alone are the bar's.
        const row = page.locator("[data-owner-question]", { has: page.getByText("question-words", { exact: true }) }).last();

        await row.waitFor({ state: "visible", timeout: 20_000 });
        await row.evaluate((node) => node.setAttribute("data-notice-row", ""));
        // The drawer slides in on a phone; the row is pressed once it stands still.
        await page.waitForFunction(() => {
          const row = document.querySelector("[data-notice-row]")!;
          const box = row.getBoundingClientRect();
          const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

          return hit !== null && row.contains(hit);
        }, null, { timeout: 20_000 });
        expect(await reached(page, "[data-notice-row]")).toBe(true);

        // The tab shown, read off the tab that says it is selected among the side panel's.
        const shown = async (): Promise<string> =>
          await page.evaluate(() =>
            [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
              .map((tab) => tab.textContent ?? "")
              .filter((text) => /Notices|TODO|Artifacts/.test(text))
              .join("|")
          );

        expect(await shown()).toContain("Notices");

        // The TODO tab lays its search in the row of its buttons, on one centre line: the box where the row
        // leaves it room, the layer's search button where it does not. Pressed, the button drops the field,
        // which takes the focus for typing.
        await page.locator('[role="tab"]:visible', { hasText: "TODO" }).last().click();

        // The context reads in English, so the button's name is the English pack's.
        const en = wordingIn("en");
        const searchName = en("common.aria.search_named", { name: en("side.label.todo") });

        await page.waitForFunction(
          (name: string) =>
            [...document.querySelectorAll("[data-search-row]")].some(
              (row) => (row as HTMLElement).offsetParent !== null && (row.querySelector("input") !== null || row.querySelector(`button[aria-label="${name}"]`) !== null)
            ),
          searchName,
          { timeout: 20_000 }
        );

        const centres = await page.evaluate((name: string) =>
          [...document.querySelectorAll("[data-search-row]")]
            .filter((row) => (row as HTMLElement).offsetParent !== null)
            .map((row) => {
              const search = row.querySelector("input") ?? row.querySelector(`button[aria-label="${name}"]`)!;
              const input = search.getBoundingClientRect();
              const button = row.querySelector("button:last-of-type")!.getBoundingClientRect();

              return Math.abs((input.top + input.bottom) / 2 - (button.top + button.bottom) / 2);
            }),
        searchName
        );

        expect(centres.length).toBe(1);
        expect(centres[0]!).toBeLessThan(2);

        // Where the row stands the search as a button, a press drops the field open and it takes the focus.
        const folded = await page.evaluate((name: string) => {
          const row = [...document.querySelectorAll("[data-search-row]")].find((r) => (r as HTMLElement).offsetParent !== null)!;

          return row.querySelector("input") === null && row.querySelector(`button[aria-label="${name}"]`) !== null;
        }, searchName);

        if (folded) {
          await page.locator(`[data-search-row] button[aria-label="${searchName}"]`).last().click();
          await page.waitForFunction((name: string) => document.activeElement?.getAttribute("aria-label") === name, searchName, { timeout: 20_000 });
          await page.keyboard.type("search-words");
          expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).value)).toBe("search-words");

          // What the words found stands beside the button, none of the harness's empty board.
          await page.waitForFunction(() => {
            const row = [...document.querySelectorAll("[data-search-row]")].find((r) => (r as HTMLElement).offsetParent !== null);

            return row?.querySelector("[data-todo-search-count]")?.textContent?.trim() === "0";
          }, null, { timeout: 20_000 });

          // The field is closed again and let go, so the panel's drawer is the only layer left standing.
          await page.keyboard.press("Escape");
          await page.waitForFunction((name: string) => document.querySelector(`input[aria-label="${name}"]`) === null, searchName, { timeout: 20_000 });
        }

        await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();

        // A link to a share page, pressed anywhere in the console, opens in the artifacts tab.
        await page.evaluate((base) => {
          const link = document.createElement("a");

          link.href = `${base}/some-unit/share/abc123`;
          link.textContent = "share-link";
          link.dataset.testShare = "";
          link.style.position = "fixed";
          link.style.left = "8px";
          link.style.top = "50%";
          link.style.zIndex = "100000";
          document.body.append(link);
        }, origin!);
        // On a phone the drawer stands over the conversation: it is closed first, as a finger would close it, and the
        // press on the link opens it again on the artifacts tab.
        if (one.width < 640) {
          await page.keyboard.press("Escape");
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "detached", timeout: 20_000 });
        }

        // The link is the test's own, laid over the page: a press is dispatched on it, as a link in a message would
        // receive one.
        await page.locator("[data-test-share]").dispatchEvent("click", { button: 0 });

        const frame = page.locator('iframe[title="share-link"]').last();

        await frame.waitFor({ state: "attached", timeout: 20_000 });
        expect(await frame.getAttribute("src")).toBe(`${origin}/some-unit/share/abc123`);
        expect(await shown()).toContain("Artifacts");
        expect(page.url()).not.toContain("/share/");

        // The head's copy button puts the page's address on the clipboard and the island says so.
        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(origin!).origin });

        const copy = page.locator('button[aria-label="Copy address"]:visible').last();

        expect(await copy.evaluate((button) => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(24);
        await copy.click();
        await page.getByText("Address copied.").first().waitFor({ state: "visible", timeout: 20_000 });
        expect(await page.evaluate(async () => await navigator.clipboard.readText())).toBe(`${origin}/some-unit/share/abc123`);

        // The head's new-tab link opens the page in a tab of its own, the console left as it stood.
        const [opened] = await Promise.all([
          context.waitForEvent("page", { timeout: 20_000 }),
          page.locator('a[aria-label="Open in a new tab"]:visible').last().click()
        ]);

        expect(opened.url()).toBe(`${origin}/some-unit/share/abc123`);
        expect(page.url()).not.toContain("/share/");
        expect(await shown()).toContain("Artifacts");
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`keeps the chosen tab across a close and an open and a reload, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });
        await stood(page);

        // The tab standing selected among the side panel's, read off what the browser draws, waited for until it
        // stands — a reloaded page puts the choice back once the app has mounted.
        const shown = async (wanted: string): Promise<void> => {
          await page.waitForFunction(
            (name) =>
              [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
                .map((tab) => tab.textContent ?? "")
                .filter((text) => /Notices|TODO|Artifacts/.test(text))
                .join("|")
                .includes(name),
            wanted,
            { timeout: 20_000 }
          );
        };

        // The drawer's button, pressed once the app has stood and the stubbed question's count stands on it: a press
        // made before the page's handlers land is lost.
        const pressBell = async (): Promise<void> => {
          const bell = page.locator("[data-notice-count]").first();

          await bell.waitFor({ state: "visible", timeout: 20_000 });
          await page.waitForFunction(
            () => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false,
            null,
            { timeout: 20_000 }
          );
          await bell.click();
        };

        // Below a desk's width the panel is the drawer and stands closed at first; beside the page it stands open.
        if (one.width < 1280) {
          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
        }

        // The reader chooses TODO, with a question waiting on him: the count stands on the button, never on the tab.
        const todoTab = page.locator('[role="tab"]:visible', { hasText: "TODO" }).last();

        await todoTab.waitFor({ state: "visible", timeout: 20_000 });
        await todoTab.click();
        await shown("TODO");

        if (one.width < 1280) {
          // Closing is by Escape; opening again is by the same button, which stands it on the tab as it was left —
          // TODO, not the notices the count would once have chosen.
          await page.keyboard.press("Escape");
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "detached", timeout: 20_000 });

          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
          await shown("TODO");
        } else {
          // Closing is by folding the panel away; opening again is by the strip's TODO icon, and the panel stands
          // unfolded on that tab.
          await page.getByRole("button", { name: "Close panel" }).first().click();
          await page.locator("[data-side-strip]").waitFor({ state: "visible", timeout: 20_000 });

          await page.locator('[data-side-strip-tab="todo"]').click();
          await page.locator("[data-side-strip]").waitFor({ state: "detached", timeout: 20_000 });
          await shown("TODO");
        }

        // The choice is kept in the browser: notices chosen and the page reloaded, the panel stands on notices.
        await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();
        await shown("Notices");

        await page.reload({ waitUntil: "load" });

        if (one.width >= 1280) {
          await shown("Notices");
        } else {
          await pressBell();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
          await shown("Notices");
        }
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`keeps each screen's chosen lent tab across a reload and a move to another screen, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        const shown = async (wanted: string): Promise<void> => {
          await page.waitForFunction(
            (name) => {
              const tabs = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
                .filter((tab) => (tab as HTMLElement).offsetParent !== null)
                .map((tab) => (tab.textContent ?? "").trim())
                .filter((text) => text === "own" || text === "other");

              return tabs.length === 1 && tabs[0] === name;
            },
            wanted,
            { timeout: 20_000 }
          );
        };

        const showPanel = async (): Promise<void> => {
          if (one.width >= 1280) return;
          if ((await page.locator('[role="dialog"][data-state="open"]').count()) > 0) return;

          const bell = page.locator("[data-notice-count]").first();

          await bell.waitFor({ state: "visible", timeout: 20_000 });
          await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false, null, { timeout: 20_000 });
          await bell.click();
          await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "visible", timeout: 20_000 });
        };

        const moveTo = async (screen: string): Promise<void> => {
          await page.evaluate(`void document.querySelector("#__nuxt").__vue_app__.config.globalProperties.$router.push({ path: "/${screen}", query: { tabs: "on" } })`);
          await page.locator(`[data-screen="${screen}"]`).waitFor({ state: "visible", timeout: 30_000 });
        };

        await page.goto(`${origin}/screen-a?tabs=on`, { waitUntil: "load" });
        await stood(page);
        await page.locator('[data-screen="screen-a"]').waitFor({ state: "visible", timeout: 30_000 });
        await showPanel();
        await shown("own");

        const other = page.locator('[role="tab"]:visible', { hasText: "other" }).last();

        await other.waitFor({ state: "visible", timeout: 20_000 });
        await other.click();
        await shown("other");

        await page.reload({ waitUntil: "load" });
        await stood(page);
        await page.locator('[data-screen="screen-a"]').waitFor({ state: "visible", timeout: 30_000 });
        await showPanel();
        await shown("other");

        await moveTo("screen-b");
        await page.locator('[data-screen="screen-a"]').waitFor({ state: "detached", timeout: 30_000 });
        await showPanel();
        await shown("own");

        await moveTo("screen-a");
        await page.locator('[data-screen="screen-b"]').waitFor({ state: "detached", timeout: 30_000 });
        await showPanel();
        await shown("other");
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const one of CASES) {
    test(`opens a link marked for it in the artifacts tab, its page framed bare, and follows an unmarked one, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });
        await stood(page);
        // Two links of the test's own to a screen a unit brings, one marked to open in the side panel.
        await page.evaluate((base) => {
          for (const [name, top] of [["marked-link", "40%"], ["plain-link", "60%"]] as const) {
            const link = document.createElement("a");

            link.href = `${base}/screen-a`;
            link.textContent = name;
            link.dataset.testLink = name;
            if (name === "marked-link") link.setAttribute("data-opens-side", "");
            link.style.cssText = `position: fixed; left: 8px; top: ${top}; z-index: 100000`;
            document.body.append(link);
          }
        }, origin!);
        await page.locator('[data-test-link="marked-link"]').dispatchEvent("click", { button: 0 });

        const frame = page.locator('iframe[title="marked-link"]').last();

        await frame.waitFor({ state: "attached", timeout: 20_000 });
        expect(await frame.getAttribute("src")).toBe(`${origin}/screen-a?embed=1`);
        await page.locator('[role="tab"][aria-selected="true"]:visible', { hasText: "Artifacts" }).last().waitFor({ timeout: 20_000 });
        expect(page.url()).not.toContain("screen-a");

        // The framed screen stands bare in its page area, offered the console's bar, which the bare page draws none of.
        const framed = page.frameLocator('iframe[title="marked-link"]').last();

        await framed.locator('[data-console-bundle] [data-screen-row="screen-a"]').waitFor({ timeout: 60_000 });
        expect(await framed.locator("[data-title-bar], [data-slot='sidebar']").count()).toBe(0);

        const inside = page.frames().find((held) => held.url().endsWith("/screen-a?embed=1"))!;

        expect(await inside.evaluate(() => Reflect.get(globalThis, "__screenMounts"))).toEqual([{ screen: "screen-a", offered: true, bar: false }]);

        // Refresh loads the framed page anew and leaves the console standing.
        const stale = (await frame.elementHandle())!;

        await inside.evaluate(() => Reflect.set(globalThis, "__beforeRefresh", true));
        await page.evaluate(() => Reflect.set(globalThis, "__beforeRefresh", true));

        const head = page.locator("div:visible", { has: page.locator('> button[aria-label="Copy address"]') }).last();

        await head.getByRole("button", { name: "Refresh", exact: true }).click();
        await page.waitForFunction((element) => !element.isConnected, stale, { timeout: 20_000 });
        await framed.locator('[data-console-bundle] [data-screen-row="screen-a"]').waitFor({ timeout: 60_000 });

        const renewed = (await (await frame.elementHandle())!.contentFrame())!;

        expect(await renewed.evaluate(() => Reflect.get(globalThis, "__beforeRefresh"))).toBeUndefined();
        expect(await frame.getAttribute("src")).toBe(`${origin}/screen-a?embed=1`);
        expect(await page.evaluate(() => Reflect.get(globalThis, "__beforeRefresh"))).toBe(true);
        await page.locator('[role="tab"][aria-selected="true"]:visible', { hasText: "Artifacts" }).last().waitFor({ timeout: 20_000 });

        await page.locator('[data-test-link="plain-link"]').dispatchEvent("click", { button: 0 });
        await page.waitForURL(`${origin}/screen-a`, { timeout: 60_000 });
      } finally {
        await context.close();
      }
    }, 180_000);
  }

  test("shows the drawer's notices when the accounts come in an unexpected shape, 360px wide", async () => {
    // An account service that answers no node token field at all.
    const older: Partial<ClaudeAccountView> = { ...ENDING, nodeToken: undefined };
    const context = await open(360, 780, Promise.resolve(), { accounts: [older] });

    try {
      const page = await context.newPage();
      const accounts = page.waitForResponse(/\/api\/fallback$/, { timeout: 60_000 });

      await page.goto(`${origin}/`, { waitUntil: "load" });
      await stood(page);
      await (await accounts).finished();
      await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false, null, { timeout: 20_000 });
      await page.locator("[data-notice-count]").first().click();
      await page.locator('[role="tab"]:visible', { hasText: "Notices" }).last().click();
      await page.waitForFunction(() => {
        // The drawer stands after the hidden panel beside the page, so its row is the last.
        const row = [...document.querySelectorAll("[data-owner-question]")].at(-1);

        if (row === undefined) return false;

        const box = row.getBoundingClientRect();
        const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

        return hit !== null && row.contains(hit);
      }, null, { timeout: 20_000 });
    } finally {
      await context.close();
    }
  }, 120_000);

  test("counts nothing until the kept read marks have come", async () => {
    let release: () => void = () => undefined;
    const context = await open(1280, 900, new Promise<void>((resolve) => (release = resolve)));

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/`, { waitUntil: "load" });
      await stood(page);

      const noticesTab = page.locator('[role="tab"]:visible', { hasText: "Notices" }).last();

      await noticesTab.waitFor({ state: "visible", timeout: 20_000 });
      await noticesTab.click();

      const row = page.locator("[data-owner-question]", { has: page.getByText("question-words", { exact: true }) }).last();

      await row.waitFor({ state: "visible", timeout: 20_000 });
      expect(await row.locator("[data-notice-unread]").count()).toBe(0);
      expect(await page.locator("[data-notice-read-all]:visible").last().isDisabled()).toBe(true);
      expect(
        await page.evaluate(() => [...document.querySelectorAll("[data-notice-count]")].some((one) => /·\s*\d/.test(one.getAttribute("aria-label") ?? "")))
      ).toBe(false);

      release();

      await row.locator("[data-notice-unread]").waitFor({ state: "attached", timeout: 20_000 });
      await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false, null, { timeout: 20_000 });
    } finally {
      release();
      await context.close();
    }
  }, 120_000);

  for (const one of CASES) {
    test(`marks every notice read and clears the count, ${one.width}px wide`, async () => {
      const context = await open(one.width, one.height);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/`, { waitUntil: "load" });
        await stood(page);

        // On a phone the drawer is opened by the button; beside the page the panel stands open.
        const bell = page.locator("[data-notice-count]").first();

        if (one.width < 1280) {
          await bell.waitFor({ state: "visible", timeout: 20_000 });
          await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 1") ?? false, null, { timeout: 20_000 });
          await bell.click();
        }

        const noticesTab = page.locator('[role="tab"]:visible', { hasText: "Notices" }).last();

        await noticesTab.waitFor({ state: "visible", timeout: 20_000 });
        await noticesTab.click();

        const row = page.locator("[data-owner-question]", { has: page.getByText("question-words", { exact: true }) }).last();

        await row.waitFor({ state: "visible", timeout: 20_000 });
        expect(await row.locator("[data-notice-unread]").count()).toBe(1);

        const readAll = page.locator("[data-notice-read-all]:visible").last();

        await readAll.waitFor({ state: "visible", timeout: 20_000 });
        expect(await readAll.isDisabled()).toBe(false);
        await readAll.click();

        await page.locator(".bmo-island", { hasText: "Notices marked as read: 1." }).waitFor({ state: "visible", timeout: 20_000 });

        // The question stays in the list, read: its dot is gone, the button is spent and no count stands on the
        // notices tab.
        expect(await row.isVisible()).toBe(true);
        expect(await row.locator("[data-notice-unread]").count()).toBe(0);
        expect(await readAll.isDisabled()).toBe(true);

        const tabs = await page.evaluate(() =>
          [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent ?? "").filter((text) => /Notices/.test(text))
        );

        expect(tabs.length).toBeGreaterThan(0);
        for (const text of tabs) expect(text).not.toMatch(/\d/);

        // The count stood on the open button below the width and on the strip beside the page: no label carries it now.
        await page.waitForFunction(
          () => [...document.querySelectorAll("[data-notice-count]")].every((one) => !/·\s*\d/.test(one.getAttribute("aria-label") ?? "")),
          null,
          { timeout: 20_000 }
        );
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  for (const one of CASES) {
    test(`stands the system's notices at the head and keeps a row marked important first, ${one.width}px wide`, async () => {
      const important = { kept: null as unknown, refuse: false };
      const context = await open(one.width, one.height, Promise.resolve(), { questions: [QUESTION, LATER_QUESTION], accounts: [ENDING, GONE], important });

      try {
        const page = await context.newPage();

        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(origin!).origin });
        await page.goto(`${origin}/`, { waitUntil: "load" });
        await stood(page);

        // Two questions and two logins wait.
        const openNotices = async (): Promise<void> => {
          if (one.width < 1280) {
            const bell = page.locator("[data-notice-count]").first();

            await bell.waitFor({ state: "visible", timeout: 20_000 });
            await page.waitForFunction(() => document.querySelector("[data-notice-count]")?.getAttribute("aria-label")?.endsWith("· 4") ?? false, null, { timeout: 20_000 });
            await bell.click();
          }

          const noticesTab = page.locator('[role="tab"]:visible', { hasText: "Notices" }).last();

          await noticesTab.waitFor({ state: "visible", timeout: 20_000 });
          await noticesTab.click();
        };

        await openNotices();

        const system = page.locator("[data-system-notices]:visible").last();
        const rows = system.locator("[data-system-notice]");

        await rows.nth(1).waitFor({ state: "visible", timeout: 20_000 });
        expect(await rows.count()).toBe(2);
        expect(await rows.nth(0).locator("[data-system-text]").textContent()).toBe("Claude account 01: the login is ending. Time left: 2d.");
        expect(await rows.nth(0).locator("[data-system-token]").innerText()).toMatch(/^Running on the node token for now\.\nThe token ends in (199d 23h|200d) \(\d\d\.\d\d\.\d\d\)\.$/);
        expect(await rows.nth(1).locator("[data-system-text]").textContent()).toBe("Claude account 02: the login has ended.");
        expect(await rows.nth(0).locator("[data-system-command]").textContent()).toBe(ENDING.loginCommand!);
        expect(await rows.nth(0).locator("[data-notice-unread]").count()).toBe(1);
        // A system notice is always important: its star is no button.
        expect(await rows.nth(0).locator("[data-notice-star]").count()).toBe(0);
        expect(await rows.nth(0).getByRole("img", { name: "Important", exact: true }).count()).toBe(1);

        // Drawn above the questions, and nothing in either runs past the panel's width.
        const drawn = await page.evaluate(() => {
          const shown = (name: string): HTMLElement => [...document.querySelectorAll<HTMLElement>(name)].filter((node) => node.offsetParent !== null).at(-1)!;
          const list = shown("[data-system-notices]").parentElement!;

          return {
            above: shown("[data-system-notices]").getBoundingClientRect().bottom <= shown("[data-owner-questions]").getBoundingClientRect().top,
            overflow: list.scrollWidth - list.clientWidth
          };
        });

        expect(drawn).toEqual({ above: true, overflow: 0 });

        const copy = rows.nth(0).locator("[data-system-copy]");

        await copy.click();
        await page.getByText("Command copied.").first().waitFor({ state: "visible", timeout: 20_000 });
        expect(await page.evaluate(async () => await navigator.clipboard.readText())).toBe(ENDING.loginCommand!);

        const questions = page.locator("[data-owner-questions]:visible").last().locator("[data-owner-question]");
        const order = async (): Promise<string[]> => await questions.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-owner-question")!));
        const star = (id: number) => page.locator(`[data-owner-question="${id}"] [data-notice-star]:visible`).last();
        const standsFirst = async (id: number): Promise<void> => {
          await page.waitForFunction(
            (wanted) => [...document.querySelectorAll<HTMLElement>("[data-owner-question]")].filter((node) => node.offsetParent !== null).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]?.getAttribute("data-owner-question") === wanted,
            String(id),
            { timeout: 20_000 }
          );
        };

        expect(await order()).toEqual(["81", "82"]);
        expect(await star(82).getAttribute("aria-pressed")).toBe("false");

        // A write the server refuses is put back and said.
        important.refuse = true;
        await star(82).click();
        await page.getByText("Couldn't save the important mark.").first().waitFor({ state: "visible", timeout: 20_000 });
        await standsFirst(81);
        expect(await star(82).getAttribute("aria-pressed")).toBe("false");

        await star(82).click();
        await standsFirst(82);
        expect(await star(82).getAttribute("aria-pressed")).toBe("true");
        expect(important.kept).toEqual({ important: ["q:82"] });
        // The mark takes nothing off the count: both questions and both logins are still unread.
        expect(await page.locator("[data-notice-unread]:visible").count()).toBeGreaterThanOrEqual(4);

        await page.reload({ waitUntil: "load" });
        await stood(page);
        await openNotices();
        await standsFirst(82);
        expect(await star(82).getAttribute("aria-pressed")).toBe("true");

        // The way to the accounts leads to the platform's credentials, the drawer closed for it.
        await page.locator("[data-system-accounts]:visible").first().click();
        await page.waitForURL(/\/organization\?company=platform&tab=supply-credentials/, { timeout: 20_000 });
        if (one.width < 1280) await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "detached", timeout: 20_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
