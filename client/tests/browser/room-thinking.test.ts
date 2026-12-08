import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";

// What the room shows while several of its agents think at once (docs/web.md, the room screen's
// thinking line): the one line under the running rows, their faces overlapped the typing picture's
// way, pressing open each agent's own thinking and closed again; one agent thinking stands its
// preview on its row and no line; and the typing picture goes on standing its own display, never
// merged with the thinking line.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts
// stands up, and serves the stream through the page's own routes: one stream holds one agent
// thinking, one two, one five, and one two thinking while a person writes; each is read at a desk's
// width and a phone's, and the line is pressed with a finger where a phone answers by finger.

// The dev server compiles the room's screen on its first opening, so every test waits two minutes.
const TEST_MS = 120_000;

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-thinking", password: "fixture-password-3130" };
// A group room of the harness, read at its end where the running rows and the line stand.
const CHAT = 44;
const AGENTS = [
  { name: "agent-b", thinking: "weighing the words for the room" },
  { name: "agent-h", thinking: "reading the file the person named" },
  { name: "agent-d", thinking: "counting what the check asked" },
  { name: "agent-e", thinking: "asking whether the job came back" },
  { name: "agent-f", thinking: "minding the order of the steps" }
];
const WRITER = { person: 7801, name: "agent-g" };
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, TEST_MS);

afterAll(async () => {
  await browser?.close();
}, TEST_MS);

function frame(event: Record<string, unknown>): string {
  return `event: bot\ndata: ${JSON.stringify(event)}\n\n`;
}

function progressOf(thinking: string): Record<string, unknown> {
  return {
    phase: "thinking",
    tool: null,
    thinkingTokens: null,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens: null,
    actions: [],
    droppedActions: 0,
    droppedContext: 0,
    thinking
  };
}

// The stream as the console hands it: a turn of each thinking agent, opened and stood thinking, and
// beside them the person writing when the scene has one. The stream's reader takes a bot event only
// above the id it last read, so the numbered events climb from 1; a typing mark carries none.
function stream(thinking: number, writing: boolean): string {
  const run = `event: run\ndata: ${JSON.stringify({ run: "thinking-run" })}\n\n`;
  let next = 1;
  const turns = AGENTS.slice(0, thinking).flatMap(({ name, thinking: block }) => [
    frame({ id: next++, at: 1, type: "run-started", chatId: CHAT, messageId: null, speaker: { id: null, name } }),
    frame({ id: next++, at: 1, type: "run-progress", chatId: CHAT, messageId: null, speaker: { id: null, name }, progress: progressOf(block) })
  ]);
  const typing = writing
    ? [frame({ id: null, at: 1, type: "typing", chatId: CHAT, messageId: null, who: { kind: "person", via: "chat-a", personId: WRITER.person }, on: true, lastsMs: null })]
    : [];

  return run + [...turns, ...typing].join("");
}

async function open(viewport: (typeof WIDTHS)[number], thinking: number, writing: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");

  await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  // The stream is served once and stays; what it stood is what the screen holds while it is measured.
  let served = false;

  await context.route(/\/api\/events(\?|$)/, async (route) => {
    if (served) return;

    served = true;
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: stream(thinking, writing) });
  });
  await context.route(new RegExp(`/api/rooms/${CHAT}/members$`), async (route) => {
    await route.fulfill({
      json: { members: [{ person: WRITER.person, name: WRITER.name, status: null, account: null, inConsole: false, muted: null, supervisor: null }], chatMembers: "listed", entry: { letIn: false, takeOut: false } }
    });
  });

  return context;
}

interface Drawn {
  // The line's press, and where it stands against the rows and the typing band.
  toggle: { top: number; bottom: number; right: number; left: number } | null;
  said: string;
  ariaLabel: string | null;
  expanded: string | null;
  controls: string | null;
  // Each face item's place, and the cap's count word where it stands.
  faces: { left: number; right: number; text: string }[];
  rest: string;
  // The agents the opened line stands, in their order.
  agents: { name: string; preview: string; top: number }[];
  // The rows' own state lines — RunProgress wears its mark empty, the feed's and the library's alike
  // wear values — which grouping never takes off them.
  states: number;
  typingStanding: boolean;
  // Whether the line stands outside the typing picture's band.
  outsideBand: boolean | null;
  scrollsSideways: boolean;
}

