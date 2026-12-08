import { mayRead } from "#shared/sections";

import { agency, agencyCall, isJobUnderWay } from "./agency";
import { job, jobCall } from "./job";
import { sectionAccessOf } from "./section-access";
import { itemOfAccount } from "./todo-reach";

import type { Job } from "@agency/client";
import type { Item } from "bmo-job-client";
import type { SignedIn } from "./accounts";
import type { BackgroundSource } from "./room-background";
import type { BackgroundCall, BackgroundStopped, JobWait } from "#shared/types";

// The jobs a room launched that are still under way (the agency's `docs/api.md`, 「assignments and jobs」), which the
// room screen's list of what is under way stands beside the room's background work, each stopped by its state
// (docs/web.md, the room screen's list of what is under way). The item a job works on stands on its line only for a
// reader who may open that item on the TODO panel.

// A job's line names it by the agency's job id under this mark, so its id is never taken for another source's.
const MARK = "job:";

// The most jobs one room's list reads; a room runs far fewer at once.
const ROOM_JOBS_LIMIT = 100;

/** How a job under way stands, in the words its line takes. */
function statusOf(state: string): BackgroundCall["status"] {
  return state === "starting" || state === "reviewing" ? state : "running";
}

// A job of the agency's `/jobs` answer as this list reads it. The client types a wait's kind as any string, and the
// console reads it as its own kinds, saying a kind it has no word for by the name it arrived with.
type JobRow = Omit<Job, "jobWaiting"> & { jobWaiting?: JobWait | null };

/** One job as the list shows it, with its item where the reader may open it and what it waits on where it waits. */
export function jobCallOf(one: JobRow, item: BackgroundCall["item"]): BackgroundCall {
  return {
    id: `${MARK}${one.id}`,
    kind: "job",
    tool: "job",
    note: null,
    everySeconds: null,
    until: null,
    agent: one.agentName,
    startedAt: one.startedAt,
    status: statusOf(one.state),
    stop: "alone",
    output: false,
    item,
    waiting: one.jobWaiting ?? null
  };
}

// Whether the reader opens every item on the TODO panel: the administrator and a reader of the live section; anyone
// else opens the items their own supervisors filed (docs/web.md, the TODO panel's section).
async function readsEveryItem(reader: SignedIn): Promise<boolean> {
  if (reader.administrator) return true;
  if (reader.id === null) return false;

  const key = String(reader.id);
  const access = await sectionAccessOf(key, { key, role: "member" }).catch(() => null);

  return access !== null && mayRead(access, "live");
}

// The items the jobs work on, by their numbers; none where the job service cannot be read.
async function itemsOf(ids: readonly number[]): Promise<Map<number, Item>> {
  if (ids.length === 0) return new Map();

  try {
    const page = await jobCall(job().GET("/items", { params: { query: { ids: [...new Set(ids)].join(","), limit: ids.length } } }));

    return new Map(page.items.map((item) => [item.id, item]));
  } catch {
    return new Map();
  }
}

/** The room's jobs under way, as the agency lists them; null where the agency cannot be read. */
export async function roomJobs(room: number, reader: SignedIn): Promise<BackgroundCall[] | null> {
  let jobs: JobRow[];

  try {
    jobs = (await agencyCall(agency().GET("/jobs", { params: { query: { roomId: room, running: true, limit: ROOM_JOBS_LIMIT } } }))).items.filter((one) =>
      isJobUnderWay(one.state)
    ) as JobRow[];
  } catch {
    return null;
  }

  const [every, items] = await Promise.all([readsEveryItem(reader), itemsOf(jobs.map((one) => one.itemId).filter((id) => id > 0))]);

  return jobs.map((one) => {
    const item = items.get(one.itemId);
    const opens = one.itemId > 0 && (every || (item !== undefined && reader.id !== null && itemOfAccount(item.labels, reader.id)));

    return jobCallOf(one, opens ? { id: one.itemId, title: item?.title ?? null } : null);
  });
}

/** The room's jobs as a source of its list of what is under way, each stopped by its state on the agency. */
export const roomJobsSource: BackgroundSource = {
  read: roomJobs,

  async stop(call, reason): Promise<BackgroundStopped> {
    await agencyCall(
      agency().PATCH("/jobs/{jobId}", {
        params: { path: { jobId: Number(call.id.slice(MARK.length)) } },
        body: { state: "stopped", outcome: "stopped", report: reason }
      })
    );

    return { ended: [{ id: call.id, kind: call.kind, tool: call.tool, note: call.note }] };
  }
};
