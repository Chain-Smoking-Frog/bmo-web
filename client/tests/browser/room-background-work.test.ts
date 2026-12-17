import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { contrast } from "./contrast";
import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, BrowserContext, Page } from "playwright-core";

declare global {
  interface Window {
    // Hands the played stream one of the agency's events, as the console's relay writes it.
    playAgency: (data: unknown) => void;
  }
}

// A supervisor's background work in the room's list of what is under way (docs/web.md, the room screen's list of what
// is under way): a subagent still running after the round that launched it stands as a line of its own — its kind's word,
// the description it was launched with, the supervisor, how long it has run and what may be done to it — and it leaves the open list once the agency says it ended, without
// a reload and before the minute's read: the lines left close up and the list stays open, and the last line's end closes
// the list and takes its button away. Read at a desk's width and a phone's, where the list opens from the room's menu,
// in the light theme and the dark, every word of a line at 4.5:1 or better on the list's ground.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up, serves the
// room's list through the page's own route, and plays the tab's event stream, so the agency's word reaches the tab when
// the test says it.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "room-head", password: "fixture-password-3051" };
const CHAT = 42;
const DESCRIPTION = "Fetch the model files and compare their checksums";
const COMMAND = "sleep 30 && make check";
const WIDTHS = [
  { width: 1280, height: 900, phone: false },
  { width: 360, height: 780, phone: true }
] as const;
const SCHEMES = ["light", "dark"] as const;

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

interface Room {
  context: BrowserContext;
  // How many times the page read the room's list.
  reads: () => number;
  // When the subagent was launched, in epoch milliseconds.
  launchedAt: number;
  // A task's work ended: the list answers without it from now on.
  end: (task: string) => void;
}

// The room with a subagent and a shell command running, and the tab's stream played: it opens, names its run and then says nothing until
// the test hands it an agency event through `window.playAgency`.
async function open(viewport: (typeof WIDTHS)[number], scheme: (typeof SCHEMES)[number]): Promise<Room> {
  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    colorScheme: scheme,
    serviceWorkers: "block",
    reducedMotion: "reduce"
  });
  const at = cookie.indexOf("=");
  // Two days, three hours and a half before, so how long it has run reads the same for the whole test.
  const launchedAt = Date.now() - ((2 * 24 + 3) * 60 + 30) * 60_000;
  const ended = new Set<string>();
  let reads = 0;

  await context.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! },
    { name: "console_auto_translate", value: "false", url: origin! },
    { name: "nuxt-color-mode", value: scheme, url: origin! }
  ]);
  await context.route(new RegExp(`/api/rooms/${CHAT}/background$`), async (route) => {
    reads += 1;
    await route.fulfill({
      json: {
        calls: [
          { id: "background-work:a1", kind: "subagent", tool: "subagent", note: DESCRIPTION, everySeconds: null, until: null, agent: "agent-a", startedAt: launchedAt, status: "running", stop: "program", output: true, item: null },
          { id: "background-work:b2", kind: "shell", tool: "shell", note: COMMAND, everySeconds: null, until: null, agent: "agent-a", startedAt: launchedAt + 60_000, status: "running", stop: "alone", output: true, item: null }
        ].filter((call) => !ended.has(call.id.replace("background-work:", "")))
      }
    });
  });
  await context.addInitScript(() => {
    const Real = window.EventSource;

    // The tab's one event stream, in the frames the console's relay writes.
    class Played extends EventTarget {
      readonly url: string;
      readyState = 0;

      constructor(url: string) {
        super();
        this.url = url;
        setTimeout(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
          this.dispatchEvent(new MessageEvent("run", { data: JSON.stringify({ run: "run-a" }) }));
          this.dispatchEvent(new MessageEvent("job-run", { data: JSON.stringify({ run: "job-run-a" }) }));
          setInterval(() => this.dispatchEvent(new MessageEvent("keep", { data: "{}" })), 5_000);
        }, 50);
        window.playAgency = (data) => this.dispatchEvent(new MessageEvent("agency", { data: JSON.stringify(data) }));
      }

      close(): void {
        this.readyState = 2;
      }
    }

    window.EventSource = new Proxy(Real, {
      construct: (target, [url, init]: [string | URL, EventSourceInit?]) => (String(url).includes("/api/events") ? new Played(String(url)) : new target(url, init))
    });
  });

  return { context, reads: () => reads, launchedAt, end: (task) => void ended.add(task) };
}