async function drawn(page: Page): Promise<Drawn> {
  return await page.evaluate(() => {
    const toggle = document.querySelector<HTMLElement>("[data-thinking-toggle]");
    const box = (element: Element): { top: number; bottom: number; left: number; right: number } => {
      const { top, bottom, left, right } = element.getBoundingClientRect();

      return { top, bottom, left, right };
    };
    const picture = document.querySelector<HTMLElement>("[data-typing-picture]");

    return {
      toggle: toggle === null ? null : box(toggle),
      said: (toggle?.querySelector("[data-thinking-said]")?.textContent ?? "").trim(),
      ariaLabel: toggle?.getAttribute("aria-label") ?? null,
      expanded: toggle?.getAttribute("aria-expanded") ?? null,
      controls: toggle?.getAttribute("aria-controls") ?? null,
      faces: [...(toggle?.querySelectorAll("[data-thinking-faces] > :is([data-face], [data-face-cap])") ?? [])].map((face) => ({
        ...box(face),
        text: ((face.hasAttribute("data-face-cap") ? face.querySelector("[aria-hidden=true]") : face)?.textContent ?? "").trim()
      })),
      rest: (toggle?.querySelector("[data-thinking-faces] [data-face-cap] .sr-only")?.textContent ?? "").trim(),
      agents: [...document.querySelectorAll("[data-thinking-agents] [data-thinking-agent]")].map((agent) => ({
        name: (agent.querySelector("[data-thinking-name]")?.textContent ?? "").trim(),
        preview: agent.querySelector("p[data-thinking]")?.textContent ?? "",
        top: agent.getBoundingClientRect().top
      })),
      states: document.querySelectorAll('[data-state=""]').length,
      typingStanding: picture !== null && getComputedStyle(picture).display !== "none",
      outsideBand: toggle === null ? null : toggle.closest("[data-typing-band]") === null,
      scrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  });
}

// The previews the conversation's rows stand, away from the opened line: a grouped room stands none,
// a single thinker's room stands its block on its own row.
async function rowPreviews(page: Page): Promise<string[]> {
  return await page.evaluate(() =>
    [...document.querySelectorAll("p[data-thinking]")]
      .filter((preview) => preview.closest("[data-thinking-agents]") === null)
      .map((preview) => preview.textContent ?? "")
  );
}

async function visit(context: BrowserContext, thinking: number): Promise<{ page: Page; drawn: Drawn }> {
  const page = await context.newPage();

  await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "networkidle" });
  await page.locator("[data-message]").first().waitFor();

  if (thinking > 0) await page.locator('[data-state=""]').first().waitFor();
  if (thinking > 1) await page.locator("[data-thinking-toggle]").waitFor();

  // The line stands at the conversation's foot, so the feed is read from there.
  await page.evaluate(
    async () =>
      await new Promise<void>((settled) => {
        let at: HTMLElement | null = document.querySelector("[data-message]");

        while (at !== null && !/(auto|scroll)/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
        at?.scrollTo({ top: at.scrollHeight, behavior: "instant" });
        requestAnimationFrame(() => requestAnimationFrame(() => settled()));
      })
  );

  return { page, drawn: await drawn(page) };
}

const namesOf = (count: number): string => AGENTS.slice(0, count).map(({ name }) => name).join(", ");
const saidNames = (count: number): string => wording("room.label.thinking_names", { names: namesOf(count) });

