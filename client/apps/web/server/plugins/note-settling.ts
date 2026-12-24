import { builtConsole } from "../utils/build";
import { finishesALine, oneAtATime, settleRaisedNotes } from "../utils/note-settling";
import { followUnitStream } from "../utils/unit-stream";
import { unitAt, unitHeaders } from "../utils/units";

// The console's own ear on bmo-job's item changes, held open for as long as this server runs, to resolve an unfinished
// note once the lines raised from it are done, whatever page is open or none (docs/web.md, the TODO panel's section,
// on a note resolving on its own). A pass runs each time a line moves to a finished state and once each time the
// stream opens, so a line finished while the console was down is caught up. Only the deployed console resolves: the
// one served from source stands beside it on the same bmo-job, as the ringing does (build.ts).

export default defineNitroPlugin((nitro) => {
  if (!builtConsole(import.meta.dev)) return;

  // Where the stream resumes from, and the run of bmo-job that number counts in.
  let after = 0;
  let run: string | null = null;
  const settle = oneAtATime(settleRaisedNotes, (error) => console.error("notes: could not resolve the notes whose lines are done:", error));
  const aborted = new AbortController();

  function took(name: string, data: string): void {
    let event: { id?: unknown; kind?: unknown; data?: unknown; run?: unknown };

    try {
      event = JSON.parse(data) as typeof event;
    } catch {
      return;
    }

    if (name === "run") {
      if (typeof event.run === "string") {
        if (run !== null && event.run !== run) after = 0;
        run = event.run;
      }

      return;
    }

    if (typeof event.id === "number") after = Math.max(after, event.id);
    if (finishesALine(event)) void settle();
  }

  nitro.hooks.hook("close", () => aborted.abort());

  void followUnitStream({
    signal: aborted.signal,
    asked: () => {
      const unit = unitAt("JOB");

      if (unit === null) throw new Error("bmo-job's address is not set");

      const from = after > 0 ? `&after=${after}${run === null ? "" : `&run=${encodeURIComponent(run)}`}` : "";

      return { url: `${unit.address}/events?kinds=item.changed${from}`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    opened: () => void settle(),
    gone: () => {
      after = 0;
      run = null;
    },
    heard: (events) => {
      for (const event of events) took(event.name, event.data);
    }
  });
});
