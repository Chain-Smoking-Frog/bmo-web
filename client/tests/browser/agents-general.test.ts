import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { platformTabs, sectionsShown } from "./platform-tabs";
import { wording } from "../../apps/web/shared/wording";
import { carryByMouse, carryMarks, centre, leaveFocus, past, pickUp, standingStill } from "./row-carry";
import { BROWSER_HOOK_MS, fingerOn, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

// The agent management screen's tabs (docs/web.md, 「Agent management screen」): the reader's own agents, the roles and
// the repositories each stand as one shared settings table with every row the agency answers, filling its box with the
// room its columns leave standing as one empty column at the right edge, and a column's width dragged moves that
// column alone — every other column keeps the width it stood at and the empty column gives or takes the difference.
// It drives the console tests/support/browser-console.ts stands up; the suite stands up no console, so there it
// skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agents-general", password: "fixture-password-2301" };

let browser: Browser | null = null;
let cookie = "";

// What `read` answers once it holds, read again until it does or the time is up.
async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();

  while (!holds(value) && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 50));
    value = await read();
  }

  return value;
}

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

describe.skipIf(!origin || !touchReady())("the agent management screen's tabs", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`stand every supervisor, role and repository as a row, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        // The administrator's own supervisors stand in their own agents table at their own node.
        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
        await page.locator('[data-own-supervisor="agent-a"]').waitFor({ timeout: 15_000 });
        expect(await page.locator('[data-own-supervisor="agent-c"]').count()).toBe(1);
        expect(await sectionsShown(page)).toEqual(["agents"]);

        // The platform's agent sections stand on the organisation screen's pages: the roles on the policies page, the
        // repositories on a page of their own, the models and their files on the supply page.
        await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
        await page.locator("#setting-role-worker").waitFor({ timeout: 15_000 });

        const shown = await platformTabs(page);

        for (const key of ["agents.label.tab_repositories", "organization.label.page_supply"]) expect(shown).toContain(wording(key));
        for (const name of ["seeker", "producer", "builder", "scout", "voyager"]) expect(await page.locator(`#setting-role-${name}`).count()).toBe(1);

        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
        await page.locator("#setting-repository-repo-a").waitFor({ timeout: 15_000 });
        expect(await page.locator("#setting-repository-repo-c").count()).toBe(1);

        // The page itself never scrolls sideways; a wide table scrolls inside its own box.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

        // Every table fills its box: at a phone's width its columns pass the box, the empty column stands at no width
        // and the table scrolls sideways; wider, the empty column takes what the columns leave.
        const filled = await page.locator("[data-settings-table]").first().evaluate(fillOf);

        expect(filled.table).toBeGreaterThanOrEqual(filled.box);
        expect(filled.drawn).toEqual({ head: true, rows: true, named: false });
        expect(filled.handles).toBe(filled.heads);
        if (phone) expect({ filler: filled.filler, scrolls: filled.scrolls, table: filled.table }).toEqual({ filler: 0, scrolls: true, table: filled.columns });
        else expect(filled.filler).toBe(Math.max(0, filled.box - filled.columns));
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`offer the administrator a supervisor's add and its delete in their own agents, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
        await page.locator('[data-own-supervisor="agent-c"]').waitFor({ timeout: 15_000 });

        // The add stands in the table's head inside the screen's width, nothing standing over it.
        const add = page.locator("[data-own-agent-add]");
        const box = (await add.boundingBox())!;

        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await add.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

          return top !== null && (element === top || element.contains(top));
        })).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

        // It opens the add's window, where the supervisor kind chosen asks for a supervisor's own fields; changed only by that
        // choice the window asks before it closes, and kept open on the question's way out.
        if (phone) await add.tap();
        else await add.click();
        await page.locator("[data-agent-add-form]").waitFor({ timeout: 10_000 });

        const kind = page.locator("[data-agent-add-kind]");

        if (phone) await kind.tap();
        else await kind.click();

        const supervisor = page.getByRole("option", { name: wording("agents.label.column_supervisor"), exact: true });

        await supervisor.waitFor({ timeout: 10_000 });
        if (phone) await supervisor.tap();
        else await supervisor.click();
        await page.locator("[data-agent-add-key]").waitFor({ timeout: 10_000 });
        // The picker's list stands as the top layer until it has closed, and an Escape before then is its own.
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await page.keyboard.press("Escape");

        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await discard.waitFor({ timeout: 10_000 });
        if (phone) await discard.tap();
        else await discard.click();
        await page.locator("[data-agent-add-form]").waitFor({ state: "detached", timeout: 10_000 });

        // A supervisor's row menu holds its delete.
        const menu = page.locator('tr:has([data-own-supervisor="agent-c"]) [data-own-supervisor-menu]');

        if (phone) await menu.tap();
        else await menu.click();
        await page.getByRole("menuitem", { name: wording("common.action.delete") }).waitFor({ timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  test("move only the dragged column, every other one keeping its width", async () => {
    const context = await browser!.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
      await page.locator('[data-own-supervisor="agent-a"]').waitFor({ timeout: 15_000 });
      // The reader's own agents table, named by its mark.
      const heads = page.locator("[data-own-agents-table]").locator("thead > tr > th");
      const widths = async (): Promise<number[]> =>
        await heads.evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().width)));
      // The widths as they stand once every cell's words have been read in.
      let before = await widths();

      for (let settled = false; !settled; ) {
        await page.waitForTimeout(300);

        const now = await widths();

        settled = JSON.stringify(now) === JSON.stringify(before);
        before = now;
      }
      // The table fills its box: columns narrower than the box leave the room to the empty column, last in every
      // row with no name and no edge to drag, and columns wider than it scroll sideways in the box — the region
      // beside the organisation tree is narrower than a screen standing alone.
      const filled = await page.locator("[data-own-agents-table]").evaluate(fillOf);

      expect(filled.table).toBeGreaterThanOrEqual(filled.box);
      expect(filled.filler).toBe(Math.max(0, filled.box - filled.columns));
      expect(filled.drawn).toEqual({ head: true, rows: true, named: false });
      expect(filled.handles).toBe(filled.heads);
      expect(filled.scrolls).toBe(filled.columns > filled.box);

      // The role's column, past the name: the last the fitting table leaves out, so it stands at any width.
      const DRAGGED = 1;
      const edge = heads.nth(DRAGGED).getByRole("separator");
      const box = (await edge.boundingBox())!;

      // A first drag holds every width, then widens the role's column by 40 pixels.
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();

      const after = await widths();
      const moved = (await edge.boundingBox())!;

      // The edge follows the pointer: the column widens by what the pointer moved, the title and every other column
      // standing as they stood.
      expect(after[DRAGGED]).toBe(before[DRAGGED]! + 40);
      expect(Math.round(moved.x - box.x)).toBe(40);
      expect(after.filter((_, index) => index !== DRAGGED)).toEqual(before.filter((_, index) => index !== DRAGGED));

      // The table still fills its box: the empty column at its right edge gave up what room it held to the 40 pixels the
      // column took, and past it the table grows.
      const held = await page.locator("[data-own-agents-table]").evaluate(fillOf);

      expect(held.table).toBeGreaterThanOrEqual(held.box);
      expect(held.filler).toBe(Math.max(0, held.box - held.columns));
      expect(held.columns).toBe(filled.columns + 40);
    } finally {
      await context.close();
    }
  }, 60_000);

  for (const [width, height, phone] of [[1280, 260, false], [360, 400, true]] as const) {
    test(`scroll each page up and down in one box, a table of a page of several sideways in its own with its head held at the page's top, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      // Rows enough to run past the box at every size, so the box the page scrolls in has something to scroll.
      await context.route(/\/api\/repositories$/, async (route) => {
        const answer = await (await route.fetch()).json();
        const more = Array.from({ length: 12 }, (_, index) => ({ ...answer[0], name: `repo-more-${index}` }));

        await route.fulfill({ json: [...answer, ...more] });
      });

      try {
        const page = await context.newPage();

        // A page of one table scrolls in the table's own box alone; the body around it stands still.
        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
        await page.locator("#setting-repository-repo-a").waitFor({ timeout: 15_000 });
        expect(await page.locator("[data-settings-table]").first().evaluate(scrollersAbove)).toEqual({ scrollers: 1, body: "hidden" });

        // The policies page, of several sections, scrolls up and down in its body, the roles' table sideways in its own
        // box, and its head stands at the body's top as its rows pass, inside the panel's edge.
        await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
        await page.locator("#setting-role-worker").waitFor({ timeout: 15_000 });

        for (const table of ["[data-settings-table]:has(#setting-role-worker)"]) {
          const stuck = await page.locator(table).evaluate(async (root) => {
            let body = root.parentElement!;

            while (!["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement!;

            const head = root.querySelector("thead")!;

            // Scrolled a little way into the table, its head's own place gone past the body's top.
            body.scrollTop += root.getBoundingClientRect().top - body.getBoundingClientRect().top + 20;
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

            // Scrolled sideways in its own box, the head goes with its columns and stays held.
            root.scrollLeft = 40;
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

            return {
              sideways: getComputedStyle(root).overflowX,
              gap: Math.round(head.getBoundingClientRect().top - body.getBoundingClientRect().top),
              body: getComputedStyle(body).overflowY,
              inside: root.getBoundingClientRect().right <= body.getBoundingClientRect().right + 0.5 && body.scrollWidth <= body.clientWidth,
              aligned: Math.round(head.getBoundingClientRect().left - root.querySelector("tbody")!.getBoundingClientRect().left)
            };
          });

          expect({ table, ...stuck }).toEqual({ table, sideways: "auto", gap: 0, body: "auto", inside: true, aligned: 0 });
        }

        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`hold a role's provider prompts in its dialog, a box for each provider of its line and for one it still holds, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      // A role on the search line holding a text for a provider whose program no longer carries that line.
      const held = {
        name: "voyager", label: "Voyager", description: null, prompt: null, bundles: [], skills: null, line: "search", agents: [], roads: [],
        maxConcurrent: 0, running: 0, waiting: 0, provider: null, waitingFor: null, providerPrompts: { registered: "text-held" }, promptFollowsRelease: true, promptDiffersFromRelease: false, providerPromptsFollowing: [], providerPromptsDiffering: []
      };
      const sent: unknown[] = [];

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/roles$/, (route) => route.fulfill({ json: { roles: [held], bundles: [], skills: [], lines: ["worker", "search"] } }));
      await context.route(/\/api\/roles\/voyager$/, async (route) => {
        sent.push(route.request().postDataJSON());

        await route.fulfill({ json: held });
      });

      try {
        const page = await context.newPage();

        await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
        await page.locator("tr:has(#setting-role-voyager) [data-row-settings]").click({ timeout: 15_000 });

        const dialog = page.getByRole("dialog");
        const boxes = dialog.locator("[data-provider-prompts] textarea");

        // The providers whose program carries the search line, in the agency's order, then the one the role still holds.
        await boxes.nth(2).waitFor({ timeout: 10_000 });
        expect(await boxes.evaluateAll((all) => all.map((one) => one.closest("[data-provider-prompt]")?.getAttribute("data-provider-prompt")))).toEqual([
          "claude-code",
          "deepseek",
          "registered"
        ]);
        // Each box is named by its provider's word, the one its field's label shows, and the held text stands in its own.
        const word = (await dialog.locator(`label[for="${await boxes.nth(2).getAttribute("id")}"]`).innerText()).trim();

        expect(await dialog.getByRole("textbox", { name: wording("agents.aria.provider_prompt_of", { provider: word }) }).inputValue()).toBe("text-held");

        // Every box stands inside the dialog's width.
        const inside = await dialog.locator("[data-provider-prompts]").evaluate((list) => {
          const frame = list.closest("[role=dialog]")!.getBoundingClientRect();

          return [...list.querySelectorAll("textarea")].every((one) => {
            const box = one.getBoundingClientRect();

            return box.left >= frame.left && box.right <= frame.right;
          });
        });

        expect(inside).toBe(true);

        // A box opened and left empty is no change; a text written and one emptied are, and go in one save.
        const save = dialog.getByRole("button", { name: wording("common.action.save") });

        await boxes.nth(1).fill("");
        expect(await save.isDisabled()).toBe(true);
        await boxes.nth(0).fill("text-a");
        await boxes.nth(2).fill("");
        await save.click();
        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ providerPrompts: { "claude-code": "text-a", registered: null } });
      } finally {
        await context.close();
      }
    }, 60_000);

    test(`switch in a role's dialog whether its agents follow their asker, its change sent alone, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");
      let followsAsker = true;
      const role = () => ({
        name: "voice", label: "Voice", description: null, prompt: null, providerPrompts: {}, promptFollowsRelease: true, promptDiffersFromRelease: false, providerPromptsFollowing: [], providerPromptsDiffering: [], bundles: [], skills: null, line: "worker", agents: [], roads: [],
        maxConcurrent: 0, followsAsker, running: 0, waiting: 0, provider: null, waitingFor: null
      });
      const sent: unknown[] = [];

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/roles$/, (route) => route.fulfill({ json: { roles: [role()], bundles: [], skills: [], lines: ["worker"] } }));
      await context.route(/\/api\/roles\/voice\/sessions/, (route) => route.fulfill({ json: { items: [], more: false } }));
      await context.route(/\/api\/roles\/voice$/, async (route) => {
        const body = route.request().postDataJSON() as { followsAsker?: boolean };

        sent.push(body);
        followsAsker = body.followsAsker ?? followsAsker;
        await route.fulfill({ json: role() });
      });

      try {
        const page = await context.newPage();
        const discard = () => page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await page.goto(`${origin}/organization?company=platform&tab=roles`, { waitUntil: "load" });
        await page.locator("tr:has(#setting-role-voice) [data-row-settings]").click({ timeout: 15_000 });

        const roleDialog = page.getByRole("dialog");
        const follows = roleDialog.getByRole("switch", { name: wording("agents.label.agent_follows"), exact: true });

        await follows.waitFor({ timeout: 10_000 });
        expect(await follows.getAttribute("aria-checked")).toBe("true");
        await follows.click();
        // Switched and closed, it asks; Back on the question leaves the switch as it was turned.
        await page.keyboard.press("Escape");
        await discard().waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");
        await discard().waitFor({ state: "detached", timeout: 10_000 });
        expect(await follows.getAttribute("aria-checked")).toBe("false");
        await roleDialog.getByRole("button", { name: wording("common.action.save"), exact: true }).click();
        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ followsAsker: false });
      } finally {
        await context.close();
      }
    }, 60_000);
  }

  test("stand every column of the own agents table at its own width, the room left over one empty column at the table's edge", async () => {
    const context = await browser!.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    try {
      const page = await context.newPage();

      await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
      await page.locator("[data-own-agents-table] tbody tr").first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(500);

      for (const [table, title] of [["[data-own-agents-table]", 0]] as const) {
        // The widths as the table stands, then as it stands while its content is measured, every column at what its
        // name and widest cell take whole: no column stands wider than its content, the title's included, a column
        // under a ceiling stands narrower only where its content passes it, and the table is as wide as its columns or
        // its box, whichever is wider. The empty column is not drawn while the content is measured.
        const widths = await page.locator(table).evaluate((root) => {
          const heads = [...root.querySelectorAll<HTMLElement>(":scope > table > thead > tr > th")];
          const read = () => heads.map((head) => Math.round(head.getBoundingClientRect().width));
          const standing = read();

          root.setAttribute("data-measuring", "");

          const own = read();
          const measuredFiller = getComputedStyle(heads[0]!.parentElement!, "::after").display;

          root.removeAttribute("data-measuring");

          const folded = heads.map((head) => head.classList.contains("settings-folded"));

          return { standing, own, folded, measuredFiller, box: root.clientWidth, table: Math.round(root.querySelector("table")!.getBoundingClientRect().width) };
        });
        const sum = widths.standing.reduce((all, one) => all + one, 0);

        expect({ table, width: Math.abs(widths.table - Math.max(sum, widths.box)) <= widths.standing.length }).toEqual({ table, width: true });
        expect({ table, measuredFiller: widths.measuredFiller }).toEqual({ table, measuredFiller: "none" });
        expect({ table, title: Math.abs(widths.standing[title]! - widths.own[title]!) <= 1 }).toEqual({ table, title: true });
        // A column the fitting table leaves out stands at no width.
        for (const [index, width] of widths.standing.entries()) {
          if (widths.folded[index]) {
            expect({ table, index, width }).toEqual({ table, index, width: 0 });
            continue;
          }
          expect({ table, index, fits: width <= widths.own[index]! + 1 && width >= Math.min(widths.own[index]!, 240) }).toEqual({ table, index, fits: true });
        }
      }
    } finally {
      await context.close();
    }
  }, 60_000);
});

