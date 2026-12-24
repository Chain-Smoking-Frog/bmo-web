import { afterAll, expect, test } from "bun:test";

import { followUnitStream } from "../../../apps/web/server/utils/unit-stream";

// A stand-in unit that says one event on each open and lets the stream go.
let opens = 0;
const unit = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: () => new Response(`event: changed\ndata: ${(opens += 1)}\n\n`, { headers: { "content-type": "text/event-stream" } })
});

afterAll(() => unit.stop(true));

test("asks again when the stream drops, and asks nothing more once it is let go", async () => {
  const held = new AbortController();
  const heard: string[] = [];

  const following = followUnitStream({
    signal: held.signal,
    firstDelayMs: 1,
    retryMs: 1,
    asked: () => ({ url: `http://127.0.0.1:${unit.port}/events`, headers: {} }),
    heard: (events) => {
      heard.push(...events.map((event) => event.data));

      if (heard.length >= 3) held.abort();
    }
  });

  await following;

  expect(heard).toEqual(["1", "2", "3"]);
  expect(opens).toBe(3);
});
