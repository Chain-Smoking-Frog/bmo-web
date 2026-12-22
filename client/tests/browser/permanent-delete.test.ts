import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";
import { wording } from "../../apps/web/shared/wording";

import type { Browser, Locator, Page } from "playwright-core";

// The platform administrator's permanent delete of a person (docs/web.md, the organisation screen's permanent delete):
// opened from the person's row on the organisation chart, the dialog reads each unit's count in the pack's words, says
// a person not yet left is marked left first, keeps the way through shut until the name is typed exactly with nothing
// more to choose, and once run says what each unit removed. A member heading nothing finds no such mark, and a unit's
// removal, which a head takes only where the account service's tree editing rule lets them, refuses them
// (docs/accounts.md, 「Companies and organisation units」). Each width deletes a person of its own, at a desk's width
// and a phone's, and at the phone's nothing stands over the control pressed.
//
// It drives the console tests/support/browser-console.ts stands up, whose content units answer their removal routes
// (tests/support/removal-units.ts) and whose account service removes the person for good on its scratch database. The
// suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "permanent-delete", password: "fixture-password-3611" };
const MEMBER = { name: "org-member", password: "fixture-password-2667" };
const TARGETS: Record<number, { name: string; password: string }> = {
  1280: { name: "removal-target-1280", password: "fixture-password-3620" },
  360: { name: "removal-target-360", password: "fixture-password-3621" }
};
const RUN = Date.now().toString(36);
// The company of this run, its name holding a composed accented letter (NFC) for the dialog to be typed a decomposed one.
const COMPANY = `removal-caf\u00e9-${RUN}`;
const TEAM = `removal-team-${RUN}`;

let browser: Browser | null = null;
let cookie = "";
let memberCookie = "";
let unit = 0;
// The team of that company the desk's person stands in.
let team = 0;
const users: Record<string, string> = {};

async function signIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

