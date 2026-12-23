import { CONSOLE_LANGUAGES, LANGUAGE_LOOKS } from "../../apps/web/shared/languages";
import { wordingIn } from "../../apps/web/shared/wording";

import type { ConsoleLanguage } from "../../apps/web/shared/languages";
import type { Page } from "playwright-core";

// What the words of a delegation select owe the screen (docs/web.md, 「Dropdowns」): the control stands as wide as the
// longest of its three choices whatever is chosen, so no word is cut in the closed control, nor in the list that opens
// at its width with the chosen row's check taking room from the label. A control running past the screen is cut too,
// and the document's own width says nothing about that: an inner scroll area hides what stands past the edge, so every
// edge here is read against the screen itself.

// The four languages the console speaks, each with the tag a browser context asks in for the console to read itself in
// it (docs/web.md, 「Wording and the language pack」).
export const CONSOLE_LANGUAGE_TAGS: { language: ConsoleLanguage; locale: string }[] =
  CONSOLE_LANGUAGES.map((language) => ({ language, locale: LANGUAGE_LOOKS[language].tag }));

// The three words every delegation select offers, in the language the screen speaks; the top node follows the default.
export function delegationWords(language: ConsoleLanguage, top = false): string[] {
  const t = wordingIn(language);

  return [t(top ? "org_agents.label.delegation_default" : "org_agents.label.delegation_inherit"), t("org_agents.label.delegation_allow"), t("org_agents.label.delegation_lock")];
}

export interface DelegationStanding {
  // The address every select's own button answers to, the page's or a dialog's.
  selector: string;
  // Whether the reader presses with a finger, which opens the list with a tap.
  phone: boolean;
  // The language the screen speaks, whose three words the lists are read in.
  language: ConsoleLanguage;
  // Whether the screen is the platform's node.
  top?: boolean;
  // Where the section is read by parts that each answer at their own time, how many selects all of them together
  // owe: the read waits for that many to stand before it counts, so a part that never answers fails here instead of
  // leaving its selects unmeasured. Where none is given, the first select's standing is what the read waits on.
  expect?: number;
}

// Every delegation select standing under `selector`: each of its three choices taken in turn, the closed control read
// before the first and after every one — its chosen word whole, its own edges inside the screen — and the list opened
// at its width read with all three words whole, the chosen row's check among them. A control locked from above cannot
// be chosen, so only its closed state is read there.
export async function wordsStandWhole(page: Page, given: DelegationStanding): Promise<void> {
  const selects = page.locator(given.selector);

  if (given.expect === undefined) await selects.first().waitFor({ timeout: 20_000 });
  else await allStand(page, given);

  const count = await selects.count();

  for (let at = 0; at < count; at += 1) {
    const select = selects.nth(at);

    await select.scrollIntoViewIfNeeded();
    await closedStands(page, given, at);

    if (await select.isDisabled()) continue;

    for (const word of delegationWords(given.language, given.top)) {
      await chooseWord(page, given, at, word);
      await closedStands(page, given, at);
    }
  }
}

// Every select the section owes standing: a part that reads on its own may answer later than its neighbours, and
// counting before all of them stand would measure only the few that came first and pass with the rest never drawn.
async function allStand(page: Page, given: DelegationStanding): Promise<void> {
  const want = given.expect ?? 0;
  const stood = await page
    .waitForFunction(({ selector, want }) => document.querySelectorAll(selector).length >= want, { selector: given.selector, want }, { timeout: 20_000 })
    .then(() => true, () => false);

  if (!stood) throw new Error(`${given.selector} never stood as ${want} selects: ${await page.locator(given.selector).count()} stood when it timed out`);
}

// The closed control: the chosen word whole in it, and both its edges inside the screen.
async function closedStands(page: Page, given: DelegationStanding, at: number): Promise<void> {
  const read = await page.evaluate(({ at, selector }) => {
    const control = document.querySelectorAll<HTMLElement>(selector)[at];
    const value = control?.querySelector<HTMLElement>('[data-slot="value"]') ?? null;
    const box = control?.getBoundingClientRect();

    return {
      word: value?.textContent?.trim() ?? "",
      named: value !== null,
      cut: value !== null && value.scrollWidth > value.clientWidth,
      scrollW: value?.scrollWidth ?? 0,
      clientW: value?.clientWidth ?? 0,
      left: box?.left ?? 0,
      right: box?.right ?? 0,
      edge: document.documentElement.clientWidth
    };
  }, { at, selector: given.selector });

  const where = `${given.selector} #${at}`;

  if (!read.named) throw new Error(`${where} names no chosen word: its control holds no [data-slot="value"]`);
  if (read.cut) throw new Error(`the word "${read.word}" is cut in the closed control at ${where}: ${read.scrollW}px of words in ${read.clientW}px`);
  if (read.left < -0.5 || read.right > read.edge + 0.5) {
    throw new Error(`the control at ${where} stands past the screen: its edges ${read.left}..${read.right} against the screen's ${read.edge}`);
  }
}

// One choice taken from the opened list: the list read whole first, the choice pressed, and the control awaited on the
// word it now names — which is once the screen has written the choice and read the row again.
async function chooseWord(page: Page, given: DelegationStanding, at: number, word: string): Promise<void> {
  const select = page.locator(given.selector).nth(at);

  await select.scrollIntoViewIfNeeded();

  if (given.phone) await select.tap();
  else await select.click();

  const list = page.getByRole("listbox");

  await list.waitFor({ timeout: 10_000 });

  const rows = await list.evaluate((content) =>
    [...content.querySelectorAll<HTMLElement>('[data-slot="itemLabel"]')].map((label) => ({
      word: label.textContent?.trim() ?? "",
      cut: label.scrollWidth > label.clientWidth,
      scrollW: label.scrollWidth,
      clientW: label.clientWidth
    }))
  );

  const where = `${given.selector} #${at}`;
  const seen = rows.map((row) => row.word);

  if (seen.join("\n") !== delegationWords(given.language, given.top).join("\n")) {
    throw new Error(`the list opened at ${where} holds ${JSON.stringify(seen)}, not the three words of the language`);
  }

  for (const row of rows) {
    if (row.cut) throw new Error(`the word "${row.word}" is cut in the opened list at ${where}: ${row.scrollW}px of words in ${row.clientW}px`);
  }

  await list.getByRole("option", { name: word, exact: true }).click();
  await list.waitFor({ state: "detached", timeout: 10_000 });

  await page.waitForFunction(
    ({ at, selector, word }) =>
      document.querySelectorAll<HTMLElement>(selector)[at]?.querySelector('[data-slot="value"]')?.textContent?.trim() === word,
    { at, selector: given.selector, word },
    { timeout: 15_000 }
  );
}
