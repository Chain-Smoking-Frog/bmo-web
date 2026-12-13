import { createParser } from "eventsource-parser";

import { loginNumbers } from "#shared/claude-logins";
import { agency, agencyCall } from "../utils/agency";
import { builtConsole } from "../utils/build";
import { noticeHearers } from "../utils/notice-hearers";
import { ring } from "../utils/push";
import { roadFetch } from "../utils/road";
import { fallbackViewOf } from "../utils/supply";
import { LOGIN_END_KINDS, loginEndOf, systemPush } from "../utils/system-push";
import { unitAt, unitHeaders } from "../utils/units";

import type { FallbackView } from "#shared/types";
import type { LoginEnd } from "../utils/system-push";

// The console's own ear on agency's login ends, held open for as long as this server runs, to ring the platform
// administrators' devices (docs/web.md, 「Notifications」). Only the deployed console rings them.

// How long to wait before opening the stream again after it dropped, and the ceiling that wait grows to.
const RETRY_MS = 5_000;
const RETRY_CAP_MS = 30_000;

// Agency may still be starting when this server does, so the first open waits a moment.
const FIRST_OPEN_DELAY_MS = 2_000;

export default defineNitroPlugin((nitro) => {
  if (!builtConsole(import.meta.dev)) return;

  let stop = false;
  let attempts = 0;
  // The last event read, which the stream resumes after; agency's numbers keep rising across its restarts.
  let after = 0;
  const hearers = noticeHearers();
  const aborted = new AbortController();

  // The number the screens call an account by, counted over the whole list.
  async function loginNumber(account: string): Promise<number | null> {
    const answer = (await agencyCall(agency().GET("/fallback"))) as Partial<FallbackView>;

    return loginNumbers(fallbackViewOf(answer, "GET /fallback").accounts).get(account) ?? null;
  }

  async function tell(end: LoginEnd): Promise<void> {
    const payload = systemPush(useRuntimeConfig().app.baseURL, end, await loginNumber(end.account));

    await ring(payload, new Set(), async (login) => await hearers.hears(login, { role: "administrator" }));
  }

  async function listen(): Promise<void> {
    const unit = unitAt("AGENCY");

    if (unit === null) throw new Error("agency's address is not set");

    const asked = `/events?kinds=${LOGIN_END_KINDS.join(",")}${after > 0 ? `&after=${after}` : ""}`;
    const response = await roadFetch(`${unit.address}${asked}`, { headers: { ...unitHeaders(unit), accept: "text/event-stream" }, signal: aborted.signal });

    if (!response.ok || response.body === null) throw new Error(String(response.status));

    attempts = 0;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createParser({ onEvent: (event) => took(event.data) });

    for (;;) {
      const chunk = await reader.read();

      if (chunk.done || stop) break;

      parser.feed(decoder.decode(chunk.value, { stream: true }));
    }
  }

  function took(data: string): void {
    let event: { id?: unknown; kind?: unknown; data?: unknown };

    try {
      event = JSON.parse(data) as typeof event;
    } catch {
      return;
    }

    if (typeof event.id === "number") after = Math.max(after, event.id);

    const end = loginEndOf(event);

    if (end !== null) void tell(end).catch((error: unknown) => console.error("push: could not ring for a login's end:", error));
  }

  async function hold(): Promise<void> {
    await wait(FIRST_OPEN_DELAY_MS);

    while (!stop) {
      try {
        await listen();
      } catch {
        // Agency is not there, or it let go; this waits and asks again.
      }

      if (stop) return;

      attempts += 1;
      await wait(Math.min(RETRY_MS * attempts, RETRY_CAP_MS));
    }
  }

  nitro.hooks.hook("close", () => {
    stop = true;
    aborted.abort();
  });

  void hold();
});

// A wait that needs nothing of the runtime beyond a timer.
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
