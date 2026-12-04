import { describe, expect, test } from "bun:test";

// Where what a job under way waits for stands, and how it is marked (docs/web.md, the TODO panel's section and 「What
// each agent is doing now」). A wait is told from work going on by its mark: a pending mark that stands still where a
// run under way turns its own — and never by colour alone, so what each screen stands beside the words is pinned here;
// the words themselves are the shared reading's, and tests/browser/job-wait.test.ts works the screens a finger reaches.

const read = (name: string) => Bun.file(new URL(`../../../apps/web/app/components/${name}`, import.meta.url)).text();

const line = await read("JobWaitLine.vue");
const row = await read("TodoRow.vue");
const detail = await read("TodoItemDetail.vue");
const agentLine = await read("AgentStateLine.vue");
const agentCell = await read("AgentStateCell.vue");

describe("the wait line of a running row", () => {
  test("stands under the title, above the chips, and before the wait the job marked for itself", () => {
    expect(row).toContain('<JobWaitLine v-if="jobWaits(item.place.jobWaiting)" key="job-wait" :item="item" :query="query" />');
    // Whether there is a wait to say at all is the shared reading's telling, so a row asks it the same way the item's
    // page does, and an answer naming none leaves no line under either.
    expect(row).toContain('import { jobWaits } from "#shared/job-wait";');
    expect(detail).toContain('import { jobWaits } from "#shared/job-wait";');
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
    // The row opens by its title; the line is a line of it, with no press, hover or link of its own.
    expect(line).not.toContain("@click");
    expect(line).not.toContain("<button");
  });
});

describe("an agent's cell for a run whose job waits", () => {
  test("stands the still mark where the working mark would turn, and the wait's words beside the run's line", () => {
    expect(agentLine).toContain('<UIcon v-if="props.doing.waiting === null" name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin text-primary [animation-duration:3s]" data-agent-run-mark />');
    // Each mark names itself, so a browser file reads the one that is drawn rather than the first box it finds.
    expect(agentLine).toContain("data-agent-run-mark");
    expect(agentLine).toContain('v-else name="i-material-symbols-pending-outline" class="size-4 shrink-0 text-warning" data-agent-wait-mark');
    // The wait's words stand under the run's line and wrap within the cell, which keeps the time's place on the line.
    expect(agentLine).toContain('class="w-full [word-break:keep-all] break-words text-sm text-warning" data-agent-wait');
    expect(agentCell).toContain("CELL_BUTTON_LINE, 'flex-wrap'");
    expect(agentLine).toContain('data-agent-wait>{{ props.doing.waiting }}');
    // The wait's words stand in the warning tone, so the telling does not rest on colour alone: the mark above it
    // turns none, and the cell under it is read as waiting by a screen reader and by a press alike.
    expect(agentLine).toContain("text-warning");
  });

  test("is read as waiting by every road into the cell, a single run's and a menu of several alike", () => {
    // The cell's state is that of the run it shows, so a static working mark stands nowhere an agent's run is named.
    expect(agentCell.match(/data-agent-state="working"/g)).toBeNull();
    expect(agentCell).toContain(':data-agent-state="stateOf(single)"');
    expect(agentCell).toContain(':data-agent-state="stateOf(props.doings[0]!)"');
    expect(agentCell).toContain('return doing.waiting === null ? "working" : "waiting";');
    // A menu of several runs names each one's wait beside it, and stands no turning mark for a run that waits.
    expect(agentCell).toContain('description: [doing.waiting, doing.note, elapsedOf(doing)]');
    expect(agentCell).toContain('icon: doing.waiting === null ? "i-material-symbols-progress-activity" : "i-material-symbols-pending-outline"');
    expect(agentCell).toContain('ui: { itemLeadingIcon: doing.waiting === null ? "animate-spin motion-reduce:animate-none" : "" },');
    // The tooltip and the spoken line carry the wait's words as the cell shows them.
    expect(agentCell).toContain('const parts = [doing.line, ...(doing.waiting === null ? [] : [doing.waiting])];');
  });
});
