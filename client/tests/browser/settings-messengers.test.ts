import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { wording } from "../../apps/web/shared/wording";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Locator, Page } from "playwright-core";

// The settings' messengers section as a hand works it (docs/web.md, 「Settings」, the messengers section): each chat
// service the receiver lists stands as a row, whose dialog sets the reader's own sign-in with its name or the account
// signed in on a node they reach, shown by its label and chosen only where there is a choice, keeps a node the account
// names that they no longer reach marked so until another is chosen, asks before a change is thrown away, and takes
// the account away again. Where the
// service declares a credential the reader supplies themselves, the dialog asks it masked, names it by the pack's word
// for the field, and later says only that a value stands. It drives the console
// tests/support/browser-console.ts stands up, whose receiver lists the room's record and two chat services, of which the
// section stands the two chats alone — the record road holds no account of a person's; the suite stands up no
// console, so there it skips.

const origin = process.env.BMO_CONSOLE_TEST_URL;
// An account with a user of the account service, whose messenger accounts are its own.
const ACCOUNT = { name: "pictures", password: "fixture-password-2262" };
// One that stands on a node of its own and is designated onto a second, its default.
const NODES_ACCOUNT = { name: "messenger-nodes", password: "fixture-password-4010" };
// One that reaches a single node, labelled by the agency, which is taken with no choice offered.
const ONE_NODE_ACCOUNT = { name: "messenger-one-node", password: "fixture-password-4407" };
// One whose accounts on both chat services name a node they no longer reach, beside a node they co-own.
const GONE_NODE_ACCOUNT = { name: "messenger-gone-node", password: "fixture-password-4408" };

let browser: Browser | null = null;
let cookie = "";
let nodesCookie = "";
let oneNodeCookie = "";
let goneNodeCookie = "";

async function signedIn(account: { name: string; password: string }): Promise<string> {
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(account) });

  expect(login.ok).toBe(true);

  return login.headers.get("set-cookie")!.split(";")[0]!;
}

beforeAll(async () => {
  if (!origin || !touchReady()) return;

  cookie = await signedIn(ACCOUNT);
  nodesCookie = await signedIn(NODES_ACCOUNT);
  oneNodeCookie = await signedIn(ONE_NODE_ACCOUNT);
  goneNodeCookie = await signedIn(GONE_NODE_ACCOUNT);
  browser = await chromium.launch();
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

// Whether nothing stands over the middle of what a finger presses.
async function reached(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);

    return top !== null && (top === element || element.contains(top));
  });
}

// The space between what stands for the node in the dialog and the line under it saying what the node needs.
async function gapUnder(form: Locator, selector: string): Promise<number> {
  const above = await form.locator(selector).boundingBox();
  const needs = await form.locator("[data-messenger-node-needs]").boundingBox();

  return Math.round(needs!.y - (above!.y + above!.height));
}

