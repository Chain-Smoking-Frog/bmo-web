import { publishConsoleEvent } from "../utils/console-events";
import { followUnitStream } from "../utils/unit-stream";
import { unitAt, unitHeaders } from "../utils/units";
import { spaced, tellsUsage, USAGE_KIND, USAGE_SAID_EVERY_MS, USAGE_WORD } from "../utils/usage-news";

// The console's own ear on the agency's stored usage readings, held open for as long as this server runs, to have
// every open tab read what its reader has left again (docs/web.md, 「Usage in the title bar」). The word is said as the
// stream opens too, so a reading stored while it was down is caught up and no cursor is kept.

export default defineNitroPlugin((nitro) => {
  const aborted = new AbortController();
  const usage = spaced(() => publishConsoleEvent(USAGE_WORD, {}), USAGE_SAID_EVERY_MS);

  nitro.hooks.hook("close", () => {
    aborted.abort();
    usage.stop();
  });

  void followUnitStream({
    signal: aborted.signal,
    asked: () => {
      const unit = unitAt("AGENCY");

      if (unit === null) throw new Error("agency's address is not set");

      return { url: `${unit.address}/events?kinds=${USAGE_KIND}`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    opened: usage.say,
    heard: (events) => {
      if (tellsUsage(events)) usage.say();
    }
  });
});
