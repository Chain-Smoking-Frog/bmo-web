import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { contrast } from "./contrast";
import { touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page, Route } from "playwright-core";

// The reader's own supply screen while their secret list cannot be read (docs/web.md,
// 「System and organisation」, the supply tab with the reader's own node chosen): the tab opens, the reader adds a
// supply login, and the read's reason stands only where a secret's name would be picked — in the key form and in
// the local AI form, each with its own refresh. The store's sentence for its refusal is what stands there; a re-read
// that answers puts the picker in the reason's place. The whole screen, not one dialog, is not failed by a list
// that cannot be read. Read at a desk's width and a phone's.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ACCOUNT = { name: "supply-store", password: "fixture-password-4496" };
const SIZES = [[1280, 900, false], [360, 780, true]] as const;
const LOGIN = "signin-4496";

// What a word in the failure's own colour must still read at on the ground it is drawn on
// (bmo-ui's `docs/design.md`, 「Colour」).
const FAILURE_RATIO = 4.5;

// The console's own name for the reader's first login, which numbers what the agency's name holds.
const numbered = (n: string) => wording("supply.label.login_numbered", { number: n });

let browser: Browser | null = null;
let cookie = "";

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ACCOUNT) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
}, 120_000);

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

// The reader's own supply, as the account service answers it: one open source and the end of the fall, the order
// the chain settles, nothing spent.
const OWN_VIEW = {
  order: ["personal", "stop"],
  sources: [
    { source: "personal", allowed: true, off: false, locked: false },
    { source: "stop", allowed: true, off: false, locked: true }
  ],
  orderLocked: true,
  personalCreditCredits: null,
  usage: [],
  globalRemaining: null,
  personalCredits: null
};

// A gateway key the reader already carries: its row stands on the agency's answer alone, whatever the secret
// store can say.
const OWN_KEY = { id: "key-4496", road: "codex", secret: "codex-a", place: 1, enabled: true, refusedAt: null, addedAt: 1_700_000_000 };

async function open(page: Page, path: string): Promise<void> {
  const at = cookie.indexOf("=");

  await page.context().addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin! }]);
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
}

// Pressed as the reader's hand presses it, once nothing stands over its centre.
async function press(page: Page, target: Locator, phone: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const centre = [box.x + box.width / 2, box.y + box.height / 2] as const;

  expect(await target.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), centre)).toBe(true);

  if (phone) await target.tap();
  else await target.click();
}

