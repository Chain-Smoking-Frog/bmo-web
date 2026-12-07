import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, devices } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// The credentials a road may name, as the reader's own supply reads them (docs/web.md, 「System and organisation」, the
// supply tab): every credential read whole, one switched off and one the reader's supply order keeps them off standing
// with their reason. It drives the console tests/support/browser-console.ts stands up, whose agency answers the
// credentials; the suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "agent-credentials", password: "fixture-password-4731" };

let browser: Browser | null = null;
let cookie = "";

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
    test(`every credential is read whole on the reader's own supply, each with its state and the closed one's reason, ${width}px wide`, async () => {
      const context = phone
        ? await browser!.newContext({ ...devices["Pixel 5"], serviceWorkers: "block" })
        : await browser!.newContext({ viewport: { width, height }, serviceWorkers: "block" });
      const at = cookie.indexOf("=");
      const closedReason = wording("supply.label.credential_closed", { source: wording("supply.label.source_organisation") });

      await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);

      try {
        const page = await context.newPage();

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