// How a settings table fills its box, in whole pixels: the box's inner width, the table's, its columns' together, and
// the empty column's, the room between the last column's right edge and the table's; whether that column is drawn in
// the head's row and every body row and holds no words; how many names and edges to drag the head carries; and
// whether the box scrolls sideways.
function fillOf(root: Element): {
  box: number;
  table: number;
  columns: number;
  filler: number;
  drawn: { head: boolean; rows: boolean; named: boolean };
  heads: number;
  handles: number;
  scrolls: boolean;
} {
  const table = root.querySelector(":scope > table")!;
  const heads = [...table.querySelectorAll<HTMLElement>(":scope > thead > tr > th")];
  const rows = [...table.querySelectorAll<HTMLElement>(":scope > tbody > tr")];
  const edge = table.getBoundingClientRect();
  // The columns' widths added up: the row's presses stand pinned at the box's edge, so where a column is drawn says
  // nothing of how wide the columns lay out.
  const columns = heads.reduce((sum, head) => sum + head.getBoundingClientRect().width, 0);
  const filler = (row: Element) => getComputedStyle(row, "::after");

  return {
    box: root.clientWidth,
    table: Math.round(edge.width),
    columns: Math.round(columns),
    filler: Math.round(edge.width - columns),
    drawn: {
      head: filler(heads[0]!.parentElement!).display === "table-cell",
      rows: rows.length > 0 && rows.every((row) => filler(row).display === "table-cell"),
      named: [heads[0]!.parentElement!, ...rows].some((row) => filler(row).content !== '""')
    },
    heads: heads.length,
    handles: table.querySelectorAll('thead [role="separator"]').length,
    scrolls: root.scrollWidth > root.clientWidth
  };
}

