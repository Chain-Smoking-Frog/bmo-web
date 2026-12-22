import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, BrowserContext, Page } from "playwright-core";
import type { PersonView } from "../../apps/web/shared/people";
import type { UserProfile } from "../../apps/web/shared/types";

// One person's page (docs/web.md, 「Person's page」): the head with the face, its contacts and affiliation, what one's
// own page changes where it stands, and the button that opens the room two people talk in alone. Another person's page
// is served through the page's own route, and so are the pictures and the direct room; one's own page and profile are
// the console's own. The suite stands up no console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// The account the harness links a sender to, and a member whose rooms section only reads.
const OWNER = { name: "pictures", password: "fixture-password-2262" };
const READER = { name: "people-reader", password: "fixture-password-2801" };
// The numbers of that account, one of which the pictures list names its picture under for its own screens.
const OWN_SENDERS = [9, 1];
// A room every account of the console under test reads.
const READ_CHAT = -9_002_000_000_003;
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==", "base64");

const OTHER: PersonView = {
  user: "987654",
  name: "tester-other",
  organization: "tester-company",
  jobTitle: "tester-title",
  message: "tester-message",
  picture: "/api/avatars/person/777?v=1",
  rank: "tester-rank",
  duty: "tester-duty",
  landline: "02 000 0000",
  mobile: "",
  email: "tester@example.com",
  talk: true
};
const LONG = "x".repeat(90);
const BARE: PersonView = { user: "987653", name: LONG, organization: LONG, jobTitle: "", message: LONG, talk: false };
const WIDE: PersonView = { ...OTHER, user: "987652", name: LONG, duty: LONG, email: `${LONG}@example.com`, posts: [{ unit: { id: 1, name: LONG } }] as PersonView["posts"] };

let browser: Browser | null = null;
const cookies = {} as Record<"owner" | "reader", string>;
let ownId = "";
let kept: UserProfile | null = null;

async function signIn(account: typeof OWNER): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

