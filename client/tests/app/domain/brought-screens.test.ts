import { expect, test } from "bun:test";

import { monitorTabs } from "../../../apps/web/app/domain/hardware";
import { organizationPageOf, organizationTabs, PERSON_NODE } from "../../../apps/web/app/domain/organization";
import { memberListsScreen, screensWithBundles } from "../../../apps/web/app/domain/screens";
import { PLATFORM_NODE } from "../../../apps/web/shared/paths";
import { accessMap, screenMayRead, statedSections } from "../../../apps/web/shared/sections";

import type { ConsolePanel, ConsoleScreen } from "../../../apps/web/shared/console-bundles";

// A screen a service brings is opened by the section the service states (docs/accounts.md, 「Console sections」); the
// relay's refusal of its calls is the server's relay test's.

const screenOfUnit = (name: string, over: Partial<ConsoleScreen>): ConsoleScreen => ({
  name,
  title: `${name}.title`,
  icon: "i-material-symbols-circle",
  screenPath: `/${name}`,
  role: "member",
  module: `/${name}.js`,
  stylesheet: null,
  words: {},
  counted: false,
  sidebarSection: "application",
  ...over
});

test("a person without the stated section's read neither sees the screen in the menu nor opens its address", () => {
  const ledger = screenOfUnit("unit-a", { screenPath: "/ledger", section: "books" });
  const screen = screensWithBundles([ledger]).find((one) => one.to === "/ledger")!;
  const without = accessMap([{ section: "ledger", read: true, write: false }]);
  const holding = accessMap([{ section: "books", read: true, write: false }]);
  const stated = statedSections([ledger]);

  expect([memberListsScreen(screen, without, true, true), screenMayRead(without, "/ledger/1", stated)]).toEqual([false, false]);
  expect([memberListsScreen(screen, holding, true, true), screenMayRead(holding, "/ledger/1", stated)]).toEqual([true, true]);
});

test("the monitor lists first the tabs of the service that brings the screens under it, and its own logs last", () => {
  const panel = (service: string, place: string, name: string): ConsolePanel => ({ service, place, name, title: `${service}.${name}`, icon: "i-material-symbols-circle" });
  const board = screenOfUnit("unit-a", { panels: [panel("unit-a", "monitor-tab", "board")] });
  const things = screenOfUnit("unit-b", { panels: [panel("unit-b", "monitor-tab", "list"), panel("unit-b", "monitor-item", "one")] });

  expect(monitorTabs([board, things]).map((tab) => tab.value)).toEqual(["list", "board", "logs"]);
});

test("a brought organisation tab keeps its address and opens to a unit's heads and at the platform, never at one's own link", () => {
  const tab = { service: "unit-a", place: "organization-tab", name: "storage", title: "unit-a.storage", icon: "i-material-symbols-circle" };
  const tabs = organizationTabs([screenOfUnit("unit-a", { panels: [tab] })]);
  const head = { administrator: false, roster: false, supply: false, memory: false, heads: true, agents: [], speech: true, known: true };
  const opened = (reader: typeof head, link: typeof PLATFORM_NODE | typeof PERSON_NODE | null) => organizationPageOf("storage", reader, link, tabs)?.tab.value;

  expect(opened(head, null)).toBe("storage");
  expect(opened({ ...head, heads: false }, null)).not.toBe("storage");
  expect(opened({ ...head, administrator: true }, PLATFORM_NODE)).toBe("storage");
  expect(opened({ ...head, administrator: true }, PERSON_NODE)).not.toBe("storage");
});