// Which scrolling boxes stand between a table's first row and the page: the table's own alone, the body around it
// not scrolling.
function scrollersAbove(root: Element): { scrollers: number; body: string } {
  let scrollers = 0;

  for (let at: Element | null = root.querySelector("tbody tr"); at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);

    if ((style.overflowY === "auto" || style.overflowY === "scroll") && at.scrollHeight > at.clientHeight) scrollers += 1;
  }

  return { scrollers, body: getComputedStyle(root.closest("section")!.parentElement!).overflowY };
}

// The repositories as the agency would keep them, `repo-a` holding the prefix documents a save last sent, so the
// order a drag saved is the order a reload reads again.
async function keptPrefixDocuments(context: BrowserContext, documents: string[]): Promise<{ saves: Record<string, unknown>[] }> {
  let kept = documents;
  const saves: Record<string, unknown>[] = [];
  const withKept = (repository: Record<string, unknown>) => (repository.name === "repo-a" ? { ...repository, prefixDocuments: kept } : repository);

  await context.route(/\/api\/repositories(\/repo-a)?$/, async (route) => {
    const answer = await route.fetch({ method: "GET", url: route.request().url().replace(/\/repo-a$/, "") });
    const listed = ((await answer.json()) as Record<string, unknown>[]).map(withKept);

    if (route.request().method() !== "PATCH") return await route.fulfill({ json: listed });

    const body = route.request().postDataJSON() as Record<string, unknown>;

    saves.push(body);
    kept = (body.prefixDocuments as string[] | undefined) ?? kept;
    await route.fulfill({ json: listed.map(withKept).find((one) => one.name === "repo-a") });
  });

  return { saves };
}

