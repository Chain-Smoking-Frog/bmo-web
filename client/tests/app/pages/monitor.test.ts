import { describe, expect, test } from "bun:test";

import { isMonitorTab, MONITOR_TABS } from "../../../apps/web/app/domain/hardware";

// The monitor screen as it ships: its machines, the node list, the card board and the logs, a tab each with the tab
// in the address; the live address and the stream notice lead to the reader's own agents (docs/web.md, 「Monitor
// screen」). These source checks hold the browser boundary to what the document promises.

// The sources are read where the app keeps them.
const read = async (path: string) => await Bun.file(new URL(path, import.meta.url)).text();
const templateOf = (source: string) => source.slice(0, source.indexOf("<script"));
const scriptOf = (source: string) => source.slice(source.indexOf("<script"));

const page = await read("../../../apps/web/app/pages/monitor/index.vue");
const live = await read("../../../apps/web/app/pages/live.vue");
const layout = await read("../../../apps/web/app/layouts/default.vue");
const logFilters = await read("../../../apps/web/app/components/MonitorLogFilters.vue");

describe("the monitor's tabs", () => {
  test("are the machines, the node list, the card board and the logs, in that order, each a value of the address", () => {
    expect(MONITOR_TABS.map((tab) => tab.value)).toEqual(["devices", "nodes", "services", "logs"]);
    // The node list and the logs are the administrator's alone.
    expect(MONITOR_TABS.filter((tab) => tab.administrator).map((tab) => tab.value)).toEqual(["nodes", "logs"]);
    expect(isMonitorTab("slots")).toBe(false);
  });

  test("stand only the open one, so a tab out of sight reads nothing", () => {
    const template = templateOf(page);

    expect(template).toContain(`<MonitorDevices v-if="tab === 'devices'" />`);
    expect(template).toContain(`<MonitorNodes v-else-if="tab === 'nodes'" />`);
    expect(template).toContain(`<CardsArbiter v-else-if="tab === 'services'" />`);
  });
});

describe("what runs now", () => {
  test("is reached from the old live address and the stream notice, both on the reader's own agents", () => {
    expect(scriptOf(live)).toContain('definePageMeta({ redirect: { path: "/organization", query: { company: "me", tab: "agents" } } });');
    expect(templateOf(layout)).toContain(':to="streamNoticeTarget"');
    expect(layout).toContain('const streamNoticeTarget = organizationLinkAddress(PERSON_NODE, {}, "agents");');
    expect(layout).not.toContain("tab=slots");
  });
});

describe("the logs tab's filters", () => {
  test("fold the search to the layer's button where the tab row leaves it no room for a box", () => {
    // The desk's row holds the category, the level and the search; the search takes the layer's
    // search button when its own place is too narrow, and the phone's popover keeps its full box.
    expect(logFilters).toContain("<SearchButton");
    expect(logFilters).toContain("useSearchFolds(() => searchPlace.value)");
    expect(logFilters).toContain('v-if="folded"');
  });
});
