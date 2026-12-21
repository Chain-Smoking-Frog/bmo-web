import { describe, expect, test } from "bun:test";

// Where what a job under way waits for stands, and how it is marked (docs/web.md, the TODO panel's section). A wait
// is told from work going on by its mark: a pending mark that stands still where a run under way turns its own — and
// never by colour alone, so what each screen stands beside the words is pinned here; the words themselves are the
// shared reading's, and tests/browser/job-wait.test.ts works the screens a finger reaches.

const read = (name: string) => Bun.file(new URL(`../../../apps/web/app/components/${name}`, import.meta.url)).text();

const line = await read("JobWaitLine.vue");
const stuck = await read("JobStuckLine.vue");
const row = await read("TodoRow.vue");
const detail = await read("TodoItemDetail.vue");

describe("the wait line of a running row", () => {
  test("stands under the title, above the chips, and before the wait the job marked for itself", () => {
    expect(row).toContain('<JobWaitLine v-if="jobWaits(item.place.jobWaiting)" key="job-wait" :item="item" :query="query" />');
    // Whether there is a wait to say at all is the shared reading's telling, so a row asks it the same way the item's
    // page does, and an answer naming none leaves no line under either.
    expect(row).toContain('import { jobStuck, jobWaits } from "#shared/job-wait";');
    expect(detail).toContain('import { jobStuck, jobWaits } from "#shared/job-wait";');
    // The job's own marked wait says how long it gave itself; the agency's kind says what it waits on, and the reader
    // meets the kind first.
    expect(row.indexOf("JobWaitLine")).toBeLessThan(row.indexOf("TodoWaitLine"));
  });

  test("is said by the item's own page too, with each thing the wait stands on listed under it", () => {
    expect(detail).toContain('<JobWaitLine v-if="openedItem !== null && jobWaits(openedItem.place.jobWaiting)" :item="openedItem" query="" detail />');
    expect(line).toContain('v-if="props.detail && parts.length > 0"');
    expect(line).toContain("data-item-job-wait-parts");
  });

  test("stands a still mark, and asks nothing of a finger of its own", () => {
    expect(line).toContain('data-item-job-wait');
    // The pending mark, which turns none: the hourglass stays the wait the job marked for itself.
    expect(line).toContain('i-material-symbols-pending-outline');
    // Only a run under way turns a mark, so a wait never borrows the working mark's turn.
    expect(line).not.toContain("animate-spin");
    // The row opens by its title; the line is a line of it, with no press, hover or link of its own. The one press the
    // file holds unfolds a part in the opened item's list.
    const rowLine = line.slice(line.indexOf("<p "), line.indexOf("</p>"));

    expect(rowLine).toContain("data-item-job-wait");
    expect(rowLine).not.toContain("@click");
    expect(rowLine).not.toMatch(/<U?[Bb]utton/);
    expect(line.indexOf("@click")).toBeGreaterThan(line.indexOf("data-item-job-wait-parts"));
  });
});

describe("the line of a job that makes no progress", () => {
  test("stands under the wait line on the row and in the opened item, only where the agency marks it", () => {
    expect(row).toContain('<JobStuckLine v-if="jobStuck(item.place)" key="job-stuck" :item="item" :query="query" />');
    expect(row.indexOf("JobWaitLine")).toBeLessThan(row.indexOf("JobStuckLine"));
    expect(detail).toContain('<JobStuckLine v-if="openedItem !== null && jobStuck(openedItem.place)" :item="openedItem" query="" />');
    expect(detail.indexOf("<JobWaitLine")).toBeLessThan(detail.indexOf("<JobStuckLine"));
  });

  test("wears the warning tone behind a glyph of its own, and asks nothing of a finger", () => {
    expect(stuck).toContain("data-item-job-stuck");
    expect(stuck).toContain("text-warning");
    expect(stuck).toContain("i-material-symbols-warning-outline");
    expect(stuck).not.toContain("animate-spin");
    expect(stuck).not.toContain("@click");
    expect(stuck).not.toContain("<button");
  });
});
