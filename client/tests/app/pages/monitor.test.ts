import { describe, expect, test } from "bun:test";

import { monitorTabs } from "../../../apps/web/app/domain/hardware";

// The monitor screen as it ships: the panels services bring and the logs, a tab each with the tab in the address; the live address and the stream notice lead to the reader's own agents (docs/web.md, 「Monitor
// screen」). These source checks hold the browser boundary to what the document promises.

describe("the monitor's tabs", () => {
  test("are the console's logs alone, the administrator's, where no service brings a panel", () => {
    expect(monitorTabs([]).map((tab) => [tab.value, tab.administrator])).toEqual([["logs", true]]);
  });
});
