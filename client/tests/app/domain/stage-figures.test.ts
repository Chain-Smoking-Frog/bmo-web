import { describe, expect, test } from "bun:test";

import { spanClock } from "bmo-ui/app/domain/time";

import { itemFiguresLine, timeSplit } from "../../../apps/web/app/domain/stage-figures";
import { wording } from "../../../apps/web/shared/wording";

import type { ItemFigures } from "../../../apps/web/shared/types";

// The time worked and the wait for an agent as the item's lines say them apart (docs/web.md, 「The progress stepper」).

const worked = wording("todo.label.step_time", { time: spanClock(wording, 120) });
const waited = wording("todo.label.step_waited", { time: spanClock(wording, 40) });
const figures = (wait: number): ItemFigures => ({ stages: [], total: { seconds: 120, tools: 3, spent: null }, waited: wait, unstaged: null, running: null, readAt: 0 });

describe("the time worked and waited", () => {
  test("says each apart and leaves a nought or an unread one out", () => {
    expect(timeSplit(wording, 120, 40)).toEqual([worked, waited]);
    expect(timeSplit(wording, 0, 40)).toEqual([waited]);
    expect(timeSplit(wording, 120, 0)).toEqual([worked]);
    expect(timeSplit(wording, null, null)).toEqual([]);
  });

  test("the item's whole line ends on the wait only where one was waited", () => {
    expect(itemFiguresLine(wording, figures(40), 0).endsWith(` · ${waited}`)).toBe(true);
    expect(itemFiguresLine(wording, figures(0), 0)).not.toContain(waited);
    expect(itemFiguresLine(wording, figures(0), 0).endsWith(wording("agents.label.job_tools", { n: "3" }))).toBe(true);
  });
});