// The list opened, from its own button on a wide screen and from the room's menu on a phone; a press made before the
// page's handlers land is lost, so it is opened again a bounded number of times.
async function openList(page: Page, phone: boolean, count = 2): Promise<void> {
  const opener = phone ? page.locator("[data-title-bar] [data-room-menu]") : page.locator("[data-room-background]");
  const line = page.locator("[data-room-background-list] li");

  await opener.waitFor({ timeout: 30_000 });

  for (let tries = 0; tries < 3 && !(await line.first().isVisible()); tries += 1) {
    if (tries > 0) await page.keyboard.press("Escape");
    await opener.click().catch(() => undefined);
    if (phone) await page.getByRole("menuitem", { name: wording("room.label.background_count", { n: String(count) }), exact: true }).click({ timeout: 10_000 }).catch(() => undefined);
    await line.first().waitFor({ timeout: 5_000 }).catch(() => undefined);
  }

  await line.first().waitFor({ timeout: 5_000 });
}

describe.skipIf(!origin || !touchReady())("a supervisor's background work in the room", () => {
  for (const viewport of WIDTHS) {
    for (const scheme of SCHEMES) {
      test(`stands running work with its description, how long it has run and its acts, and lets each go as the agency says it ended, ${viewport.width}px wide, ${scheme}`, async () => {
        const room = await open(viewport, scheme);
        const page = await room.context.newPage();

        try {
          await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
          await openList(page, viewport.phone);

          const line = page.locator("[data-room-background-list] li");

          expect(await line.count()).toBe(2);
          expect(await line.evaluateAll((lines) => lines.map((one) => one.getAttribute("data-background-kind")))).toEqual(["subagent", "shell"]);

          // Each part of the line as it reads: the head's words, what it is and whose it is, then the note and the foot.
          const parts = await line.first().evaluate((entry) => {
            const read = (part: Element | null) => ({ text: (part as HTMLElement | null)?.innerText.trim() ?? "", size: part === null ? "" : getComputedStyle(part).fontSize });
            const head = entry.querySelector("[data-background-head]");

            return {
              // The gap inside one line and the gap between two lines.
              gaps: [getComputedStyle(entry.querySelector("[data-background-body]")!).rowGap, getComputedStyle(entry.parentElement!).rowGap],
              head: [...(head?.children ?? [])].map(read),
              note: read(entry.querySelector("[data-background-note]")),
              foot: read(entry.querySelector("[data-background-state]")),
              acts: [...entry.querySelectorAll("[data-background-acts] button")].map((button) => button.getAttribute("aria-label"))
            };
          });
          // The agent by what the catalogue calls it, never by its registration.
          expect(parts.head.map((part) => part.text)).toEqual([wording("room.label.background_subagent"), "Agent A"]);
          expect(parts.note.text).toBe(DESCRIPTION);
          // How long it has run, counted from its launch.
          expect(parts.foot.text.replace(/\s/g, "")).toBe(wording("room.message.background_running", { time: wording("common.label.days_hours", { d: "2", h: 3 }) }).replace(/\s/g, ""));
          // What it wrote may be read, and it may be stopped.
          expect(parts.acts).toEqual([wording("room.action.background_output"), wording("room.action.background_stop")]);
          // Every line of the entry is drawn at the caption size, 14px.
          expect([...parts.head, parts.note, parts.foot].map((part) => part.size)).toEqual(["14px", "14px", "14px", "14px"]);
          expect(parts.gaps).toEqual(["4px", "8px"]);
          expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(scheme === "dark");
          for (const read of await contrast(page, "[data-background-head] > span, [data-background-note], [data-background-state]")) {
            expect({ text: read.text, enough: read.ratio >= 4.5 }).toEqual({ text: read.text, enough: true });
          }
          // A shell command launched with a command stands it whole as its note, wrapped rather than cut.
          expect(await line.nth(1).locator("[data-background-note]").innerText()).toBe(COMMAND);

          // The agency's word that a task ended, for this room, reads the list again at once.
          const ends = async (task: string): Promise<void> => {
            room.end(task);
            await page.evaluate(
              ({ chatId, task }) =>
                window.playAgency({
                  id: 9,
                  kind: "background-work.ended",
                  at: Date.now(),
                  data: { task, kind: "subagent", description: "", command: null, roomId: chatId, agentName: "agent-a", launchedAt: Date.now() - 120_000, status: "completed" }
                }),
              { chatId: CHAT, task }
            );
          };
          const before = room.reads();

          // The subagent's end takes its line away and leaves the list open on the shell command's.
          await ends("a1");
          await page.waitForFunction(() => document.querySelectorAll("[data-room-background-list] li").length === 1, null, { timeout: 15_000 });
          expect(room.reads()).toBeGreaterThan(before);
          expect(await line.getAttribute("data-background-kind")).toBe("shell");
          expect(await line.isVisible()).toBe(true);
          if (!viewport.phone) expect(await page.locator("[data-room-background]").getAttribute("aria-label")).toBe(wording("room.aria.background_open", { n: "1" }));

          // The last line's end closes the list, and its button goes.
          await ends("b2");
          await line.waitFor({ state: "detached", timeout: 15_000 });
          await page.locator("[data-room-background]").waitFor({ state: "detached", timeout: 15_000 });
        } finally {
          await room.context.close();
        }
      }, 120_000);
    }
  }

  // The acts a line offers, driven: a shell's output opens on its last lines and reads the whole log in their place, a
  // subagent's stop asks first, saying that the supervisor's program ends with it, and goes through only once asked
  // through, and a job's link opens its item on the TODO panel. On a phone the output opens as a drawer that Back closes.
  for (const viewport of WIDTHS) {
    test(`acts on its lines: reads a shell's output, stops a subagent once asked, opens a job's item, ${viewport.width}px wide`, async () => {
      const room = await open(viewport, "light");
      const asked = { output: [] as string[], stops: [] as string[] };

      // Registered after the room's own routes, so these answer first: a job joins the list, and the output and the
      // stop answer as the console's server would.
      await room.context.route(new RegExp(`/api/rooms/${CHAT}/background$`), (route) =>
        route.fulfill({
          json: {
            calls: [
              { id: "background-work:a1", kind: "subagent", tool: "subagent", note: DESCRIPTION, everySeconds: null, until: null, agent: "agent-a", startedAt: room.launchedAt, status: "running", stop: "program", output: true, item: null },
              { id: "background-work:b2", kind: "shell", tool: "shell", note: COMMAND, everySeconds: null, until: null, agent: "agent-a", startedAt: room.launchedAt + 60_000, status: "running", stop: "alone", output: true, item: null },
              { id: "job:7", kind: "job", tool: "job", note: null, everySeconds: null, until: null, agent: "worker-a", startedAt: room.launchedAt + 120_000, status: "running", stop: "alone", output: false, item: { id: 77, title: "Check the archive" } }
            ]
          }
        })
      );
      await room.context.route(new RegExp(`/api/rooms/${CHAT}/background/[^/]+/output`), (route) => {
        const all = new URL(route.request().url()).searchParams.has("all");

        asked.output.push(all ? "all" : "last");
        return route.fulfill({ json: all ? { lines: ["first line", "middle line", "last line"], more: false, running: true } : { lines: ["last line"], more: true, running: true } });
      });
      await room.context.route(new RegExp(`/api/rooms/${CHAT}/background/[^/]+/stop`), (route) => {
        asked.stops.push(decodeURIComponent(new URL(route.request().url()).pathname.split("/").at(-2)!));
        return route.fulfill({ json: { ended: [{ id: "background-work:a1", kind: "subagent", tool: "subagent", note: DESCRIPTION }, { id: "background-work:b2", kind: "shell", tool: "shell", note: COMMAND }] } });
      });

      const page = await room.context.newPage();
      const line = page.locator("[data-room-background-list] li");
      // The list opened again where an act closed it.
      const reopen = async (): Promise<void> => {
        if (!(await line.first().isVisible())) await openList(page, viewport.phone, 3);
      };

      try {
        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
        await openList(page, viewport.phone, 3);
        await line.nth(2).waitFor({ timeout: 5_000 });

        // A job stands its item and offers its link and its stop, and no output.
        expect(await line.nth(2).locator("[data-background-item]").innerText()).toBe("#77 Check the archive");
        expect(await line.nth(2).locator("[data-background-acts] [aria-label]").evaluateAll((acts) => acts.map((act) => act.getAttribute("aria-label")))).toEqual([
          wording("room.action.background_item"),
          wording("room.action.background_stop")
        ]);

        // The shell's output: its last lines first, said as the last of more, then the whole log in their place.
        await line.nth(1).locator("[data-background-output]").click();
        const lines = page.locator("[data-background-output-lines]");

        await lines.waitFor({ timeout: 10_000 });
        expect(await lines.innerText()).toBe("last line");
        expect(await page.locator("[data-background-output-last]").innerText()).toBe(wording("room.message.background_output_last", { n: "1" }));
        await page.locator("[data-background-output-all]").click();
        await page.waitForFunction(() => document.querySelector("[data-background-output-lines]")?.textContent === "first line\nmiddle line\nlast line", null, { timeout: 10_000 });
        expect(asked.output).toEqual(["last", "all"]);
        // Its whole log asked for, the button that asks for it goes, and the read again stays while the work runs.
        expect(await page.locator("[data-background-output-all]").count()).toBe(0);
        expect(await page.locator("[data-background-output-refresh]").isVisible()).toBe(true);

        // It closes, by Back on a phone, by Escape on a desk, leaving the room where it stood.
        if (viewport.phone) await page.goBack();
        else await page.keyboard.press("Escape");
        await lines.waitFor({ state: "detached", timeout: 10_000 });
        expect(new URL(page.url()).pathname).toBe(new URL(`${origin}/rooms/${CHAT}`).pathname);

        // The subagent's stop asks first, saying the supervisor's program ends with it; cancelled, nothing is stopped.
        await reopen();
        await line.first().locator("[data-background-stop]").click();
        const question = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: wording("room.title.background_stop") });

        await question.waitFor({ timeout: 10_000 });
        expect((await question.innerText()).replace(/\s/g, "")).toContain(wording("room.message.background_stop_program").replace(/\s/g, ""));
        await question.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await question.waitFor({ state: "detached", timeout: 10_000 });
        expect(asked.stops).toEqual([]);

        // Asked through, it stops that line alone and says what ended with it.
        await reopen();
        await line.first().locator("[data-background-stop]").click();
        await question.waitFor({ timeout: 10_000 });
        await question.getByRole("button", { name: wording("room.action.background_stop"), exact: true }).click();
        await page.getByText(wording("room.message.background_ended_with", { names: `${wording("room.label.background_shell")} · ${COMMAND}` }), { exact: false }).waitFor({ timeout: 10_000 });
        expect(asked.stops).toEqual(["background-work:a1"]);

        // The job's link opens its item on the TODO panel.
        await reopen();
        await line.nth(2).locator("[data-background-open-item]").click();
        await page.waitForURL((url) => url.searchParams.get("todo") === "77", { timeout: 10_000 });
      } finally {
        await room.context.close();
      }
    }, 120_000);
  }
});

