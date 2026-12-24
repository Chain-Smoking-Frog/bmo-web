import { createParser } from "eventsource-parser";

import { roadFetch } from "./road";

// A unit's event stream as the console's server follows it (docs/web.md): opened again whenever it drops, after a
// wait that grows with each try that did not open, for as long as the signal stands.

// A unit may still be starting when this server does, so the first open waits a moment.
const FIRST_OPEN_DELAY_MS = 2_000;
const RETRY_MS = 5_000;
const RETRY_CAP_MS = 30_000;

export interface StreamEvent {
  name: string;
  data: string;
}

export interface UnitStream {
  /** What to ask for, read at every open so that a cursor moves with it; null ends the following, a throw is a failed try. */
  asked: () => { url: string; headers: Record<string, string> } | null;
  /** The events one read of the stream completed, in order; the next read waits for them. */
  heard: (events: StreamEvent[]) => void | Promise<void>;
  /** The stream opened. */
  opened?: () => void;
  /** The unit no longer keeps the cursor asked from. */
  gone?: () => void;
  /** A try that ended in an error rather than in the stream closing. */
  failed?: (error: unknown) => void;
  /** Aborted, the stream is let go and nothing more is asked. */
  signal: AbortSignal;
  firstDelayMs?: number;
  retryMs?: number;
  retryCapMs?: number;
}

export async function followUnitStream(stream: UnitStream): Promise<void> {
  const { signal, firstDelayMs = FIRST_OPEN_DELAY_MS, retryMs = RETRY_MS, retryCapMs = RETRY_CAP_MS } = stream;
  const stopped = () => signal.aborted;
  let attempts = 0;

  await wait(firstDelayMs);

  while (!stopped()) {
    try {
      const asked = stream.asked();

      if (asked === null) return;

      const response = await roadFetch(asked.url, { headers: asked.headers, signal });

      if (response.status === 410) stream.gone?.();

      if (!response.ok || response.body === null) throw new Error(String(response.status));

      attempts = 0;
      stream.opened?.();

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      // The start of an event still arriving waits in the parser for the rest of itself.
      const arrived: StreamEvent[] = [];
      const parser = createParser({ onEvent: (event) => arrived.push({ name: event.event ?? "", data: event.data }) });

      for (;;) {
        const chunk = await reader.read();

        if (chunk.done || stopped()) break;

        parser.feed(decoder.decode(chunk.value, { stream: true }));

        await stream.heard(arrived.splice(0));
      }
    } catch (error) {
      if (!stopped()) stream.failed?.(error);
    }

    if (stopped()) return;

    attempts += 1;
    await wait(Math.min(retryMs * attempts, retryCapMs));
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
