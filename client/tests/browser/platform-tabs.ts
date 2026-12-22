import { wording } from "../../apps/web/shared/wording";

import type { Page } from "playwright-core";

// The platform screen's pages the node holds, in the settings tree's order (docs/web.md, 「System and organisation」):
// a branch the tree stands closed is opened by its chevron as a hand opens it, and the pages are read off the rows,
// a branch's own row being no page. On a narrow screen the tree stands in a drawer, which is opened from the head
// row's button and closed again once read.
export async function platformTabs(page: Page): Promise<string[]> {
  const tree = page.locator(`[data-choice-tree][aria-label="${wording("organization.label.settings_list")}"]`).last();
  const opener = page.locator("[data-organization-head] [data-choice-sidebar-open]").first();

  await headStands(page);

  const drawn = await opener.isVisible().catch(() => false);

  if (drawn) await opener.click();

  await tree.waitFor({ timeout: 20_000 });
  await page.waitForFunction((label) => (document.querySelectorAll(`[data-choice-tree][aria-label="${label}"] [data-choice-tree-row]`).length ?? 0) > 0, wording("organization.label.settings_list"), {
    timeout: 20_000
  });

  // Every branch standing closed is opened, one press each, until none is.
  for (let turn = 0; turn < 8; turn += 1) {
    const closed = tree.locator('[role="treeitem"][aria-expanded="false"] [data-choice-tree-toggle]');

    if ((await closed.count()) === 0) break;

    await closed.first().click();
  }

  const names = await tree.locator('[role="treeitem"]').evaluateAll((items) =>
    items
      .filter((item) => !item.hasAttribute("aria-expanded"))
      .map((item) => item.querySelector("[data-choice-tree-row]")?.textContent?.trim() ?? "")
      .filter((name) => name !== "")
  );

  if (drawn) {
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10_000 });
  }

  return names;
}

// The head row standing with its page named: the page's title or its tabs beside the trees, or the page's button
// where the trees stand in drawers.
async function headStands(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const shown = (one: Element | null | undefined) => one instanceof HTMLElement && one.offsetParent !== null;
      const openers = document.querySelectorAll("[data-organization-head] [data-choice-sidebar-open]");

      return shown(document.querySelector("[data-organization-page-title]")) || shown(document.querySelector("[data-organization-tabs]")) || shown(openers[0]);
    },
    null,
    { timeout: 20_000 }
  );
}

// The sections the open page draws, by their keys, in their order.
export async function sectionsShown(page: Page): Promise<string[]> {
  return await page.locator("[data-organization-section]").evaluateAll((all) => all.map((one) => one.getAttribute("data-organization-section") ?? ""));
}

// The page open, by its name as the head row says it: the page's title where the trees stand beside it, the page's
// button in the head row where they stand in drawers.
export async function pageOpen(page: Page): Promise<string> {
  const title = page.locator("[data-organization-page-title]");
  const opener = page.locator("[data-organization-head] [data-choice-sidebar-open]").first();

  await headStands(page);

  if (await title.isVisible().catch(() => false)) return (await title.innerText()).trim();
  if (await opener.isVisible().catch(() => false)) return (await opener.innerText()).trim();

  // Beside the trees a page of several tabs stands them in place of its title, their list named after the page.
  return (await page.locator("[data-organization-tabs] [aria-label]").first().getAttribute("aria-label"))!.trim();
}

// A page chosen in the settings tree as a hand chooses it: its drawer opened first on a narrow screen, the branch
// holding it opened by its chevron where it stands closed, and its row pressed.
export async function choosePage(page: Page, name: string): Promise<void> {
  const opener = page.locator("[data-organization-head] [data-choice-sidebar-open]").first();

  await headStands(page);

  if (await opener.isVisible().catch(() => false)) await opener.click();

  const tree = page.locator(`[data-choice-tree][aria-label="${wording("organization.label.settings_list")}"]`).last();

  await tree.waitFor({ timeout: 20_000 });

  for (let turn = 0; turn < 8; turn += 1) {
    if ((await tree.locator(`[data-choice-tree-row]`, { hasText: name }).count()) > 0) break;

    const closed = tree.locator('[role="treeitem"][aria-expanded="false"] [data-choice-tree-toggle]');

    if ((await closed.count()) === 0) break;

    await closed.first().click();
  }

  await tree.locator("[data-choice-tree-row]").filter({ hasText: new RegExp(`^${name}$`) }).first().click();
}

// The open page's tabs, by their names, in their order; none where it holds one.
export async function pageTabs(page: Page): Promise<string[]> {
  return (await page.locator('[data-organization-tabs] [role="tab"]').allInnerTexts()).map((name) => name.trim());
}