describe.skipIf(!origin || !touchReady())("the settings' messengers section", () => {
  // A page of the settings at the messengers section, signed in by a cookie, at a width.
  async function opened(signed: string, width: number, height: number, phone: boolean) {
    const context = await browser!.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", reducedMotion: "reduce" });
    const at = signed.indexOf("=");

    await context.addCookies([{ name: signed.slice(0, at), value: signed.slice(at + 1), url: origin! }]);

    const page = await context.newPage();

    await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });

    return { context, page };
  }

  // The row's dialog opened, and the way of the account chosen in it by its place in the list.
  async function editing(page: Page, service: string, way: number) {
    const row = page.locator(`[data-messenger='${service}']`);

    await row.locator("[data-messenger-edit]").waitFor({ timeout: 30_000 });
    expect(await reached(page, `[data-messenger='${service}'] [data-messenger-edit]`)).toBe(true);
    await row.locator("[data-messenger-edit]").click();

    const form = page.locator("[data-messenger-form]");

    await form.waitFor({ timeout: 15_000 });
    await form.locator("[data-messenger-mode]").click();
    await page.getByRole("option").nth(way).click();

    return { row, form };
  }

  for (const [width, height, phone] of [[1280, 900, false], [360, 780, true]] as const) {
    test(`sets one's own sign-in on a chat service, reads it back and takes it away, ${width}px wide`, async () => {
      const { context, page } = await opened(cookie, width, height, phone);

      try {
        await page.locator("[data-messenger='chat-a']").waitFor({ timeout: 30_000 });
        // The two chat services and the node service a unit declared.
        expect(await page.locator("[data-messenger]").count()).toBe(3);

        // A reader who reaches no node is told so where the account signed in on a PC would connect from.
        const { row, form } = await editing(page, "chat-a", 2);

        await form.locator("[data-messenger-no-node]").waitFor({ timeout: 15_000 });
        expect(await form.locator("[data-messenger-node]").count()).toBe(0);

        await form.locator("[data-messenger-mode]").click();
        await page.getByRole("option").nth(1).click();
        await form.locator("[data-messenger-handle]").fill(`tester-${width}`);
        await page.locator("[data-messenger-save]").click();
        await form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(`tester-${width}`).waitFor({ timeout: 15_000 });

        // Read back on a fresh open, as it stands on the account service.
        await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
        await row.getByText(`tester-${width}`).waitFor({ timeout: 30_000 });

        const again = await editing(page, "chat-a", 0);

        await page.locator("[data-messenger-save]").click();
        await again.form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.mode_none"), { exact: true }).waitFor({ timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`keeps a sign-in one field at a time, each sentence of its note on a line of its own, ${width}px wide`, async () => {
      const { context, page } = await opened(cookie, width, height, phone);

      try {
        const first = await editing(page, "chat-b", 1);
        const note = first.form.locator("[data-messenger-sign-in-note]");

        await first.form.locator("[data-messenger-handle]").fill(`signer-${width}`);
        await note.waitFor({ timeout: 15_000 });

        // The note asks for the sign-in, or says it is kept where an earlier width kept one, a sentence a line.
        const lines = await note.evaluate((element) => (element as HTMLElement).innerText.trim().split("\n"));
        const asked = wording("messengers.message.sign_in_ask").split("\n");

        expect(lines).toEqual(lines[0] === asked[0] ? asked : wording("messengers.message.sign_in_kept").split("\n"));
        await first.form.getByText(wording("messengers.label.field_code"), { exact: true }).waitFor({ timeout: 10_000 });

        // One field typed alone is kept, where the form once asked for every field.
        await first.form.locator("[data-messenger-sign-in='login']").fill("someone");
        await page.locator("[data-messenger-save]").click();
        await first.form.waitFor({ state: "detached", timeout: 15_000 });

        // Opened again, the note says it is kept, and a later value, a login code, goes in alone.
        const later = await editing(page, "chat-b", 1);
        const kept = later.form.locator("[data-messenger-sign-in-note]");

        await kept.getByText(wording("messengers.message.sign_in_kept").split("\n")[0]!).waitFor({ timeout: 15_000 });
        expect(await kept.evaluate((element) => (element as HTMLElement).innerText.trim().split("\n"))).toEqual(
          wording("messengers.message.sign_in_kept").split("\n")
        );
        await later.form.locator("[data-messenger-handle]").fill(`signer-${width}`);
        await later.form.locator("[data-messenger-sign-in='code']").fill("12345");
        await page.locator("[data-messenger-save]").click();
        await later.form.waitFor({ state: "detached", timeout: 15_000 });

        const away = await editing(page, "chat-b", 0);

        await page.locator("[data-messenger-save]").click();
        await away.form.waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`connects an account signed in on a PC from the node chosen, its default until then, ${width}px wide`, async () => {
      const { context, page } = await opened(nodesCookie, width, height, phone);

      try {
        const service = phone ? "chat-b" : "chat-a";
        const { row, form } = await editing(page, service, 2);
        const node = form.locator("[data-messenger-node]");

        // The choice of nodes stands with the reader's default taken, marked as the default value, and what the node
        // needs stands under it at a field's gap to its help, one group with it.
        await node.waitFor({ timeout: 15_000 });
        expect(await gapUnder(form, "[data-messenger-node]")).toBe(8);
        expect((await node.textContent())?.trim()).toBe(wording("messengers.label.node_default", { node: "node-shared" }));
        await node.click();
        await page.getByRole("option", { name: "node-own", exact: true }).click();

        // Closing with the change asks, the way back keeps it, and the save sets it.
        const discard = page.getByRole("button", { name: wording("common.action.discard"), exact: true });
        const cancel = page.getByRole("button", { name: wording("common.action.cancel"), exact: true });

        await cancel.first().click();
        await discard.waitFor({ timeout: 10_000 });
        await page.getByRole("button", { name: wording("common.action.cancel"), exact: true }).last().click();
        await discard.waitFor({ state: "hidden", timeout: 10_000 });
        expect((await node.textContent())?.trim()).toBe("node-own");

        // The footer's action stands at its right end.
        const save = page.locator("[data-messenger-save]");
        const edges = await save.evaluate((element) => ({ save: element.getBoundingClientRect().right, footer: element.parentElement!.getBoundingClientRect().right }));

        expect(Math.abs(edges.footer - edges.save)).toBeLessThanOrEqual(1);
        await save.click();
        await form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.node_summary", { node: "node-own" }), { exact: true }).waitFor({ timeout: 15_000 });

        // Opened and closed untouched, it asks nothing; then the account is taken away.
        const untouched = await editing(page, service, 2);

        await cancel.first().click();
        await untouched.form.waitFor({ state: "detached", timeout: 10_000 });
        expect(await discard.count()).toBe(0);

        const away = await editing(page, service, 0);

        await page.locator("[data-messenger-save]").click();
        await away.form.waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`chooses the node a node service a unit declared is read on, by the name it declares, ${width}px wide`, async () => {
      const { context, page } = await opened(nodesCookie, width, height, phone);

      try {
        const row = page.locator("[data-messenger='desk-mail']");

        await row.getByText("Desk Mail", { exact: true }).waitFor({ timeout: 30_000 });

        // Set to nothing, it says the reader's own machine it is read on then, marked as the value it runs on.
        const unset = wording("messengers.label.node_summary", { node: wording("messengers.label.node_default", { node: "node-own" }) });

        await row.getByText(unset, { exact: true }).waitFor({ timeout: 15_000 });

        // It is read through a node alone, so the ways offered are none and a node.
        const { form } = await editing(page, "desk-mail", 1);

        expect(await page.locator("[data-messenger-handle]").count()).toBe(0);
        await form.locator("[data-messenger-node-needs]").getByText(wording("messengers.message.node_service_needs"), { exact: true }).waitFor({ timeout: 15_000 });

        // It starts on the reader's own machine, never the node their runs default to, and saved untouched keeps it.
        const node = form.locator("[data-messenger-node]");

        await node.waitFor({ timeout: 15_000 });
        expect((await node.textContent())?.trim()).toBe(wording("messengers.label.node_default", { node: "node-own" }));
        expect(await reached(page, "[data-messenger-save]")).toBe(true);
        await page.locator("[data-messenger-save]").click();
        await form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.node_summary", { node: "node-own" }), { exact: true }).waitFor({ timeout: 15_000 });

        // Another node chosen is kept as chosen.
        const again = await editing(page, "desk-mail", 1);
        const chosen = again.form.locator("[data-messenger-node]");

        await chosen.click();
        await page.getByRole("option", { name: "node-shared", exact: true }).click();
        await page.locator("[data-messenger-save]").click();
        await again.form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.node_summary", { node: "node-shared" }), { exact: true }).waitFor({ timeout: 15_000 });

        const away = await editing(page, "desk-mail", 0);

        await page.locator("[data-messenger-save]").click();
        await away.form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(unset, { exact: true }).waitFor({ timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`connects an account signed in on a PC from the one node a reader reaches, offering no choice, ${width}px wide`, async () => {
      const { context, page } = await opened(oneNodeCookie, width, height, phone);

      try {
        const service = phone ? "chat-b" : "chat-a";
        const { row, form } = await editing(page, service, 2);

        await form.getByText(wording("messengers.message.node_only", { node: "Node A" }), { exact: true }).waitFor({ timeout: 15_000 });
        expect(await form.locator("[data-messenger-node]").count()).toBe(0);
        expect(await gapUnder(form, "[data-messenger-one-node]")).toBe(8);

        await page.locator("[data-messenger-save]").click();
        await form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.node_summary", { node: "Node A" }), { exact: true }).waitFor({ timeout: 15_000 });

        const away = await editing(page, service, 0);

        await page.locator("[data-messenger-save]").click();
        await away.form.waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`marks a node the account names that the reader no longer reaches, until another is chosen, ${width}px wide`, async () => {
      const { context, page } = await opened(goneNodeCookie, width, height, phone);

      try {
        const service = phone ? "chat-b" : "chat-a";
        const row = page.locator(`[data-messenger='${service}']`);

        // The row says the account's node can no longer be used, rather than standing empty.
        await row.getByText(wording("messengers.label.node_summary_gone", { node: "node-retired" }), { exact: true }).waitFor({ timeout: 30_000 });
        expect(await reached(page, `[data-messenger='${service}'] [data-messenger-edit]`)).toBe(true);
        await row.locator("[data-messenger-edit]").click();

        // The dialog keeps the node, marked so, warns above the choice and offers the node the reader reaches by its label.
        const form = page.locator("[data-messenger-form]");
        const node = form.locator("[data-messenger-node]");
        const warning = form.locator("[data-messenger-node-gone]");

        await node.waitFor({ timeout: 15_000 });
        await warning.getByText(wording("messengers.message.node_gone", { node: "node-retired" }).split("\n")[0]!).waitFor({ timeout: 10_000 });
        expect((await node.textContent())?.trim()).toBe(wording("messengers.label.node_gone", { node: "node-retired" }));
        expect((await warning.boundingBox())!.y).toBeLessThan((await node.boundingBox())!.y);
        expect(await gapUnder(form, "[data-messenger-node]")).toBe(8);

        // Opened and closed untouched, nothing was replaced, so it asks nothing.
        const cancel = page.getByRole("button", { name: wording("common.action.cancel"), exact: true });

        await cancel.first().click();
        await form.waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).count()).toBe(0);

        // Another node chosen and saved, the warning is gone and the row names it by its label.
        await row.locator("[data-messenger-edit]").click();
        await node.waitFor({ timeout: 15_000 });
        expect(await reached(page, "[data-messenger-node]")).toBe(true);
        await node.click();
        // With no default among the nodes it reaches, the first is the one an account naming none takes, marked so.
        await page.getByRole("option", { name: wording("messengers.label.node_default", { node: "Node B" }), exact: true }).click();
        await page.locator("[data-messenger-save]").click();
        await form.waitFor({ state: "detached", timeout: 15_000 });
        await row.getByText(wording("messengers.label.node_summary", { node: "Node B" }), { exact: true }).waitFor({ timeout: 15_000 });

        await row.locator("[data-messenger-edit]").click();
        await form.locator("[data-messenger-one-node], [data-messenger-node]").first().waitFor({ timeout: 15_000 });
        expect(await warning.count()).toBe(0);
      } finally {
        await context.close();
      }
    }, 120_000);

    test(`asks a service's own credential as a secret and never reads it back, ${width}px wide`, async () => {
      const { context, page } = await opened(cookie, width, height, phone);

      try {
        const { form } = await editing(page, "chat-b", 1);
        const field = form.locator("[data-messenger-sign-in='token']");

        await field.waitFor({ timeout: 15_000 });

        // A field whose name says a credential is named by the pack's word for it and shown as the secret it is,
        // where once only a field named for a password was.
        expect(await form.locator("label").filter({ hasText: wording("messengers.label.field_token") }).count()).toBe(1);
        expect(await field.getAttribute("type")).toBe("password");
        expect(await field.getAttribute("autocomplete")).toBe("new-password");

        // One field typed alone is kept, the way the sign-in is kept since a service may ask a value later.
        await field.fill(`tester-token-${width}`);
        await page.locator("[data-messenger-save]").click();
        await form.waitFor({ state: "detached", timeout: 15_000 });

        // Opened again on a fresh page, the value is not read back: only that it stands, and what it takes to change it.
        await page.goto(`${origin}/siren?settings=messengers`, { waitUntil: "load" });
        const again = await editing(page, "chat-b", 1);
        const held = again.form.locator("[data-messenger-sign-in='token']");

        await held.waitFor({ timeout: 15_000 });
        expect(await held.getAttribute("placeholder")).toBe(wording("messengers.label.sign_in_unchanged"));
        expect(await held.inputValue()).toBe("");

        // Closed untouched it asks nothing; then the account is taken away, and the secret stays the reader's own.
        await page.getByRole("button", { name: wording("common.action.cancel"), exact: true }).first().click();
        await again.form.waitFor({ state: "detached", timeout: 10_000 });
        expect(await page.getByRole("button", { name: wording("common.action.discard"), exact: true }).count()).toBe(0);

        const away = await editing(page, "chat-b", 0);

        await page.locator("[data-messenger-save]").click();
        await away.form.waitFor({ state: "detached", timeout: 15_000 });
      } finally {
        await context.close();
      }
    }, 120_000);
  }
});