describe.skipIf(!origin || !touchReady())("what the room shows while its agents think", () => {
  for (const viewport of WIDTHS) {
    test(`one agent thinking stands its preview on its own row and no line, ${viewport.width}px`, async () => {
      const context = await open(viewport, 1, false);

      try {
        const { page, drawn: seen } = await visit(context, 1);

        expect(seen.toggle).toBeNull();
        expect(seen.states).toBe(1);
        expect(await rowPreviews(page)).toEqual([AGENTS[0]!.thinking]);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`two agents thinking stand one line of overlapped faces and their rows stand no preview, ${viewport.width}px`, async () => {
      const context = await open(viewport, 2, false);

      try {
        const { page, drawn: seen } = await visit(context, 2);

        expect(seen.toggle).not.toBeNull();
        expect(seen.said).toBe(wording("room.label.thinking"));
        expect(seen.expanded).toBe("false");
        expect(seen.controls).toBeNull();
        expect(seen.ariaLabel).toBe(`${saidNames(2)} ${wording("common.action.expand")}`);

        // The faces overlap as the typing picture's do, and the line fits the screen with no sideways
        // scroll of the room.
        expect(seen.faces).toHaveLength(2);
        expect(seen.faces[1]!.left).toBeLessThan(seen.faces[0]!.right);
        expect(seen.toggle!.right).toBeLessThanOrEqual(viewport.width);
        expect(seen.scrollsSideways).toBe(false);

        // The rows keep their state lines and give up only their previews to the line.
        expect(seen.states).toBe(2);
        expect(await rowPreviews(page)).toEqual([]);

        // The line stands under the running rows it speaks for.
        const lowestState = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-state=""]')].map((row) => row.getBoundingClientRect().bottom)));

        expect(seen.toggle!.top).toBeGreaterThan(lowestState);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`the line presses open each agent's own thinking and closed again, ${viewport.width}px`, async () => {
      const context = await open(viewport, 2, false);

      try {
        const { page } = await visit(context, 2);
        const toggle = page.locator("[data-thinking-toggle]");

        if (viewport.phone) await toggle.tap();
        else await toggle.click();

        const opened = await page.evaluate(() => ({
          expanded: document.querySelector("[data-thinking-toggle]")?.getAttribute("aria-expanded") ?? "",
          controls: document.querySelector("[data-thinking-toggle]")?.getAttribute("aria-controls") ?? "",
          listId: document.querySelector("[data-thinking-agents]")?.id ?? ""
        }));

        expect(opened.expanded).toBe("true");
        expect(opened.controls).not.toBe("");
        expect(opened.listId).toBe(opened.controls);

        const seen = await drawn(page);

        // Each thinking agent stands its own block, in the order the turns began, with the preview the
        // row would have carried — and the rows themselves still stand none.
        expect(seen.agents.map((agent) => agent.name)).toEqual([AGENTS[0]!.name, AGENTS[1]!.name]);
        expect(seen.agents[0]!.top).toBeLessThan(seen.agents[1]!.top);
        expect(seen.agents[0]!.preview).toContain(AGENTS[0]!.thinking);
        expect(seen.agents[1]!.preview).toContain(AGENTS[1]!.thinking);
        expect(await rowPreviews(page)).toEqual([]);
        expect(seen.scrollsSideways).toBe(false);

        if (viewport.phone) await toggle.tap();
        else await toggle.click();

        const closed = await drawn(page);

        expect(closed.expanded).toBe("false");
        expect(closed.agents).toEqual([]);
        expect(await rowPreviews(page)).toEqual([]);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`past three thinkers the faces cap and every one of them is still named, ${viewport.width}px`, async () => {
      const context = await open(viewport, 5, false);

      try {
        const { page } = await visit(context, 5);

        const seen = await drawn(page);

        expect(seen.faces).toHaveLength(4);
        expect(seen.faces[3]!.text).toBe("+2");
        expect(seen.rest).toBe(wording("common.aria.others_count", { n: "2" }));
        expect(seen.ariaLabel).toBe(`${saidNames(5)} ${wording("common.action.expand")}`);

        const toggle = page.locator("[data-thinking-toggle]");

        if (viewport.phone) await toggle.tap();
        else await toggle.click();

        expect((await drawn(page)).agents).toHaveLength(5);
      } finally {
        await context.close();
      }
    }, TEST_MS);

    test(`the thinking line and the typing picture stand apart, neither merging into the other, ${viewport.width}px`, async () => {
      const context = await open(viewport, 2, true);

      try {
        const { page } = await visit(context, 2);
        const seen = await drawn(page);

        // Both write and think at once: the writers' picture floats over the input bar with its own
        // words, the thinkers' line stands among the rows with its own.
        expect(seen.typingStanding).toBe(true);
        expect(seen.toggle).not.toBeNull();
        expect(seen.said).toBe(wording("room.label.thinking"));
        expect(seen.outsideBand).toBe(true);
        expect(await page.locator("[data-typing-band] [data-thinking-toggle]").count()).toBe(0);
        expect(await page.locator("[data-typing-tip]").textContent()).toContain(wording("room.label.typing"));
      } finally {
        await context.close();
      }
    }, TEST_MS);
  }

  test("a pointer reads who thinks from the line's tooltip, at a desk", async () => {
    const context = await open(WIDTHS[0]!, 3, false);

    try {
      const { page } = await visit(context, 3);

      await page.locator("[data-thinking-toggle]").hover();

      expect(await page.locator('[role="tooltip"]').first().innerText({ timeout: 5_000 })).toBe(saidNames(3));
    } finally {
      await context.close();
    }
  }, TEST_MS);
});