// `repo-a`'s dialog opened from its row, and the sortable list its prefix documents stand in.
async function openPrefixDocuments(page: Page): Promise<Locator> {
  await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
  await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click({ timeout: 15_000 });

  const dialog = page.getByRole("dialog");

  await dialog.locator("[data-prefix-document]").first().waitFor({ timeout: 15_000 });

  return dialog.locator("[data-sortable-list]", { has: page.locator("[data-prefix-document]") });
}

async function prefixOrder(list: Locator): Promise<string[]> {
  return await list.locator("[data-prefix-document]").evaluateAll((rows) => rows.map((row) => row.querySelector(".font-mono")!.textContent!.trim()));
}

// The handle of the row standing a document, named for the path it carries.
function prefixHandle(list: Locator, path: string): Locator {
  return list.getByRole("button", { name: wording("common.aria.move_named", { name: path }), exact: true });
}

// Which element the keyboard answers.
async function focused(page: Page): Promise<string> {
  return await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
}

// Saved with the dialog's one save, the dialog closes and the screen loaded afresh reads the list again.
async function savedAndReread(page: Page, saves: Record<string, unknown>[]): Promise<Locator> {
  await page.getByRole("dialog").getByRole("button", { name: wording("common.action.save"), exact: true }).click();
  await until(async () => saves.length, (count) => count > 0);
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 15_000 });
  await page.reload({ waitUntil: "load" });

  return await openPrefixDocuments(page);
}

