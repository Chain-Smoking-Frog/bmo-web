import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wordingIn } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// Account security (docs/web.md, 「Access」, 「Pages with no sign-in」, 「Settings」 and 「System and organisation」): a
// forgotten password asked on the login screen, its mailed link followed and a new password signed in with; a second
// factor set up from the account section and asked at the next sign-in; and a person's password reset by the
// administrator from the people tab, mailed to them. It drives the console tests/support/browser-console.ts stands up,
// and reads the mails its stand-in bmo-mail kept; the suite stands up neither, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const mailbox = process.env.BMO_CONSOLE_TEST_MAIL;
const say = wordingIn("ko");
// The fixture's accounts, as the harness makes them.
const PASSWORDS: Readonly<Record<string, string>> = {
  "security-forgot-1280": "fixture-password-5101",
  "security-factor-1280": "fixture-password-5103",
  "security-target-1280": "fixture-password-5105",
  "security-admin": "fixture-password-5100"
};

let browser: Browser | null = null;

beforeAll(async () => {
  if (!origin || !mailbox || !touchReady()) return;

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// A tab with an address of its own, which the console hands on as a proxy would, so the guard's count of one address
// never carries over from another run of the file.
async function freshPage(): Promise<Page> {
  const context = await browser!.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "ko-KR",
    serviceWorkers: "block",
    reducedMotion: "reduce",
    extraHTTPHeaders: { "x-real-ip": `198.51.100.${1 + Math.floor(Math.random() * 250)}` }
  });

  return await context.newPage();
}

async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const root: (Element & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }) | null = document.querySelector("#__nuxt");

      return root?.__vue_app__?.$nuxt?.isHydrating === false;
    },
    null,
    { timeout: 30_000 }
  );
}

async function signIn(page: Page, name: string, password: string): Promise<void> {
  await page.goto(`${origin}/login`, { waitUntil: "load" });
  await hydrated(page);
  await page.locator('#login-form input[autocomplete="username"]').fill(name);
  await page.locator('#login-form input[type="password"]').fill(password);
  await page.locator('button[type="submit"][form="login-form"]').click();
}

interface Mail {
  to: string;
  kind: string;
  text: string;
}

// The newest mail of a kind to an address, waited for as bmo-mail's stand-in keeps it.
async function mailTo(address: string, kind: string, after: number): Promise<Mail> {
  const end = Date.now() + 15_000;

  while (Date.now() < end) {
    const { mails } = (await (await fetch(`${mailbox}/sent`)).json()) as { mails: Mail[] };
    const found = mails.slice(after).filter((one) => one.to === address && one.kind === kind).at(-1);

    if (found !== undefined) return found;

    await Bun.sleep(250);
  }

  throw new Error(`no ${kind} mail reached ${address}`);
}

async function mailCount(): Promise<number> {
  return ((await (await fetch(`${mailbox}/sent`)).json()) as { mails: Mail[] }).mails.length;
}

function linkIn(mail: Mail): string {
  const link = /https?:\/\/\S+token=\S+/.exec(mail.text)?.[0];

  if (link === undefined) throw new Error("the mail carries no link");

  return link;
}

// The code an authenticator shows for a base32 secret, `steps` steps from now (RFC 6238: SHA-1, six digits, 30 seconds).
async function totp(secret: string, steps = 0): Promise<string> {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/[\s=]/g, "").toUpperCase()].map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const key = new Uint8Array(Math.floor(bits.length / 8)).map((_, index) => parseInt(bits.slice(index * 8, index * 8 + 8), 2));
  const counter = new DataView(new ArrayBuffer(8));

  counter.setBigUint64(0, BigInt(Math.floor(Date.now() / 30_000) + steps));

  const signing = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", signing, counter.buffer));
  const at = mac[19]! & 0xf;
  const value = ((mac[at]! & 0x7f) << 24) | (mac[at + 1]! << 16) | (mac[at + 2]! << 8) | mac[at + 3]!;

  return String(value % 1_000_000).padStart(6, "0");
}

