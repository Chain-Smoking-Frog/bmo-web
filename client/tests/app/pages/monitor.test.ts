import { describe, expect, test } from "bun:test";

import { isMonitorTab, MONITOR_TABS } from "../../../apps/web/app/domain/hardware";

// The monitor screen as it ships: its machines, the node list, the card board and the logs, a tab each with the tab
// in the address; the live address and the stream notice lead to the reader's own agents (docs/web.md, 「Monitor
// screen」). These source checks hold the browser boundary to what the document promises.

describe("the monitor's tabs", () => {
  test("are the machines, the node list, the card board and the logs, in that order, each a value of the address", () => {
    expect(MONITOR_TABS.map((tab) => tab.value)).toEqual(["devices", "nodes", "services", "logs"]);
    // The node list and the logs are the administrator's alone.
    expect(MONITOR_TABS.filter((tab) => tab.administrator).map((tab) => tab.value)).toEqual(["nodes", "logs"]);
    expect(isMonitorTab("slots")).toBe(false);
  });
});
