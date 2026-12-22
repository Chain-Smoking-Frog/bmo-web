import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { INVITE_ACCOUNTS, INVITE_ROOM, OPENING_WORDS } from "../support/invite-room";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import type { UnitChoice } from "../../apps/web/shared/people";

// A unit's picture where units are shown and chosen (docs/web.md, 「Profile photos」, 「System and organisation」 and the
// room screen's section on making a room and adding a contact): the organisation's structure, the invitations'
// unit tree, a select choosing a unit's parent, the BMO permission rows and the add-a-contact dialog's organisations each lead a
// unit keeping a picture with it, drawn, and a unit keeping none with its mark. Read at a desk's width and a phone's, by
// the finger on a phone.
//
// It drives the console given in BMO_CONSOLE_TEST_URL, the one tests/support/browser-console.ts stands up.

const origin = process.env.BMO_CONSOLE_TEST_URL;
const ADMINISTRATOR = { name: "org-settings", password: "fixture-password-2666" };
// A unit's BMO permission rows are read by a head of the unit, so the company's head reads them.
const HEAD = { name: "picture-head", password: "fixture-password-4505" };
const RUN = `${Date.now().toString(36)}-faces`;
// A grey square, wide enough that the smallest place it is drawn in still reads it at a width of a pixel or more.
const SQUARE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIKMb3RD77SAA6VEEAoFAIBAIBAKBQCAQfA8G320AeXC6efoAAAAASUVORK5CYII=", "base64");
const WIDTHS = [
  [1280, 900, false],
  [360, 780, true]
] as const;

let browser: Browser | null = null;
let cookie = "";
let headCookie = "";
// A company keeping no picture, a team under it keeping one, and a crew beside the team keeping none.
let company = 0;
let team = 0;
let crew = 0;
// The address of the team's picture, as the account service carries it on the unit.
let teamPicture = "";