describe.skipIf(!origin || !mailbox || !touchReady())("account security", () => {
  test("a forgotten password is set again by its mailed link", async () => {
    const name = "security-forgot-1280";
    const address = `${name}@example.test`;
    const fresh = "a fresh password 42";
    const page = await freshPage();

    try {
      const before = await mailCount();

      await page.goto(`${origin}/login`, { waitUntil: "load" });
      await hydrated(page);
      await page.locator("[data-login-forgot]").click();
      await page.waitForURL((url) => url.pathname.endsWith("/forgot-password"), { timeout: 30_000 });
      await hydrated(page);
      await page.locator("[data-forgot-who]").fill(address);
      await page.locator("[data-forgot-send]").click();
      await page.locator("[data-forgot-sent]").waitFor({ timeout: 30_000 });

      const mail = await mailTo(address, "password-reset", before);

      await page.goto(linkIn(mail), { waitUntil: "load" });
      await hydrated(page);
      await page.locator("[data-reset-password]").fill(fresh);
      await page.locator("[data-reset-again]").fill(fresh);
      await page.locator("[data-reset-submit]").click();
      await page.locator("[data-reset-done]").waitFor({ timeout: 30_000 });

      // The link is used once.
      await page.goto(linkIn(mail), { waitUntil: "load" });
      await page.locator("[data-reset-gone]").waitFor({ timeout: 30_000 });

      await signIn(page, name, fresh);
      await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30_000 });

      // The fixture's password is set back, so the file runs again on the same console.
      const restored = await page.evaluate(
        async ({ base, current, password }) => (await fetch(`${base}/api/account`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currentPassword: current, password }) })).status,
        { base: origin!, current: fresh, password: PASSWORDS[name]! }
      );

      expect(restored).toBe(200);
    } finally {
      await page.context().close();
    }
  }, 180_000);

  test("a second factor set up in the authentication section is asked at the next sign-in", async () => {
    const name = "security-factor-1280";
    const password = PASSWORDS[name]!;
    const page = await freshPage();

    try {
      await signIn(page, name, password);
      await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30_000 });
      // A member's home is their rooms, where the settings dialog opens at the authentication section.
      await page.goto(`${origin}/rooms?settings=authentication`, { waitUntil: "load" });
      await hydrated(page);

      const setUp = page.locator("[data-factor-set-up]");

      await setUp.waitFor({ timeout: 30_000 });
      await setUp.click();

      const secret = page.locator("[data-enrol-secret]");

      await secret.waitFor({ timeout: 30_000 });
      expect(await page.locator("[data-enrol-qr]").evaluate((image) => (image as HTMLImageElement).naturalWidth > 0)).toBe(true);

      const key = (await secret.textContent()) ?? "";

      await page.locator("[data-enrol-code]").fill(await totp(key));
      await page.locator("[data-enrol-confirm]").click();
      await page.locator("[data-recovery-codes] li").first().waitFor({ timeout: 30_000 });

      expect(await page.locator("[data-recovery-codes] li").count()).toBe(10);
      await page.locator("[data-enrol-done]").click();
      await page.locator("[data-factor-menu]").waitFor({ timeout: 30_000 });

      // Signed out, the next sign-in asks the code once the password matched.
      await page.context().clearCookies();
      await signIn(page, name, password);

      const code = page.locator("[data-login-code]");

      await code.waitFor({ timeout: 30_000 });
      await code.fill("000000");
      await page.locator('button[type="submit"][form="code-form"]').click();
      await page.getByText(say("security.error.wrong_code")).waitFor({ timeout: 30_000 });
      // The next step's code, which the account takes one step ahead and was never taken.
      await code.fill(await totp(key, 1));
      await page.locator('button[type="submit"][form="code-form"]').click();
      await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30_000 });

      const session = await page.evaluate(async (base) => (await fetch(`${base}/api/_auth/session`)).json(), origin!);

      expect(session?.user?.name).toBe(name);

      // The sign-in history section of its own lists the tries, the wrong code just given among them.
      await page.goto(`${origin}/rooms?settings=sign-ins`, { waitUntil: "load" });
      await hydrated(page);
      await page.locator("[data-sign-ins] [data-tries]").waitFor({ timeout: 30_000 });
      await page.locator("[data-sign-ins] [data-tries]").getByText(say("security.label.outcome_wrong_code"), { exact: true }).first().waitFor({ timeout: 30_000 });

      // The second factor is turned off again, so the file runs again on the same console.
      const off = await page.evaluate(
        async ({ base, password }) => (await fetch(`${base}/api/account/second-factor/off`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) })).status,
        { base: origin!, password }
      );

      expect(off).toBe(200);
    } finally {
      await page.context().close();
    }
  }, 180_000);

  test("the administrator resets a person's password from the people tab, mailed to them", async () => {
    const target = "security-target-1280";
    const page = await freshPage();

    try {
      await signIn(page, "security-admin", PASSWORDS["security-admin"]!);
      await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30_000 });

      const users = (await page.evaluate(async (base) => (await fetch(`${base}/api/users`)).json(), origin!)) as { user: string; name: string }[];
      const user = users.find((one) => one.name === target)!.user;
      const before = await mailCount();

      await page.goto(`${origin}/organization?tab=people&user=${user}`, { waitUntil: "load" });
      await hydrated(page);

      const manage = page.locator("[data-roster-manage]");

      await manage.waitFor({ timeout: 30_000 });
      // The person's security is read before the menu offers its acts.
      await page.locator("[data-person-security]").waitFor({ timeout: 30_000 });
      await manage.click();

      const reset = page.getByRole("menuitem", { name: say("security.action.reset_password") });

      await reset.waitFor({ timeout: 30_000 });
      await reset.click();

      const confirm = page.getByRole("dialog").getByRole("button", { name: say("security.action.reset_password") });

      await confirm.waitFor({ timeout: 30_000 });
      await confirm.click();

      const mailed = page.locator("[data-reset-mailed]");

      await mailed.waitFor({ timeout: 30_000 });
      expect(await mailed.textContent()).toContain("@example.test");

      const mail = await mailTo(`${target}@example.test`, "password-reset", before);

      expect(linkIn(mail)).toContain("/reset-password?token=");
    } finally {
      await page.context().close();
    }
  }, 180_000);
});
