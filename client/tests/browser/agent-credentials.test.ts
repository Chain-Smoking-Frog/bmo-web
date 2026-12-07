import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The credentials a road may name (docs/web.md, 「Agent management screen」, an agent's roads, and 「System and
// organisation」, the supply tab): a gateway road's key chosen beside it from those the agency answers, grouped by their
// owner, one switched off and one the reader's supply order keeps them off standing disabled with their reason, the
// change sent through the console to the agency and the road then naming the key; and every credential read whole on
// the reader's own supply. It drives the console tests/support/browser-console.ts stands up, whose agency answers the
// credentials and keeps the roads of `keyed-01`; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-credentials", password: "fixture-password-4731" };
const AGENT = "keyed-01";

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

// Whether anything on the page stands wider than the window.
async function overflows(page: Page): Promise<boolean> {
  return await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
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

describe.skipIf(!origin || !touchReady())("the credentials a road may name", () => {
  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`a gateway road is given a key, the closed ones disabled with their reason, ${width}px wide`, async () => {
      // The gateway road named no key before, whichever width ran first.
      const reset = await fetch(`${origin}/api/role-agents/${AGENT}/roads/1`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ account: null })
      });

      expect(reset.ok).toBe(true);

      const context = phone
        ? await browser!.newContext({ ...devices["Pixel 5"], serviceWorkers: "block" })
        : await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block" });
      const at = cookie.indexOf("=");
      let roads: Record<string, unknown>[] = [
        { provider: "claude-code", account: null, model: "claude-opus-5-5", effort: "high", thinking: null, answerTokens: null, advisor: null },
        { provider: "deepseek", account: null, model: "deepseek-flash", effort: null, thinking: null, answerTokens: null, advisor: null }
      ];
      const agent = () => ({
        name: AGENT, role: "worker", ...roads[0]!, enabled: true, position: 1, keepsCache: false, sessions: "keep", foldRatio: null, prompt: null, bundles: null,
        skills: null, followsAsker: null, followsSupervisor: false, carries: false, ownerUnit: null, roads
      });
      const sent: unknown[] = [];

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
      await context.route(/\/api\/roles$/, (route) =>
        route.fulfill({
          json: {
            roles: [{
              name: "worker", label: "Worker", description: null, prompt: null, providerPrompts: {}, bundles: [], skills: null, line: "worker", agents: [agent()],
              roads: [], maxConcurrent: 1, running: 0, waiting: 0, provider: "claude-code", waitingFor: null
            }],
            bundles: [],
            skills: [],
            lines: ["worker"]
          }
        })
      );
      await context.route(/\/api\/roles\/worker\/sessions/, (route) => route.fulfill({ json: { items: [], more: false } }));
      // The change goes on to the console and its agency, its body noted on the way and the roles read again holding
      // the roads it answers.
      await context.route(new RegExp(`/api/role-agents/${AGENT}/roads/`), async (route) => {
        sent.push(route.request().postDataJSON());

        const response = await route.fetch();
        const answer = (await response.json()) as { roads?: Record<string, unknown>[] };

        if (response.ok() && answer.roads !== undefined) roads = answer.roads;
        await route.fulfill({ response, json: answer });
      });

      try {
        const page = await context.newPage();
        const words = page.locator("[data-agent-road='1'] [data-agent-road-words]");

        await page.goto(`${origin}/organization?company=platform&tab=supervisors`, { waitUntil: "load" });
        await page.locator("[data-role-agents-table] tbody tr").filter({ hasText: AGENT }).locator("[data-row-settings]").click();
        await page.locator("[data-agent-roads]").waitFor({ timeout: 15_000 });

        const section = page.locator("[data-agent-roads]");
        const select = section.locator("[data-agent-road='1'] [data-agent-road-account]");

        await section.scrollIntoViewIfNeeded();
        // Both roads carry the select: the Claude Code road its account, the gateway road its key.
        expect(await until(async () => await section.locator("[data-agent-road-account]").count(), (count) => count === 2)).toBe(2);
        expect((await words.innerText()).trim()).toBe("deepseek · deepseek-flash");
        expect(await overflows(page)).toBe(false);

        await select.click();

        const options = page.getByRole("option");
        const key = (place: number) => wording("supply.label.credential_key_short", { place: String(place) });
        const off = options.filter({ hasText: `${key(2)} · ${wording("supply.label.login_off")}` });
        const closedReason = wording("supply.label.credential_closed", { source: wording("supply.label.source_organisation") });
        const closed = options.filter({ hasText: `${key(1)} · ${closedReason}` });
        const open = options.filter({ hasText: new RegExp(`^${key(1)}$`) });

        // The leave-it-to-supply choice first, then the reader's own keys and the unit's under their owners' headings.
        await options.first().waitFor({ timeout: 10_000 });
        expect((await options.first().innerText()).trim()).toBe(wording("agents.label.road_account_none"));
        expect(await page.getByRole("listbox").innerText()).toContain(wording("supply.label.owner_own"));
        expect(await page.getByRole("listbox").innerText()).toContain(wording("supply.label.owner_unit"));
        // The Claude account is another road's and stands nowhere in the gateway road's list.
        expect(await options.filter({ hasText: wording("supply.label.login_numbered", { number: "01" }) }).count()).toBe(0);

        // The switched-off key and the closed one stand disabled, their reason in their words, at full strength.
        for (const one of [off, closed]) {
          expect(await one.count()).toBe(1);
          expect(await one.evaluate((node) => node.hasAttribute("data-disabled"))).toBe(true);
          expect(await one.evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
        }
        expect(await overflows(page)).toBe(false);

        // The open key picked: sent at once by its reference, and the road then names it.
        expect(await open.count()).toBe(1);
        await open.click();
        expect(await until(async () => sent.length, (count) => count === 1)).toBe(1);
        expect(sent[0]).toEqual({ account: "key:41" });
        // The road's row is keyed by its words, so the old one leaves as the new one comes; read once it alone stands.
        expect(await until(async () => (await words.allInnerTexts()).map((one) => one.trim()), (now) => now.length === 1 && now[0]!.endsWith(key(1)))).toEqual([`deepseek · deepseek-flash · ${key(1)}`]);
        expect(await section.locator("[data-agent-road-failed]").count()).toBe(0);

        // Every credential read whole on the reader's own supply, each with its state and the closed one's reason.
        await page.goto(`${origin}/organization?company=me&tab=supply-credentials`, { waitUntil: "load" });

        const list = page.locator("[data-supply-credentials]");

        await list.getByText(wording("supply.title.credentials"), { exact: true }).waitFor({ timeout: 20_000 });
        await list.locator("[data-supply-credential]").first().waitFor({ timeout: 15_000 });
        expect(await list.locator("[data-supply-credential]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-supply-credential")))).toEqual([
          "acct-cred-a",
          "key:41",
          "key:42",
          "key:43"
        ]);

        const row = (reference: string) => list.locator(`[data-supply-credential="${reference}"]`);

        expect(await row("acct-cred-a").innerText()).toContain(wording("supply.label.login_numbered", { number: "01" }));
        expect((await row("key:42").locator("[data-supply-credential-state]").innerText()).trim()).toBe(wording("supply.label.login_off"));
        expect((await row("key:41").locator("[data-supply-credential-state]").innerText()).trim()).toBe(wording("supply.label.usable"));
        expect((await row("key:43").locator("[data-supply-credential-closed]").innerText()).trim()).toBe(closedReason);
        expect(await list.locator("[data-supply-credential-closed]").count()).toBe(1);
        expect(await overflows(page)).toBe(false);
      } finally {
        await context.close();
      }
    }, 120_000);
  }

  test("a read naming a person's account reads that person's credentials, a bad one refused", async () => {
    const read = (query: string) => fetch(`${origin}/api/credentials${query}`, { headers: { cookie } });
    const named = await read("?account=4242");

    expect(named.status).toBe(200);

    const held = (await named.json()) as { items: { owner: string; ownerAccount: number | null }[] };

    expect(held.items.filter((one) => one.owner === "person").map((one) => one.ownerAccount)).toEqual([4242, 4242, 4242]);
    expect((await read("?account=abc")).status).toBe(400);
  }, 30_000);
});
