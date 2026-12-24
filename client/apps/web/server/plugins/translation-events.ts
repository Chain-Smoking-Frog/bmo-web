import { followUnitStream } from "../utils/unit-stream";
import { unitAt, unitHeaders } from "../utils/units";

// The translator's word that a document's translation moved, handed to every open tab as the console's own
// `document-translation` (`docs/documents-viewer.md`, 「Asking to be taken somewhere, and reading a translation」):
// the gate's stream is followed for its `document-translation.changed` events, each naming the document, and a tab
// reading that document reads its translation again. A gate that is not there is asked again a while later.

const UNIT = "GATE";
const KIND = "document-translation.changed";
const RETRY_CAP_MS = 60_000;

function told(data: string): void {
  try {
    const frame = JSON.parse(data) as { data?: { document?: unknown } };

    if (typeof frame.data?.document === "string") publishConsoleEvent("document-translation", { document: frame.data.document });
  } catch {
    // A frame that does not read names no document.
  }
}

export default defineNitroPlugin((nitro) => {
  const aborted = new AbortController();

  nitro.hooks.hook("close", () => aborted.abort());

  void followUnitStream({
    signal: aborted.signal,
    firstDelayMs: 0,
    retryCapMs: RETRY_CAP_MS,
    asked: () => {
      const unit = unitAt(UNIT);

      return unit === null ? null : { url: `${unit.address}/events`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    failed: (error) => console.error("translation: could not read the gate's events:", error),
    heard: (events) => {
      for (const event of events) {
        if (event.name === KIND) told(event.data);
      }
    }
  });
});