async function call<T>(path: string, method: string, body?: unknown, as = cookie): Promise<{ status: number; body: T }> {
  const answer = await fetch(`${origin}${path}`, { method, headers: { cookie: as, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  return { status: answer.status, body: (answer.status === 204 ? null : await answer.json().catch(() => null)) as T };
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signIn(ADMINISTRATOR);
  memberCookie = await signIn(MEMBER);

  // A company of this run with both people standing under it, neither marked left: the desk's in a team of the
  // company, the phone's in the company itself.
  unit = (await call<{ id: number }>("/api/organization/units", "POST", { name: COMPANY, parent: null })).body.id;
  team = (await call<{ id: number }>("/api/organization/units", "POST", { name: TEAM, parent: unit })).body.id;

  const listed = (await call<{ user: string; name: string }[]>("/api/users", "GET")).body;

  for (const target of Object.values(TARGETS)) {
    const user = listed.find((one) => one.name === target.name)!.user;

    users[target.name] = user;
    expect((await call(`/api/organization/users/${encodeURIComponent(user)}/unit`, "PUT", { unit: target === TARGETS[1280] ? team : unit })).status).toBe(200);
  }

  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function standing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, null, { timeout: 30_000 });
}

async function opened(width: number, as: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = as.indexOf("=");

  await context.addCookies([{ name: as.slice(0, at), value: as.slice(at + 1), url: origin! }]);

  return await context.newPage();
}

// Whether what a finger lands on at the control's middle is the control itself or a part of it.
async function uncovered(control: Locator): Promise<boolean> {
  return await control.evaluate((one) => {
    const box = one.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return hit !== null && (hit === one || one.contains(hit));
  });
}

async function overflow(page: Page): Promise<number> {
  return await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

describe.skipIf(!origin || !touchReady())("the permanent delete of a unit holding people", () => {
  // Before any person of the company is deleted, so its people still stand. Nothing is run: the dialog is read and left.
  test("keeps the choice to delete the members with the name field and the button, which opens only with both, at 360px", async () => {
    const page = await opened(360, cookie);

    try {
      await page.goto(`${origin}/organization?company=${unit}&tab=unit-tree`, { waitUntil: "load" });
      await standing(page);

      // The delete stands in the unit's menu on the organisation's structure.
      const mark = page.locator(`[data-unit-tree-row="${unit}"] [data-unit-tree-actions]`);

      await mark.waitFor({ timeout: 20_000 });
      await mark.click();
      await page.getByRole("menuitem", { name: wording("removal.action.delete") }).click();

      const dialog = page.getByRole("dialog");
      const run = dialog.locator("[data-removal-run]");
      const typed = dialog.locator("[data-removal-confirm] input, input[data-removal-confirm]").first();
      const choice = dialog.locator("[data-removal-with-people]");

      await dialog.locator('[data-removal-unit="web"]').waitFor({ timeout: 20_000 });

      // While the button is off, the line beside it says each thing still missing, and goes once nothing is.
      const missing = dialog.locator("[data-missing-line]");

      expect(await missing.innerText()).toBe(`${wording("removal.message.missing_name")}\n${wording("removal.message.missing_with_people")}`);
      // Typed with spaces around it and its accented letter decomposed (NFD), it is still the company's name.
      await typed.fill(`  ${COMPANY.normalize("NFD")} `);
      expect(await run.isDisabled()).toBe(true);
      expect(await missing.innerText()).toBe(wording("removal.message.missing_with_people"));

      // The choice stands right under the field, after every unit's count, and with it scrolled into view the button
      // stands right under it.
      await choice.scrollIntoViewIfNeeded();

      const boxes = await dialog.evaluate((one) => {
        const box = (selector: string) => one.querySelector(selector)!.getBoundingClientRect();
        const sections = [...one.querySelectorAll("[data-removal-unit]")].map((section) => section.getBoundingClientRect().bottom);

        return {
          field: box("[data-removal-confirm-field]"),
          choice: box("[data-removal-with-people]"),
          run: box("[data-removal-run]"),
          missing: box("[data-missing-line]"),
          counts: Math.max(...sections)
        };
      });

      expect(boxes.choice.top).toBeGreaterThanOrEqual(boxes.field.bottom);
      expect(boxes.choice.top - boxes.field.bottom).toBeLessThanOrEqual(16);
      expect(boxes.choice.top).toBeGreaterThan(boxes.counts);
      expect(boxes.run.top).toBeGreaterThan(boxes.choice.bottom);
      expect(boxes.run.top - boxes.choice.bottom).toBeLessThanOrEqual(64);
      expect(boxes.run.bottom).toBeLessThanOrEqual(900);
      // The line stands in the button's own row, or in the row right over it where the width runs out.
      const sameRow = boxes.missing.top < boxes.run.bottom && boxes.missing.bottom > boxes.run.top && boxes.missing.right <= boxes.run.left;
      const rowOver = boxes.missing.bottom <= boxes.run.top && boxes.run.top - boxes.missing.bottom <= 8;

      expect(sameRow || rowOver).toBe(true);
      expect(boxes.missing.top).toBeGreaterThan(boxes.choice.bottom);
      expect(await run.getAttribute("aria-describedby")).toBe("removal-missing");

      const box = dialog.getByRole("checkbox");

      expect(await uncovered(box)).toBe(true);
      await box.click();
      expect(await run.isDisabled()).toBe(false);
      expect(await missing.count()).toBe(0);
      expect(await run.getAttribute("aria-describedby")).toBeNull();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    } finally {
      await page.context().close();
    }
  }, 120_000);
});

describe.skipIf(!origin || !touchReady())("the permanent delete of a person", () => {
  for (const width of [1280, 360] as const) {
    test(`reads each unit's count, opens once the name is typed, and says what each unit removed, at ${width}px`, async () => {
      const target = TARGETS[width]!;
      const user = users[target.name]!;
      const page = await opened(width, cookie);

      try {
        await page.goto(`${origin}/organization?tab=unit-members&company=${unit}${width === 1280 ? `&unit=${team}` : ""}`, { waitUntil: "load" });
        await standing(page);

        const mark = page.locator(`:is(tr, li):has([data-member-row="${user}"]) [data-member-delete]`);

        await mark.waitFor({ timeout: 20_000 });
        await mark.scrollIntoViewIfNeeded();
        expect(await uncovered(mark)).toBe(true);
        await mark.click();

        const dialog = page.getByRole("dialog");

        await dialog.locator('[data-removal-unit="web"]').waitFor({ timeout: 20_000 });
        expect(await dialog.getByText(wording("removal.title.account", { name: target.name }), { exact: true }).count()).toBeGreaterThan(0);

        // Under the name, the person's sign-in and the unit they stand in, its company after it where the two differ,
        // so two people of one name are told apart.
        const home = width === 1280 ? wording("removal.label.home_in", { unit: TEAM, company: COMPANY }) : wording("removal.label.home", { unit: COMPANY });
        const identity = dialog.locator("[data-removal-identity]");

        expect(await identity.innerText()).toBe(`${wording("removal.label.login", { login: target.name })} \u00b7 ${home}`);

        const [name, said] = [await dialog.locator("[data-removal-name]").boundingBox(), await identity.boundingBox()];

        expect(name !== null && said !== null && said.y >= name.y + name.height && said.y - (name.y + name.height) <= 8).toBe(true);

        // Each unit under its name, each kind in its word, a kind the pack holds no word for among the other records,
        // and no key of a kind standing.
        const agency = dialog.locator('[data-removal-unit="agency"]');

        expect(await agency.getByText(wording("removal.label.unit.agency"), { exact: true }).count()).toBe(1);
        expect(await agency.getByText(wording("removal.label.kind.supervisors"), { exact: true }).count()).toBe(1);
        expect(await agency.getByText(wording("removal.label.kind.other"), { exact: true }).count()).toBe(1);
        expect(await dialog.locator('[data-removal-unit="receiver"]').getByText("1,250", { exact: true }).count()).toBe(1);
        expect(await dialog.getByText("unheard-of").count()).toBe(0);
        expect(await dialog.getByText("slot-requests").count()).toBe(0);

        // The person has not left: the dialog says the removal marks them left first, offers no choice for it, and
        // opens on the name typed, spaces around it aside; the route takes the name as typed by the same test.
        const run = dialog.locator("[data-removal-run]");
        const typed = dialog.locator("[data-removal-confirm] input, input[data-removal-confirm]").first();

        expect(await dialog.locator("[data-removal-not-left]").innerText()).toBe(wording("removal.label.not_left"));
        expect(await dialog.getByRole("checkbox").count()).toBe(0);
        const missing = dialog.locator("[data-missing-line]");

        expect(await run.isDisabled()).toBe(true);
        expect(await missing.innerText()).toBe(wording("removal.message.missing_name"));
        await typed.fill(`${target.name}x`);
        expect(await run.isDisabled()).toBe(true);
        expect(await missing.innerText()).toBe(wording("removal.message.name_differs"));
        await typed.fill("   ");
        expect(await missing.innerText()).toBe(wording("removal.message.missing_name"));
        await typed.fill(` ${target.name}  `);
        expect(await run.isDisabled()).toBe(false);
        expect(await missing.count()).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await run.scrollIntoViewIfNeeded();
        expect(await uncovered(run)).toBe(true);
        await run.click();

        const result = dialog.locator("[data-removal-result]");

        await result.waitFor({ timeout: 60_000 });
        expect(await result.innerText()).toBe(wording("removal.label.finished"));
        expect(await dialog.locator('[data-removal-step="agency"]').getByText(wording("removal.label.removed"), { exact: true }).count()).toBe(1);
        expect(await dialog.locator('[data-removal-step="web"]').getByText(wording("removal.label.removed"), { exact: true }).count()).toBe(1);

        // The account no longer stands.
        expect((await call(`/api/organization/users/${encodeURIComponent(user)}/removal`, "GET")).status).toBe(404);
      } finally {
        await page.context().close();
      }
    }, 120_000);
  }

  test("is offered to no member the tree editing rule does not let", async () => {
    const page = await opened(360, memberCookie);

    try {
      await page.goto(`${origin}/organization?tab=unit-members&company=${unit}`, { waitUntil: "load" });
      await standing(page);
      expect(await page.locator("[data-member-delete], [data-unit-tree-actions]").count()).toBe(0);
    } finally {
      await page.context().close();
    }

    expect((await call(`/api/organization/units/${unit}/removal`, "GET", undefined, memberCookie)).status).toBe(403);
  }, 60_000);
});