async function profileOf(method: "GET" | "PUT", body?: UserProfile): Promise<UserProfile> {
  const reply = await fetch(`${origin}/api/users/${ownId}/profile`, {
    method,
    headers: { cookie: cookies.owner, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  expect(reply.ok).toBe(true);

  return (await reply.json()) as UserProfile;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookies.owner = await signIn(OWNER);
  cookies.reader = await signIn(READER);
  const session = (await (await fetch(`${origin}/api/_auth/session`, { headers: { cookie: cookies.owner } })).json()) as { user: { id: number } };

  ownId = String(session.user.id);
  kept = await profileOf("GET");
  await profileOf("PUT", { ...kept, jobTitle: "tester-title", landline: "02 111 1111", message: "" });
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  if (kept !== null) await profileOf("PUT", kept);
  await browser?.close();
}, BROWSER_HOOK_MS);

async function open(width: number, who: "owner" | "reader" = "owner"): Promise<{ context: BrowserContext; page: Page }> {
  const phone = width < 500;
  const context = await browser!.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
  const at = cookies[who].indexOf("=");

  await context.addCookies([{ name: cookies[who].slice(0, at), value: cookies[who].slice(at + 1), url: origin! }]);
  for (const person of [OTHER, BARE, WIDE]) {
    await context.route(new RegExp(`/api/people/${person.user}$`), (route) => route.fulfill({ json: person }));
  }
  await context.route(/\/api\/avatars\/person\/777\?/, (route) => route.fulfill({ body: PIXEL, contentType: "image/png" }));

  return { context, page: await context.newPage() };
}

async function visit(page: Page, user: string): Promise<void> {
  await page.goto(`${origin}/people/${user}`, { waitUntil: "load" });
  await page.locator("[data-person-head]").waitFor({ timeout: 30_000 });
}

const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => Math.max(...[document.documentElement, ...document.querySelectorAll("[data-person-head], [data-person-contact], [data-person-affiliation]")].map((one) => one.scrollWidth - one.clientWidth)));

const question = (page: Page) => page.getByRole("dialog", { name: wording("common.title.discard_changes") });

describe.skipIf(!origin || !touchReady())("a person's page", () => {
  for (const width of [1280, 360]) {
    test(`another's page heads with the face, groups the rest and changes nothing, ${width}px wide`, async () => {
      const { context, page } = await open(width);

      try {
        await visit(page, OTHER.user);

        const head = page.locator("[data-person-head]");

        for (const said of [OTHER.name, OTHER.jobTitle, OTHER.organization, OTHER.message!]) await head.getByText(said, { exact: true }).waitFor();

        const picture = head.locator("img[data-profile-face], [data-profile-face] img").first();

        await picture.waitFor();
        expect(await picture.getAttribute("width")).toBe("96");
        expect((await picture.boundingBox())!.width).toBe(96);
        await head.getByRole("button", { name: wording("room.aria.avatar_enlarge", { name: OTHER.name }) }).click();

        const viewer = page.getByRole("dialog");

        await viewer.waitFor();
        await page.keyboard.press("Escape");
        await viewer.waitFor({ state: "detached" });

        const contact = page.locator("[data-person-contact]");

        expect(await contact.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(["tel:020000000", "mailto:tester@example.com"]);
        expect(await contact.textContent()).toContain("—");
        expect(await page.locator("[data-person-rank]").textContent()).toContain(OTHER.rank!);
        expect(await page.locator("[data-person-duty]").textContent()).toContain(OTHER.duty!);
        expect(await page.locator("[data-person-picture], [data-person-profile], [data-person-message-form]").count()).toBe(0);
        expect(await page.getByRole("button", { name: wording("people.action.change_message") }).count()).toBe(0);

        await visit(page, BARE.user);
        expect(await page.locator("[data-person-contact], [data-person-affiliation], [data-person-job-title], [data-person-talk]").count()).toBe(0);
        // With no picture the face is its letter, and no control.
        expect((await page.locator("[data-person-head] [data-profile-face]").textContent())?.trim()).toBe("X");
        expect(await page.locator("[data-person-head] [role='button']").count()).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await visit(page, WIDE.user);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`one's own page saves and empties the message where it stands, and asks before a draft is thrown away, ${width}px wide`, async () => {
      const { context, page } = await open(width);

      try {
        await visit(page, ownId);

        const message = page.locator("[data-person-head] [data-person-message]");
        const form = page.locator("[data-person-message-form]");
        const pen = page.getByRole("button", { name: wording("people.action.change_message") });
        const field = form.getByRole("textbox");
        const cancel = form.getByRole("button", { name: wording("common.action.cancel") });
        const save = form.getByRole("button", { name: wording("common.action.save") });

        expect((await message.textContent())?.trim()).toBe(wording("people.label.message_empty"));
        expect(await page.locator("[data-person-talk]").count()).toBe(0);

        await pen.click();
        expect(await save.isDisabled()).toBe(true);
        await cancel.click();
        await form.waitFor({ state: "detached" });
        expect(await question(page).count()).toBe(0);

        await pen.click();
        await field.fill("tester-draft");
        await cancel.click();
        await question(page).getByRole("button", { name: wording("common.action.cancel") }).click();
        await question(page).waitFor({ state: "detached" });
        expect(await field.inputValue()).toBe("tester-draft");
        await page.goBack();
        await question(page).getByRole("button", { name: wording("common.action.discard") }).click();
        await form.waitFor({ state: "detached" });
        expect(new URL(page.url()).pathname.endsWith(`/people/${ownId}`)).toBe(true);

        const before = await profileOf("GET");

        await pen.click();
        await field.fill("tester-saved");
        await save.click();
        await form.waitFor({ state: "detached" });
        expect((await message.textContent())?.trim()).toBe("tester-saved");
        expect(await profileOf("GET")).toEqual({ ...before, message: "tester-saved" });

        await pen.click();
        await field.fill("");
        await save.click();
        await form.waitFor({ state: "detached" });
        expect((await message.textContent())?.trim()).toBe(wording("people.label.message_empty"));
        expect((await profileOf("GET")).message).toBe("");

        const dialog = page.getByRole("dialog", { name: wording("account.title.profile") });

        await page.locator("[data-person-profile]").click();
        await dialog.getByRole("button", { name: wording("common.action.cancel") }).click();
        await dialog.waitFor({ state: "detached" });
        await page.locator("[data-person-profile]").click();
        await dialog.locator("[data-profile-message]").fill("tester-form");
        await dialog.getByRole("button", { name: wording("common.action.save") }).click();
        await dialog.waitFor({ state: "detached" });
        await message.getByText("tester-form").waitFor();
        await profileOf("PUT", { ...before, message: "" });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`one's own picture is saved and taken away on the page, ${width}px wide`, async () => {
      const { context, page } = await open(width);
      const asked: string[] = [];
      let set = false;

      await context.route(/\/api\/avatars(?:\?.*)?$/, async (route) => {
        const listed = (await (await route.fetch()).json()) as { kind: string; id: number }[];
        const others = listed.filter((one) => !(one.kind === "person" && OWN_SENDERS.includes(one.id)));
        const own = OWN_SENDERS.map((id) => ({ kind: "person", id, url: "/api/avatars/person/777?v=2" }));

        await route.fulfill({ json: set ? [...others, ...own] : others });
      });
      await context.route(/\/api\/account\/picture$/, async (route) => {
        asked.push(route.request().method());
        set = route.request().method() === "PUT";
        await route.fulfill({ json: { items: [] } });
      });

      try {
        await visit(page, ownId);
        await page.locator("[data-person-picture]").click();

        const setting = page.locator("[data-picture-setting='own']");
        const faced = page.locator("[data-person-head] img");

        await setting.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PIXEL });
        await setting.locator("[data-picture-save]").click();
        await faced.waitFor();
        await setting.locator("[data-picture-clear]").click();
        await faced.waitFor({ state: "detached" });
        expect(asked).toEqual(["PUT", "DELETE"]);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`the talk button opens the room, says a refusal, and stands for nobody who may not, ${width}px wide`, async () => {
      const { context, page } = await open(width);
      const bodies: unknown[] = [];
      let refused = true;

      await context.route(/\/api\/rooms\/direct$/, async (route) => {
        bodies.push(route.request().postDataJSON());
        await route.fulfill(refused ? { status: 403, json: { statusCode: 403, message: "tester-refusal", statusMessage: "tester-refusal" } } : { json: { chatId: READ_CHAT, title: "tester-room", missed: [{ name: "tester-missed", reason: "tester-reason" }] } });
      });

      try {
        await visit(page, OTHER.user);
        await page.locator("[data-person-talk]").click();
        await page.locator("[data-person-failure]").getByText("tester-refusal").waitFor();
        refused = false;
        await page.locator("[data-person-talk]").click();
        await page.waitForURL((url) => url.pathname.endsWith(`/rooms/${READ_CHAT}`), { timeout: 30_000 });
        expect(bodies).toEqual([{ user: OTHER.user }, { user: OTHER.user }]);
        await page.getByText(wording("room.message.room_open_missed", { count: 1 })).waitFor();
        await page.getByText(wording("room.message.room_open_missed_one", { names: "tester-missed", reason: "tester-reason" })).waitFor();
      } finally {
        await context.close();
      }

      const reader = await open(width, "reader");

      try {
        await visit(reader.page, OTHER.user);
        await reader.page.waitForLoadState("networkidle").catch(() => undefined);
        expect(await reader.page.locator("[data-person-talk]").count()).toBe(0);
      } finally {
        await reader.context.close();
      }
    }, 120_000);
  }
});