// A subagent's output is its log in the agent log view: it opens before anything is written, takes the lines as they
// are written with nothing pressed, and stands at its newest one under the title (docs/web.md, the room screen's list
// of what is under way).
describe.skipIf(!origin || !touchReady())("a subagent's log", () => {
  for (const viewport of WIDTHS) {
    test(`opens in the agent log view and follows the lines as they are written, ${viewport.width}px wide`, async () => {
      const room = await open(viewport, "light");
      const written: { id: number }[] = [];
      const write = (words: string): void => {
        const id = written.length + 1;

        written.push({ id, agent: "agent-a", run: "a1", chatId: CHAT, at: Math.floor(room.launchedAt / 1_000) + id, kind: "text", name: null, tool: null, parent: null, ref: null, state: null, truncated: false, text: words, patches: [], patchesMore: 0 } as { id: number });
      };

      await room.context.route(new RegExp(`/api/rooms/${CHAT}/background/[^/]+/log`), (route) => {
        const after = Number(new URL(route.request().url()).searchParams.get("after") ?? 0);

        return route.fulfill({ json: { lines: written.filter((one) => one.id > after), hasMore: false } });
      });

      try {
        const page = await room.context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
        await openList(page, viewport.phone);
        await page.locator("[data-room-background-list] li").first().locator("[data-background-output]").click();

        const dialog = page.getByRole("dialog").filter({ hasText: wording("room.title.background_output") });

        const none = dialog.getByText(wording("agents.status.no_log"));

        await none.waitFor({ timeout: 15_000 });
        // An empty log's line stands in the middle of the sheet, not at the head of its body. Both boxes are read at
        // once, since the drawer may still be sliding.
        const middle = await none.evaluate((line) => {
          const sheet = line.closest('[role="dialog"]')!.getBoundingClientRect();
          const box = line.getBoundingClientRect();

          return (box.top + box.height / 2 - sheet.top) / sheet.height;
        });

        expect(middle).toBeGreaterThan(0.4);
        expect(middle).toBeLessThan(0.7);

        for (let step = 1; step <= 40; step += 1) write(`Checked file ${step}`);

        const rows = dialog.locator("[data-agent-log] [data-log-row]");

        await rows.filter({ hasText: "Checked file 40" }).waitFor({ timeout: 15_000 });
        write("All checksums match");

        const newest = rows.filter({ hasText: "All checksums match" });

        await newest.waitFor({ timeout: 15_000 });
        expect(await rows.count()).toBe(41);
        expect(await dialog.locator("[data-background-output-lines], [data-background-output-refresh]").count()).toBe(0);

        // The newest line stands inside the dialog, under its title, and the lines scroll in one box no wider than it.
        const box = (await dialog.boundingBox())!;
        const title = (await dialog.getByText(wording("room.title.background_output")).boundingBox())!;
        const line = (await newest.boundingBox())!;

        expect(title.y).toBeGreaterThanOrEqual(box.y);
        expect(line.y).toBeGreaterThanOrEqual(title.y + title.height);
        expect(line.y + line.height).toBeLessThanOrEqual(Math.min(box.y + box.height, viewport.height) + 1);
        expect(
          await dialog.locator("[data-agent-log]").evaluate((log) => {
            const scrolls: { wide: boolean }[] = [];

            for (let one = log.parentElement; one !== null && one.getAttribute("role") !== "dialog"; one = one.parentElement) {
              if (/(auto|scroll)/.test(getComputedStyle(one).overflowY)) scrolls.push({ wide: one.scrollWidth > one.clientWidth });
            }

            return scrolls;
          })
        ).toEqual([{ wide: false }]);

        if (viewport.phone) await page.goBack();
        else await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await room.context.close();
      }
    }, 120_000);
  }
});