// Nothing runs off the side of the screen, however the names are written.
async function fitsTheScreen(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

// The section read on the stand-ins, the secret store answering as `store.failing` says: while it cannot,
// its refusal carries the pack's sentence for it, as the console's own relay words the store's codes.
async function standIn(page: Page, store: { failing: boolean }): Promise<void> {
  await page.route(/\/api\/supply\/me$/, async (route) => await json(route, OWN_VIEW));
  await page.route(/\/api\/supply\/logins$/, async (route) => await json(route, { active: null, accounts: [] }));
  await page.route(/\/api\/supply\/personal$/, async (route) => await json(route, [OWN_KEY]));
  await page.route(/\/api\/supply\/local-ai$/, async (route) => await json(route, { items: [], allowed: true }));
  await page.route(/\/api\/secrets$/, async (route) => {
    if (store.failing) return await json(route, { message: wording("secrets.error.no_store") }, 503);

    return await json(route, { secrets: [{ name: "codex-a", bytes: 12, changedAt: 1_700_000_000 }] });
  });
  await page.route(/\/api\/supply\/signin$/, async (route) => await json(route, { login: LOGIN, url: "https://example.invalid/authorize", name: "claude-01" }, 201));
  await page.route(new RegExp(`/api/supply/signin/${LOGIN}$`), async (route) => await route.fulfill({ status: 204 }));
}

describe.skipIf(!origin || !touchReady())("the reader's own supply screen while the secret list cannot be read", () => {
  for (const [width, height, phone] of SIZES) {
    test(`opens the tab, adds a login and says the store's reason in the list's place alone, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const store = { failing: true };

        await standIn(page, store);
        await open(page, "/organization?company=me&tab=supply");

        // The local AI form's optional key stands with the store's reason and its own refresh in the names' place.
        await press(page, page.locator("[data-supply-local-ai-add]"), phone);

        const localForm = page.getByRole("dialog").filter({ hasText: wording("supply.title.local_ai_add") });

        await localForm.waitFor({ timeout: 10_000 });
        const localFailure = localForm.locator("[data-secret-list-failure]");

        await localFailure.waitFor({ timeout: 10_000 });
        expect((await localFailure.innerText()).includes(wording("secrets.error.no_store"))).toBe(true);

        await press(page, localForm.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);

        await open(page, "/organization?company=me&tab=supply-credentials");

        // The credentials page: the logins' group stands with its add, and the key the agency lists stands on its row,
        // whatever the store can say. The section wears no failure of its own.
        const loginAdd = page.getByRole("button", { name: wording("supply.action.login_add"), exact: true });

        await loginAdd.waitFor({ timeout: 30_000 });
        await page.locator(`[data-supply-key="${OWN_KEY.secret}"]`).waitFor({ timeout: 10_000 });
        expect(await page.locator("[data-supply-failure]").count()).toBe(0);

        // A supply login is added the whole way through: the sign-in's box opens and closes asking nothing.
        await press(page, loginAdd, phone);

        const signIn = page.getByRole("dialog").filter({ hasText: wording("agents.title.sign_in", { name: numbered("01") }) });

        await signIn.waitFor({ timeout: 10_000 });
        await press(page, signIn.getByRole("button", { name: wording("common.action.close"), exact: true }).last(), phone);
        await page.waitForFunction(() => document.querySelectorAll("[role='dialog']").length === 0, undefined, { timeout: 10_000 });

        // The key form: no picker and no empty-store line, only the store's reason and its own refresh.
        await press(page, page.getByRole("button", { name: wording("supply.action.key_add"), exact: true }), phone);

        const keyForm = page.getByRole("dialog").filter({ hasText: wording("supply.title.key_add") });

        await keyForm.waitFor({ timeout: 10_000 });
        const failure = keyForm.locator("[data-secret-list-failure]");

        await failure.waitFor({ timeout: 10_000 });
        expect((await failure.innerText()).includes(wording("secrets.error.no_store"))).toBe(true);
        expect(await keyForm.getByLabel(wording("supply.label.secret"), { exact: true }).count()).toBe(0);
        expect((await failure.innerText()).includes(wording("supply.label.secrets_none"))).toBe(false);

        // The reason is read on the ground the form gives it, at the ratio the design rules ask.
        const [reason] = await contrast(page, "[data-secret-list-failure-reason]");

        expect(reason!.ratio).toBeGreaterThanOrEqual(FAILURE_RATIO);

        // The reading asked again: the names stand where the reason stood.
        store.failing = false;

        await press(page, failure.getByRole("button", { name: wording("common.action.refresh"), exact: true }), phone);
        await keyForm.getByLabel(wording("supply.label.secret"), { exact: true }).waitFor({ timeout: 10_000 });

        await press(page, keyForm.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);

        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`stands no failure over the tab while the list reads well, at ${width}px`, async () => {
      const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });

      try {
        const page = await context.newPage();
        const store = { failing: false };

        await standIn(page, store);
        await open(page, "/organization?company=me&tab=supply-credentials");

        await page.getByRole("button", { name: wording("supply.action.login_add"), exact: true }).waitFor({ timeout: 30_000 });

        await press(page, page.getByRole("button", { name: wording("supply.action.key_add"), exact: true }), phone);

        const keyForm = page.getByRole("dialog").filter({ hasText: wording("supply.title.key_add") });

        await keyForm.waitFor({ timeout: 10_000 });
        expect(await keyForm.locator("[data-secret-list-failure]").count()).toBe(0);

        // The one name the store holds is the one offered.
        const picker = keyForm.getByLabel(wording("supply.label.secret"), { exact: true });

        await picker.waitFor({ timeout: 10_000 });
        await press(page, picker, phone);

        const offered = page.getByRole("option", { name: OWN_KEY.secret, exact: true });

        await offered.waitFor({ timeout: 10_000 });
        await page.keyboard.press("Escape");

        await press(page, keyForm.getByRole("button", { name: wording("common.action.cancel"), exact: true }), phone);
        await fitsTheScreen(page);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