// A repository's prefix documents are the layer's sortable list in its settings dialog (docs/web.md, 「Changing an
// order」): the mouse carries a document up, the others sliding to make room while it is held; the keys pick one up
// with Space, move it with the arrows and set it down with Space, the focus resting on its handle; a finger carries
// one by a long press on its handle. The order a carry leaves goes out with the dialog's one save and stands after a
// reload.
describe.skipIf(!origin || !touchReady())("a repository's prefix document carried by its handle", () => {
  const DOCUMENTS = ["docs/a.md", "docs/b.md", "docs/c.md"];

  test("with the mouse and the keys lands where it is set down, and the order saved stands after a reload", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    const { saves } = await keptPrefixDocuments(context, DOCUMENTS);

    try {
      const page = await context.newPage();
      let list = await openPrefixDocuments(page);

      expect(await prefixOrder(list)).toEqual(DOCUMENTS);

      // The last carried up past the first: while held it alone stands carried, lifted above its own place, and the
      // two documents it passed have slid down to make room.
      const held = await carryByMouse(page, await centre(prefixHandle(list, "docs/c.md")), await past(list.locator("[data-prefix-document]").first(), -1), async () => await carryMarks(list, { carried: [2], shifts: [1, 1, -1] }));

      expect(held).toEqual({ carried: [2], shifts: [1, 1, -1] });
      expect(await until(async () => await prefixOrder(list), (now) => now[0] === "docs/c.md")).toEqual(["docs/c.md", "docs/a.md", "docs/b.md"]);
      expect(await carryMarks(list, { carried: [], shifts: [0, 0, 0] })).toEqual({ carried: [], shifts: [0, 0, 0] });

      // The keys carry one place too: `docs/b.md` picked up, moved up onto `docs/a.md`'s place and set down, the focus
      // resting on its handle, so the next keys answer from there and carry it back down where it stood.
      await prefixHandle(list, "docs/b.md").focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Space");
      expect(await until(async () => await prefixOrder(list), (now) => now[1] === "docs/b.md")).toEqual(["docs/c.md", "docs/b.md", "docs/a.md"]);
      expect(await until(async () => await focused(page), (label) => label === wording("common.aria.move_named", { name: "docs/b.md" }))).toBe(wording("common.aria.move_named", { name: "docs/b.md" }));

      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      expect(await until(async () => await prefixOrder(list), (now) => now[2] === "docs/b.md")).toEqual(["docs/c.md", "docs/a.md", "docs/b.md"]);

      list = await savedAndReread(page, saves);
      expect(saves).toEqual([{ prefixDocuments: ["docs/c.md", "docs/a.md", "docs/b.md"] }]);
      expect(await prefixOrder(list)).toEqual(["docs/c.md", "docs/a.md", "docs/b.md"]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("carried away and back holds no change and closes asking nothing, and carried away asks before it is thrown away", async () => {
    const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    const { saves } = await keptPrefixDocuments(context, DOCUMENTS);
    const discard = (page: Page): Locator => page.getByRole("button", { name: wording("common.action.discard"), exact: true });

    try {
      const page = await context.newPage();
      let list = await openPrefixDocuments(page);

      // `docs/a.md` carried down a place and set down, then carried back up and set down: the documents stand as the
      // dialog opened with them, so Escape closes it asking nothing.
      await pickUp(prefixHandle(list, "docs/a.md"));
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      expect(await until(async () => await prefixOrder(list), (now) => now[1] === "docs/a.md")).toEqual(["docs/b.md", "docs/a.md", "docs/c.md"]);
      await pickUp(prefixHandle(list, "docs/a.md"));
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Space");
      expect(await until(async () => await prefixOrder(list), (now) => now[0] === "docs/a.md")).toEqual(DOCUMENTS);
      await leaveFocus(page);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });
      expect(await discard(page).count()).toBe(0);

      // Carried down and left there, closing asks; Back on the question keeps the dialog and the order the carry left.
      list = await openPrefixDocuments(page);
      await pickUp(prefixHandle(list, "docs/a.md"));
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      expect(await until(async () => await prefixOrder(list), (now) => now[1] === "docs/a.md")).toEqual(["docs/b.md", "docs/a.md", "docs/c.md"]);
      await leaveFocus(page);
      await page.keyboard.press("Escape");
      await discard(page).waitFor({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await discard(page).waitFor({ state: "detached", timeout: 10_000 });
      expect(await list.locator("[data-prefix-document]").count()).toBe(3);
      expect(await prefixOrder(list)).toEqual(["docs/b.md", "docs/a.md", "docs/c.md"]);
      expect(saves).toEqual([]);
    } finally {
      await context.close();
    }
  }, 120_000);

  test("with a finger on a phone lifts by a long press on its handle, lands where it is let go, and the order saved stands after a reload", async () => {
    const context = await browser!.newContext({ ...devices["Pixel 5"], serviceWorkers: "block", reducedMotion: "reduce" });
    const at = cookie.indexOf("=");

    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

    const { saves } = await keptPrefixDocuments(context, DOCUMENTS);

    try {
      const page = await context.newPage();
      const finger = await fingerOn(page);
      let list = await openPrefixDocuments(page);

      // A finger held on the handle lifts the row and carries it rather than scrolling the dialog. The handle is
      // brought to the dialog's middle first: held at the edge of the box that scrolls the list, the list scrolls
      // under the finger as a carry near that edge does, and the rows would no longer stand where the finger goes.
      await prefixHandle(list, "docs/a.md").evaluate((handle) => handle.scrollIntoView({ block: "center" }));
      await standingStill(page);
      await finger.swipe(await centre(prefixHandle(list, "docs/a.md")), await past(list.locator("[data-prefix-document]").nth(2), 1), { holdMs: 700, steps: 14, restMs: 200 });
      expect(await until(async () => await prefixOrder(list), (now) => now[2] === "docs/a.md")).toEqual(["docs/b.md", "docs/c.md", "docs/a.md"]);

      list = await savedAndReread(page, saves);
      expect(saves).toEqual([{ prefixDocuments: ["docs/b.md", "docs/c.md", "docs/a.md"] }]);
      expect(await prefixOrder(list)).toEqual(["docs/b.md", "docs/c.md", "docs/a.md"]);
    } finally {
      await context.close();
    }
  }, 120_000);
});

// An umbrella repository (docs/web.md, the repositories tab): its row says it is one before its counts, and its
// dialog's switch offers no node checkout, the agency's refusal of one left standing said under the switch in the
// dialog's own words.
describe.skipIf(!origin || !touchReady())("an umbrella repository", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`stands as one on its row and is set in its dialog, ${width}px wide`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
      const at = cookie.indexOf("=");

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();
        const rowOf = (name: string): Locator => page.locator("tr", { has: page.locator(`#setting-repository-${name}`) });

        await page.goto(`${origin}/organization?company=platform&tab=repositories`, { waitUntil: "load" });
        await page.locator("#setting-repository-repo-u").waitFor({ timeout: 15_000 });
        expect(await rowOf("repo-u").innerText()).toContain(wording("agents.label.checkouts_value_umbrella", { held: "0", all: "1" }));

        // A repository holding no node checkout names no columns: its empty state stands alone, while the row a
        // checkout is added from still names each of its two fields, filled or empty alike.
        await page.locator("tr:has(#setting-repository-repo-b) [data-row-settings]").click();

        const empty = page.getByRole("dialog").locator("[data-repository-node-checkouts]");

        expect(await until(async () => await empty.locator("[data-node-checkout-add]").count(), (value) => value === 1, 15_000)).toBe(1);
        expect(await empty.locator("[data-node-checkout]").count()).toBe(0);
        expect(await empty.locator("[data-node-checkout-head]").count()).toBe(0);
        expect(await empty.locator("[data-node-checkout-add]").getByText(wording("agents.label.checkout_node"), { exact: true }).isVisible()).toBe(true);
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });

        await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click();

        const dialog = page.getByRole("dialog");
        const umbrella = dialog.locator("[data-repository-umbrella]");
        const nodes = dialog.locator("[data-repository-node-checkouts]");
        const addNode = nodes.getByRole("button", { name: wording("agents.action.node_checkout_add"), exact: true });

        expect(await until(async () => await addNode.count(), (value) => value === 1, 15_000)).toBe(1);

        // The list names its columns above them, each word standing above its own column, and the add row names each of
        // its fields, so a field still says what it is once filled.
        const head = nodes.locator("[data-node-checkout-head]");
        const addRow = nodes.locator("[data-node-checkout-add]");

        for (const key of ["agents.label.checkout_node", "common.label.path"] as const) {
          const named = head.getByText(wording(key), { exact: true });

          expect(await named.count()).toBe(1);
          expect(await named.isVisible()).toBe(true);

          const shown = addRow.getByText(wording(key), { exact: true });

          expect(await shown.count()).toBe(1);
          expect(await shown.isVisible()).toBe(true);
        }

        const lefts = async (one: Locator): Promise<number[]> => await one.locator("> span").evaluateAll((cells) => cells.slice(0, 2).map((cell) => Math.round(cell.getBoundingClientRect().left)));

        expect(await lefts(head)).toEqual(await lefts(nodes.locator("[data-node-checkout]").first()));

        // Turned on, no node checkout is added; the one standing stays listed.
        await umbrella.getByRole("switch").click();
        expect(await addNode.count()).toBe(0);
        expect(await nodes.innerText()).toContain(wording("agents.message.umbrella_no_node_checkouts"));
        expect(await nodes.locator("[data-node-checkout]").count()).toBe(1);

        // Saved with the node checkout still standing, the agency refuses, and the dialog says why under the switch.
        const sent = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.endsWith("/api/repositories/repo-a"));

        await dialog.getByRole("button", { name: wording("common.action.save"), exact: true }).click();
        expect((await sent).postDataJSON()).toEqual({ umbrella: true });
        await umbrella.getByText(wording("agents.error.umbrella_refused"), { exact: true }).waitFor({ timeout: 15_000 });
        expect(await umbrella.getByRole("switch").getAttribute("aria-checked")).toBe("true");

        // Turned off again, a node checkout can be added once more.
        await umbrella.getByRole("switch").click();
        expect(await addNode.count()).toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

        // Changed back, the dialog closes asking nothing; turned on and left, it asks before the change is thrown away.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });

        await page.keyboard.press("Escape");
        await umbrella.waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard.count()).toBe(0);
        await page.locator("tr:has(#setting-repository-repo-a) [data-row-settings]").click();
        await until(async () => await addNode.count(), (value) => value === 1, 15_000);
        await umbrella.getByRole("switch").click();
        await page.keyboard.press("Escape");
        await discard.click({ timeout: 10_000 });
        await umbrella.waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 60_000);
  }
});