// A job of the room that waits on something, beside one at work: the waiting one stands a still pending mark where
// the working one turns its own, how long the wait has stood counted from when it began, and the wait's own words
// under its head, inside the list's width; and the agency's word that the job changed takes the wait away with no
// reload (docs/web.md, the room screen's list of what is under way).
describe.skipIf(!origin || !touchReady())("a job of the room that waits on something", () => {
  for (const viewport of WIDTHS) {
    test(`says what it waits for and since when, apart from a job at work, and lets it go as the job changes, ${viewport.width}px wide`, async () => {
      const room = await open(viewport, "light");
      // The job started long ago; its wait for a seat began two and a half minutes ago.
      const waitedFrom = Date.now() - 150_000;
      let waits = true;
      let reads = 0;

      await room.context.route(new RegExp(`/api/rooms/${CHAT}/background$`), (route) => {
        reads += 1;

        return route.fulfill({
          json: {
            calls: [
              {
                id: "job:9", kind: "job", tool: "job", note: null, everySeconds: null, until: null, agent: "worker-a", startedAt: room.launchedAt, status: "running", stop: "alone", output: false,
                item: { id: 51, title: "Waiting item" },
                waiting: waits ? { for: "seat", since: waitedFrom, resting: null, seat: "worker-03", checkout: null, service: null, question: null, parked: null, waits: [] } : null
              },
              { id: "job:10", kind: "job", tool: "job", note: null, everySeconds: null, until: null, agent: "worker-b", startedAt: room.launchedAt, status: "running", stop: "alone", output: false, item: { id: 52, title: "Working item" }, waiting: null }
            ]
          }
        });
      });

      try {
        const page = await room.context.newPage();

        await page.goto(`${origin}/rooms/${CHAT}`, { waitUntil: "load" });
        await openList(page, viewport.phone);

        const waiting = page.locator('[data-room-background-list] li[data-background-kind="job"]').filter({ hasText: "Waiting item" });
        const working = page.locator('[data-room-background-list] li[data-background-kind="job"]').filter({ hasText: "Working item" });
        const words = waiting.locator("[data-background-wait]");

        await words.waitFor({ timeout: 15_000 });

        // The wait's words, the kind's and the seat it names, as an agent's row says them.
        expect((await words.innerText()).trim()).toBe(`${wording("todo.label.job_wait_seat")} · worker-03`);
        expect(await working.locator("[data-background-wait]").count()).toBe(0);

        // Told apart by their marks: the waiting one's stands still on a glyph of its own, the working one's turns.
        const markOf = (line: typeof waiting, selector: string) =>
          line.locator(selector).first().evaluate((one) => {
            const style = getComputedStyle(one);

            return { glyph: style.maskImage || style.webkitMaskImage, spins: style.animationName !== "none" };
          });
        const still = await markOf(waiting, "[data-background-wait-mark]");
        const turning = await markOf(working, ".animate-spin");

        expect(still.glyph).not.toBe("none");
        expect(still.glyph).not.toBe(turning.glyph);
        expect(still.spins).toBe(false);

        // How long it has stood is the wait's, a few minutes, where the job at work beside it says its own days.
        const stood = await waiting.locator("[data-background-state]").innerText();
        const ran = await working.locator("[data-background-state]").innerText();

        expect(stood).not.toBe(ran);
        expect(Number(/\d+/.exec(stood)?.[0])).toBeLessThanOrEqual(3);

        // The words wrap inside the line, and the line inside the list: nothing runs past what a finger reaches.
        const listBox = (await page.locator("[data-room-background-list]").boundingBox())!;
        const wordsBox = (await words.boundingBox())!;

        expect(wordsBox.x + wordsBox.width).toBeLessThanOrEqual(listBox.x + listBox.width + 1);
        expect(wordsBox.x).toBeGreaterThanOrEqual(listBox.x - 1);

        // The agency's word that the job changed reads the list again at once, and the wait leaves its line.
        const before = reads;

        waits = false;
        await page.evaluate(
          ({ chatId }) => window.playAgency({ id: 11, kind: "job.changed", at: Date.now(), data: { id: 9, itemId: 51, roomId: chatId, state: "running", startedAt: Date.now() - 600_000 } }),
          { chatId: CHAT }
        );
        await words.waitFor({ state: "detached", timeout: 15_000 });
        expect(reads).toBeGreaterThan(before);
        expect(await waiting.locator(".animate-spin").count()).toBe(1);
      } finally {
        await room.context.close();
      }
    }, 120_000);
  }
});
