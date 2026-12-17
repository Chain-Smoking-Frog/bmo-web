import { afterAll, describe, expect, test } from "bun:test";

import { standIn } from "../../support/units";

import type { Asked } from "../../support/units";

// The relay that carries the units' streams to a tab: the receiver's, bmo-job's and the agency's, each read from
// a stand-in on a loopback port. What is pinned here is that each unit is asked from its own cursor, that each
// unit's events reach the tab whole under the names the tab reads them by, that a reader of some rooms hears
// neither bmo-job nor the agency, that a unit's frame the filter refuses is dropped and the rest stay in order, and
// that bmo-job's stream is asked again from where it got to once it ends. A unit's queue of frames is driven on its
// own, by words held back until the test gives them.

const encoder = new TextEncoder();

// Streams the stand-ins hold open until the test file ends, so the relay stays up while it is read.
const open: ReadableStreamDefaultController<Uint8Array>[] = [];

afterAll(() => {
  for (const controller of open) {
    try {
      controller.close();
    } catch {
      // Already let go of by the relay.
    }
  }
});

function sse(frames: string, stayOpen: boolean): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(frames));

      if (stayOpen) open.push(controller);
      else controller.close();
    }
  });

  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

const receiver = standIn("RECEIVER", () =>
  sse('event: run\ndata: {"run":"receiver-run"}\n\nid: 6\nevent: bot\ndata: {"id":6,"type":"todo"}\n\n', true)
);

// bmo-job's stream ends after its first answer, so the relay asks it again from the cursor it reached.
let jobAnswers = 0;
const job = standIn("JOB", (asked: Asked) => {
  // A cursor bmo-job no longer keeps is refused, as the service refuses it.
  if (asked.path.includes("after=9")) {
    return new Response('{"code":"gone","error":"The cursor stands before the events the service still keeps."}', { status: 410 });
  }

  jobAnswers += 1;

  return jobAnswers === 1
    ? sse(': hello\n\nevent: item.changed\nid: 4\ndata: {"id":4,"kind":"item.changed","at":1,"data":{"id":41}}\n\n', false)
    : sse(`: asked ${asked.path}\n\n`, true);
});

const agency = standIn("AGENCY", () =>
  sse('event: session.changed\ndata: {"id":28,"kind":"session.changed","at":1,"data":{"session":"worker-b","run":"run-a","at":1}}\n\nevent: job.created\ndata: {"id":29,"kind":"job.created","at":2,"data":{"id":8,"roomId":7}}\n\nevent: nodes-moved\ndata: {}\n\nevent: supervisor.changed\ndata: {"id":30,"kind":"supervisor.changed","at":3,"data":{"name":"agent-a"}}\n\n', true)
);

const { relayBotStream, UnitFrameQueue, UNIT_RETRY_MS } = await import("../../../apps/web/server/utils/bot-relay");
const { roomStreamFilter } = await import("../../../apps/web/server/utils/room-stream");

// What a relay wrote within `ms`, as text, the relay let go of after.
async function read(stream: ReadableStream<Uint8Array>, aborted: AbortController, ms: number): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const until = Date.now() + ms;

  while (Date.now() < until) {
    const next = await Promise.race([reader.read(), new Promise<null>((resolve) => setTimeout(() => resolve(null), until - Date.now()))]);

    if (next === null || next.done) break;
    text += decoder.decode(next.value, { stream: true });
  }

  await reader.cancel();
  aborted.abort();

  return text;
}

// What a relay wrote up to the first time `marker` stands in it, as text, the relay let go of after.
async function readUntil(stream: ReadableStream<Uint8Array>, aborted: AbortController, marker: string): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";

  while (!text.includes(marker)) {
    const next = await reader.read();

    if (next.done) break;
    text += decoder.decode(next.value, { stream: true });
  }

  await reader.cancel();
  aborted.abort();

  return text;
}