async function administer<T>(path: string, method: string, body?: unknown): Promise<T> {
  const answer = await fetch(`${origin}${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  expect({ path, ok: answer.ok }).toEqual({ path, ok: true });

  return (await answer.json().catch(() => null)) as T;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ADMINISTRATOR) });

  expect(login.ok).toBe(true);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  company = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `company-${RUN}`, parent: null })).id;
  team = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `team-${RUN}`, parent: company })).id;
  crew = (await administer<{ id: number }>("/api/organization/units", "POST", { name: `crew-${RUN}`, parent: company })).id;

  const users = await administer<{ user: string; name: string }[]>("/api/users", "GET");
  const head = encodeURIComponent(users.find((one) => one.name === HEAD.name)!.user);

  await administer(`/api/organization/users/${head}/unit`, "PUT", { unit: company });
  await administer(`/api/organization/units/${company}/heads/${head}`, "PUT");

  const headLogin = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(HEAD) });

  expect(headLogin.ok).toBe(true);
  headCookie = headLogin.headers.get("set-cookie")!.split(";")[0]!;

  const form = new FormData();

  form.append("picture", new Blob([SQUARE], { type: "image/png" }), "team.png");

  const set = await fetch(`${origin}/api/organization/units/${team}/picture`, { method: "PUT", headers: { cookie }, body: form });

  expect(set.ok).toBe(true);

  const units = await administer<{ id: number; picture?: string | null }[]>("/api/organization/units", "GET");

  teamPicture = units.find((unit) => unit.id === team)?.picture ?? "";
  expect(teamPicture).toMatch(new RegExp(`^/units/${team}/picture\\?v=\\d+$`));
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function signedIn(as: string, width: number, height: number, phone: boolean): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: "block", reducedMotion: "reduce" });
  const at = as.indexOf("=");

  await context.addCookies([{ name: as.slice(0, at), value: as.slice(at + 1), url: origin! }]);

  return context;
}

// A press where a person's hand lands: the element itself is what stands at its centre, nothing over it. A list that
// draws its rows again under the press, as a search list does once a choice is made, is pressed on its row drawn anew.
async function press(page: Page, target: Locator, phone: boolean, tries = 3): Promise<void> {
  try {
    await target.scrollIntoViewIfNeeded();
  } catch (error) {
    if (tries <= 1 || !String(error).includes("not attached")) throw error;
    await target.waitFor({ timeout: 10_000 });

    return await press(page, target, phone, tries - 1);
  }

  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const reached = await target.evaluate((one, [px, py]) => {
    const top = document.elementFromPoint(px!, py!);

    return top !== null && (one === top || one.contains(top));
  }, [x, y]);

  expect(reached).toBe(true);

  if (phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

// The picture a place leads with, drawn from the unit's own address and loaded whole.
async function drawsPicture(place: Locator, unit: number): Promise<void> {
  const face = place.locator("img").first();

  await face.waitFor({ timeout: 10_000 });
  // An image just put in can read as complete before its file is decoded, so the check waits on its decoding; a file
  // that cannot be drawn is let through to the check below, which names it.
  await face.evaluate((img: HTMLImageElement) => img.decode().catch(() => undefined));
  expect(await face.evaluate((img: HTMLImageElement) => ({ drawn: img.naturalWidth > 0, from: new URL(img.currentSrc || img.src).pathname }))).toEqual({
    drawn: true,
    from: expect.stringContaining(`/api/organization/units/${unit}/picture`)
  });
}

// The mark a place leads with where its unit keeps no picture, and no picture.
async function drawsMark(place: Locator, icon: string): Promise<void> {
  await place.locator(`.${icon.replace("i-material-symbols-", "i-material-symbols\\:")}`).first().waitFor({ timeout: 10_000 });
  expect(await place.locator("img").count()).toBe(0);
}

describe.skipIf(!origin || !touchReady())("a unit's picture where units are shown and chosen", () => {
  for (const [width, height, phone] of WIDTHS) {
    test(`leads the add-a-contact dialog's organisations and their chips for a member, ${width}px wide`, async () => {
      const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(INVITE_ACCOUNTS.writer) });

      expect(login.ok).toBe(true);

      const context = await signedIn(login.headers.get("set-cookie")!.split(";")[0]!, width, height, phone);

      try {
        const page = await context.newPage();
        // The organisations a search finds stand in for the reader's company: the team with its picture, the crew without.
        const found: UnitChoice[] = [
          { id: team, name: `team-${RUN}`, shortName: null, path: [`company-${RUN}`], picture: teamPicture, people: 0 },
          { id: crew, name: `crew-${RUN}`, shortName: null, path: [`company-${RUN}`], picture: null, people: 0 }
        ];

        await page.route((url) => url.pathname.endsWith("/api/people/units"), (route) => route.fulfill({ json: found }));
        await page.goto(`${origin}/rooms/${INVITE_ROOM}`, { waitUntil: "load" });
        await page.getByText(OPENING_WORDS).first().waitFor({ timeout: 60_000 });
        await press(page, page.locator("[data-title-bar] [data-room-menu]"), phone);
        await press(page, page.getByRole("menuitem", { name: wording("members.action.let_in") }), phone);

        const dialog = page.getByRole("dialog", { name: wording("members.title.let_in") });

        await dialog.waitFor({ timeout: 10_000 });
        await press(page, dialog.getByLabel(wording("members.label.choice")).first(), phone);
        if (phone) await press(page, page.locator("[data-reka-popper-content-wrapper] input").first(), phone);
        await page.keyboard.type(RUN);

        const option = (name: string): Locator => page.getByRole("option").filter({ hasText: name }).first();

        // A member who neither heads the team nor administers reads its picture all the same.
        await drawsPicture(option(`team-${RUN}`), team);
        await drawsMark(option(`crew-${RUN}`), "i-material-symbols-groups-outline");
        await press(page, option(`team-${RUN}`), phone);
        // A choice clears the search, so the crew is found again before it is chosen.
        await page.locator("[data-reka-popper-content-wrapper] input").first().fill(RUN);
        await press(page, option(`crew-${RUN}`), phone);
        await page.keyboard.press("Escape");

        const chip = (name: string): Locator => dialog.locator("[data-room-chosen] > *").filter({ hasText: name }).first();

        await drawsPicture(chip(`team-${RUN}`), team);
        await drawsMark(chip(`crew-${RUN}`), "i-material-symbols-groups-outline");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