// A supervisor's roads in its settings (docs/web.md, 「Agent management screen」, the supervisors), which hold no road
// field of their own: its roads by rank, each Claude Code road naming its account, the one in use marked; one carried by
// its drag handle to another place, one put in use with the order left as it is, one's account and advisor chosen beside
// it, one taken away by its remove button and one added from the road field under them with its account, each change sent
// to the agency at once and the list standing as it answers; worked with a mouse at a desk's width and with a finger at a
// phone's.
describe.skipIf(!origin || !touchReady())("a supervisor's roads", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`are added, carried, put in use, given an account and an advisor and removed, each sent at once, ${width}px wide`, async () => {
      const context = phone
        ? await browser!.newContext({ ...devices["Pixel 5"], viewport: { width, height }, serviceWorkers: "block" })
        : await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block" });
      const at = cookie.indexOf("=");
      const road = (provider: string, model: string, account: string | null = null) => ({ provider, account, model, effort: null, thinking: null, answerTokens: null, advisor: null, subagentModel: null });
      let roads = [{ ...road("claude-code", "claude-opus-5-5", "acct-a"), advisor: "fable" as string | null }, road("deepseek", "deepseek-flash"), road("claude-code", "claude-opus-5-5", "acct-b")];
      let roadInUse = 0;
      // The platform's shared logins, kept by their stored names, since a person's read holds no other owner's every login.
      const account = (reference: string, name: string, kind: string) => ({
        reference, provider: "claude-code", kind, name, place: 1, state: "open", owner: "none", ownerAccount: null, ownerUnit: null, ownerUnitName: null, closed: false
      });
      const sent: { method: string; path: string; body: unknown }[] = [];

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      // The supervisor as the agency answers it, listed and read alone, standing on the roads its changes left.
      // A read the page drops as the context closes is let go rather than answered.
      await context.route(/\/api\/supervisors(\/agent-a)?$/, async (route) => {
        if (route.request().method() !== "GET") return await route.fallback();

        const withRoads = (one: Record<string, unknown>) => (one.name === "agent-a" ? { ...one, roads, roadInUse } : one);

        try {
          const answer = (await (await route.fetch()).json()) as Record<string, unknown> | Record<string, unknown>[];

          await route.fulfill({ json: Array.isArray(answer) ? answer.map(withRoads) : withRoads(answer) });
        } catch {
          await route.abort().catch(() => undefined);
        }
      });
      await context.route(/\/api\/credentials(\?.*)?$/, (route) =>
        route.fulfill({ json: { holder: "person", items: [account("acct-a", "Subscription", "directory"), account("acct-b", "Key", "api-key"), account("acct-c", "Spare", "directory")] } })
      );
      await context.route(/\/api\/supervisors\/agent-a\/roads/, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace(/^.*\/roads/, "");
        const body = request.method() === "DELETE" ? null : (request.postDataJSON() as Record<string, unknown> | null);

        sent.push({ method: request.method(), path, body });
        if (body?.advisor === "sonnet") return await route.fulfill({ status: 422, json: { statusCode: 422, data: { field: "advisor" } } });

        const used = roads[roadInUse]!;

        if (request.method() === "POST" && path === "") roads = [...roads, road(body!.provider as string, body!.model as string, (body!.account as string | null) ?? null)];
        if (request.method() === "DELETE") roads = roads.filter((_, index) => `/${index}` !== path);
        if (request.method() === "PATCH") roads = roads.map((one, index) => (`/${index}` === path ? { ...one, ...(body as object) } : one));

        const moving = /^\/(\d+)\/move$/.exec(path);

        if (moving) {
          const next = [...roads];
          const [one] = next.splice(Number(moving[1]), 1);

          next.splice((body as { to: number }).to, 0, one!);
          roads = next;
        }

        const using = /^\/(\d+)\/use$/.exec(path);

        if (using) roadInUse = Number(using[1]);
        // The mark stays on its road as the list changes around it.
        else if (request.method() !== "PATCH") roadInUse = Math.max(roads.indexOf(used), 0);

        return await route.fulfill({ json: { roads, roadInUse } });
      });

      try {
        const page = await context.newPage();
        const listed = async () => (await page.locator("[data-agent-road-words]").allInnerTexts()).map((one) => one.trim());

        await page.goto(`${origin}/organization?company=me&tab=agents`, { waitUntil: "load" });
        await page.getByRole("button", { name: wording("agents.aria.settings_of", { name: "Agent A" }), exact: true }).click({ timeout: 20_000 });
        await page.locator("[data-agent-roads]").waitFor({ timeout: 15_000 });

        const section = page.locator("[data-agent-roads]");

        await section.scrollIntoViewIfNeeded();
        // Its own road first, a subscription and a key each named on its Claude Code road, the advisor in the words.
        expect(await until(listed, (now) => now[0]?.includes("Subscription") === true)).toEqual([
          `claude-code · claude-opus-5-5 · ${wording("agents.label.road_advisor", { advisor: "fable" })} · Subscription`,
          "deepseek · deepseek-flash",
          "claude-code · claude-opus-5-5 · Key"
        ]);
        // No row carries a select: the advisor and the account are changed in the edit form.
        expect(await section.locator("[data-agent-road-account]").count()).toBe(0);
        expect(await section.locator("[data-agent-road-advisor]").count()).toBe(0);
        // The dialog's one provider field is the new road's, and the road in use is the one switch that is on.
        const provider = { name: wording("agents.label.agent_provider"), exact: true } as const;
        const useNow = (index: number) => section.locator(`[data-agent-road='${index}'] [data-agent-road-use-now][role='switch'], [data-agent-road='${index}'] [data-agent-road-use-now] [role='switch']`).first();
        const inUse = async (index: number) => ((await useNow(index).getAttribute("aria-checked")) === "true" ? 1 : 0);

        expect(await page.getByRole("dialog").getByRole("button", provider).count()).toBe(1);
        expect(await section.locator("[data-agent-road-new]").getByRole("button", provider).count()).toBe(1);
        expect(await inUse(0)).toBe(1);
        expect(await inUse(1)).toBe(0);
        expect(await useNow(0).isDisabled()).toBe(true);
        expect(await useNow(1).isDisabled()).toBe(false);
        // Every road's words read whole at the width the context stands at, however narrow the screen.
        expect(await section.locator("[data-agent-road-words]").evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).length)).toBe(0);

        // The second carried above the first by its handle: sent at once as one move, and the list stands so.
        // The finger is put on the page before anything is measured: opening it moves the page a hair, and a finger
        // landing on a list that has just moved is stopping it rather than holding a row.
        const finger = phone ? await fingerOn(page) : null;

        await standingStill(page);
        const handles = section.locator("[data-sortable-handle]");
        const from = (await handles.nth(1).boundingBox())!;
        const onto = (await section.locator("[data-sortable-item]").first().boundingBox())!;

        if (finger !== null) {
          await finger.swipe({ x: from.x + from.width / 2, y: from.y + from.height / 2 }, { x: from.x + from.width / 2, y: onto.y + 4 }, { holdMs: 700, steps: 12, restMs: 250 });
        } else {
          await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
          await page.mouse.down();
          await page.mouse.move(from.x + from.width / 2, onto.y + 4, { steps: 12 });
          await page.mouse.up();
        }

        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ method: "POST", path: "/1/move", body: { to: 0 } });
        expect(await until(listed, (now) => now[0] === "deepseek · deepseek-flash")).toHaveLength(3);

        // The mark stayed on the road it was on, now second.
        expect(await until(async () => await inUse(1), (count) => count === 1)).toBe(1);

        // A road put in use by its switch, which the first road carries too: sent as that, the order as it was, and the
        // road's switch the one that is on.
        const frame = (await page.getByRole("dialog").boundingBox())!;
        const button = (await useNow(2).boundingBox())!;

        expect(button.x >= frame.x && button.x + button.width <= frame.x + frame.width).toBe(true);
        await useNow(2).click();
        expect(await until(async () => sent.length, (count) => count === 2)).toBe(2);
        expect(sent[1]).toEqual({ method: "POST", path: "/2/use", body: null });
        expect(await until(async () => await inUse(2), (count) => count === 1)).toBe(1);
        expect(await inUse(1)).toBe(0);
        expect(await useNow(1).isDisabled()).toBe(false);
        expect(await listed()).toEqual(["deepseek · deepseek-flash", `claude-code · claude-opus-5-5 · ${wording("agents.label.road_advisor", { advisor: "fable" })} · Subscription`, "claude-code · claude-opus-5-5 · Key"]);

        // The key's road given another account in its place, chosen in its edit form and saved with it.
        await section.locator("[data-agent-road='2'] [data-agent-road-edit]").click();
        await section.locator("[data-agent-road='2'] [data-agent-road-edit-account]").click();
        await page.getByRole("option", { name: "Spare" }).click();
        await section.locator("[data-agent-road='2'] [data-agent-road-save]").click();
        expect(await until(async () => sent.length, (count) => count === 3)).toBe(3);
        expect(sent[2]).toEqual({ method: "PATCH", path: "/2", body: { account: "acct-c" } });

        // The first taken away by its remove button, the mark staying on its road.
        await section.locator("[data-agent-road-remove]").first().click();
        expect(await until(async () => sent.length, (count) => count === 4)).toBe(4);
        expect(sent[3]).toEqual({ method: "DELETE", path: "/0", body: null });
        expect(await until(listed, (now) => now.length === 2)).toHaveLength(2);
        expect(await inUse(1)).toBe(1);

        // A Claude Code road chosen in the field under the list, on the key, is added at its end.
        const fresh = section.locator("[data-agent-road-new]");

        await fresh.locator("[data-road-provider]").getByRole("button").click();
        await page.getByRole("option").filter({ hasText: /Claude Code/ }).first().click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await fresh.getByRole("button", { name: wording("common.label.model") }).click();
        await page.getByRole("option").first().click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await fresh.locator("[data-agent-road-new-account]").click();
        await page.getByRole("option", { name: "Key" }).click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await section.locator("[data-agent-road-add]").click();
        expect(await until(async () => sent.length, (count) => count === 5)).toBe(5);
        expect(sent[4]!.method).toBe("POST");
        expect(sent[4]!.path).toBe("");
        expect(sent[4]!.body).toMatchObject({ provider: "claude-code", account: "acct-b" });
        expect(await until(listed, (now) => now.length === 3)).toHaveLength(3);

        // The advisor and the account of one road changed in its edit form: a change of the advisor alone is sent as that,
        // and one the agency refuses keeps the form open under the sentence of the refusal, with a change of the account
        // beside it sent in the same request.
        const row = section.locator("[data-agent-road='0']");
        const advisor = row.locator("[data-agent-road-editor] [data-road-advisor]");
        const choose = async (name: string) => {
          await advisor.getByRole("button").click();
          await page.getByRole("option", { name, exact: true }).click();
          await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        };
        const words = () => row.locator("[data-agent-road-words]").innerText();

        await row.locator("[data-agent-road-edit]").click();
        await row.locator("[data-agent-road-editor]").waitFor({ timeout: 10_000 });
        // A supervisor's road names no subagent model: neither its open edit form nor the field that adds one holds a select for it.
        expect(await section.locator("[data-road-subagent-model]").count()).toBe(0);
        await choose("opus");
        await row.locator("[data-agent-road-save]").click();
        expect(await until(async () => sent.length, (count) => count === 6)).toBe(6);
        expect(sent[5]).toEqual({ method: "PATCH", path: "/0", body: { advisor: "opus" } });
        expect(await until(words, (now) => now.includes("opus"))).toContain("opus");
        await row.locator("[data-agent-road-editor]").waitFor({ state: "detached", timeout: 10_000 });

        await row.locator("[data-agent-road-edit]").click();
        await choose("sonnet");
        await row.locator("[data-agent-road-edit-account]").click();
        await page.getByRole("option", { name: "Spare" }).click();
        await page.getByRole("listbox").waitFor({ state: "detached", timeout: 10_000 });
        await row.locator("[data-agent-road-save]").click();
        expect(await until(async () => sent.length, (count) => count === 7)).toBe(7);
        expect(sent[6]).toEqual({ method: "PATCH", path: "/0", body: { advisor: "sonnet", account: "acct-c" } });
        await section.locator("[data-agent-road-failed]").waitFor({ timeout: 10_000 });
        expect(await row.locator("[data-agent-road-editor]").count()).toBe(1);
        expect(await words()).toContain(wording("agents.label.road_advisor", { advisor: "opus" }));
        await choose(wording("agents.label.default_marked", { value: wording("agents.label.switch_off") }));
        await row.locator("[data-agent-road-save]").click();
        expect(await until(async () => sent.length, (count) => count === 8)).toBe(8);
        expect(sent[7]).toEqual({ method: "PATCH", path: "/0", body: { advisor: null, account: "acct-c" } });
        await row.locator("[data-agent-road-editor]").waitFor({ state: "detached", timeout: 10_000 });
        expect(await until(words, (now) => now.includes("Spare"))).not.toContain(wording("agents.label.road_advisor", { advisor: "opus" }));
        // Nothing of the row runs past the dialog's list.
        const held = (await row.boundingBox())!;
        const edit = (await row.locator("[data-agent-road-remove]").boundingBox())!;

        expect(edit.x + edit.width).toBeLessThanOrEqual(held.x + held.width);

        // Every change is saved already, so the dialog closes with no question.
        await page.getByRole("button", { name: wording("common.action.cancel"), exact: true }).click();
        await page.locator("[data-agent-roads]").waitFor({ state: "detached", timeout: 10_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