describe("the relay to a tab", () => {
  test("asks each unit from its own cursor and hands on each unit's events under the tab's names", async () => {
    const aborted = new AbortController();
    const text = await read(
      relayBotStream({ receiver: { after: 5, run: "receiver-run" }, job: { after: 3, run: null } }, aborted, {}),
      aborted,
      UNIT_RETRY_MS + 1_500
    );

    expect(receiver.asked.at(-1)?.path).toBe("/events?after=5&run=receiver-run");
    expect(job.asked.map((one) => one.path)).toEqual(["/events?after=3", "/events?after=4"]);
    expect(agency.asked.at(-1)?.path).toBe("/events?kinds=job.created,job.changed,job.ended,run.created,run.changed,run.stopped,session.created,session.changed,supervisor.changed,role.changed,repository.changed,repository.deleted,slot-request.changed,background-work.created,background-work.ended,account.changed,account-login-notice");

    // The receiver's events pass as they came.
    expect(text).toContain('event: run\ndata: {"run":"receiver-run"}\n\n');
    expect(text).toContain('id: 6\nevent: bot\ndata: {"id":6,"type":"todo"}\n\n');
    // bmo-job's under a name of the tab's own, with no id line, and no comment of its.
    expect(text).toContain('event: job\ndata: {"id":4,"kind":"item.changed","at":1,"data":{"id":41}}\n\n');
    expect(text).not.toContain("id: 4");
    expect(text).not.toContain(": hello");
    // The agency's sends and jobs with their kind; a kind the screens read nothing of is left out.
    expect(text).toContain('event: agency\ndata: {"id":28,"kind":"session.changed","at":1,"data":{"session":"worker-b","run":"run-a","at":1}}\n\n');
    expect(text).toContain('event: agency\ndata: {"id":29,"kind":"job.created","at":2,"data":{"id":8,"roomId":7}}\n\n');
    expect(text).not.toContain("nodes-moved");
  }, 10_000);

  test("lets a cursor bmo-job no longer keeps go and asks its stream again with none", async () => {
    const aborted = new AbortController();

    job.asked.length = 0;
    await read(
      relayBotStream({ receiver: { after: 5, run: "receiver-run" }, job: { after: 9, run: "job-run" } }, aborted, {}),
      aborted,
      UNIT_RETRY_MS + 1_500
    );

    expect(job.asked.slice(0, 2).map((one) => one.path)).toEqual(["/events?after=9&run=job-run", "/events"]);
  }, 10_000);

  test("drops a unit's frame its filter refuses and writes the frames around it in order", async () => {
    const aborted = new AbortController();
    const filter = { unitFrame: async (frame: string) => await Promise.resolve(!frame.includes('"roomId":7')) };
    const text = await readUntil(relayBotStream({ receiver: { after: 0, run: null }, job: { after: 0, run: null } }, aborted, filter), aborted, "supervisor.changed");
    const agencyFrames = text.split("\n\n").filter((frame) => frame.startsWith("event: agency"));

    expect(agencyFrames.map((frame) => JSON.parse(frame.split("data: ")[1]!).kind)).toEqual(["session.changed", "supervisor.changed"]);
  });

  test("carries neither bmo-job's nor the agency's events to a reader of some rooms", async () => {
    const jobAsked = job.asked.length;
    const agencyAsked = agency.asked.length;
    const aborted = new AbortController();
    const text = await readUntil(relayBotStream({ receiver: { after: 0, run: null }, job: { after: 0, run: null } }, aborted, roomStreamFilter(new Set([7]))), aborted, "event: run");

    expect(text).toContain("event: run");
    expect(text).not.toContain("event: job");
    expect(text).not.toContain("event: agency");
    expect(job.asked.length).toBe(jobAsked);
    expect(agency.asked.length).toBe(agencyAsked);
  });
});

// Every promise already settled has had its handlers run.
const drained = async () => await new Promise<void>((resolve) => setImmediate(resolve));

describe("a unit's frames waiting on their word", () => {
  // A queue writing into `written`, each frame's word the one `words` holds for it, each under a signal of its own.
  function queued(words: Record<string, () => boolean | Promise<boolean>>) {
    const written: string[] = [];
    const signals = new Map<string, AbortController>();
    let next = "";
    const queue = new UnitFrameQueue(
      (frame) => written.push(frame),
      (frame) => words[frame]!(),
      () => {
        const controller = new AbortController();

        signals.set(next, controller);

        return controller.signal;
      }
    );
    const push = (frame: string) => {
      next = frame;
      queue.push(frame);
    };

    return { written, signals, queue, push };
  }

  test("are written in the order they came while a first word is slow", async () => {
    const slow = Promise.withResolvers<boolean>();
    const { written, push } = queued({ a: async () => await slow.promise, b: () => true, c: async () => await Promise.resolve(true) });

    push("a");
    push("b");
    push("c");
    await drained();
    expect(written).toEqual([]);

    slow.resolve(true);
    await drained();
    expect(written).toEqual(["a", "b", "c"]);
  });

  test("drop a frame whose word throws or whose signal ends, and write the rest", async () => {
    const hung = Promise.withResolvers<boolean>();
    const { written, signals, push } = queued({
      a: () => true,
      b: () => {
        throw new Error("the word could not be had");
      },
      c: async () => await hung.promise,
      d: async () => await Promise.reject(new Error("refused")),
      e: () => true
    });

    for (const frame of ["a", "b", "c", "d", "e"]) push(frame);
    signals.get("c")!.abort();
    await drained();

    expect(written).toEqual(["a", "e"]);
  });

  test("let go of, write nothing more, a word still on its way included", async () => {
    const slow = Promise.withResolvers<boolean>();
    let asked = 0;
    const { written, queue, push } = queued({
      a: async () => await slow.promise,
      b: () => true,
      c: () => {
        asked += 1;

        return true;
      }
    });

    push("a");
    push("b");
    queue.drop();
    push("c");
    slow.resolve(true);
    await drained();

    expect(written).toEqual([]);
    expect(asked).toBe(0);
  });
});
