import { loginNumbers } from "#shared/claude-logins";
import { agency, agencyCall } from "../utils/agency";
import { builtConsole } from "../utils/build";
import { noticeHearers } from "../utils/notice-hearers";
import { ring } from "../utils/push";
import { fallbackViewOf } from "../utils/supply";
import { LOGIN_END_KINDS, loginEndOf, systemPush } from "../utils/system-push";
import { followUnitStream } from "../utils/unit-stream";
import { unitAt, unitHeaders } from "../utils/units";

import type { FallbackView } from "#shared/types";
import type { LoginEnd } from "../utils/system-push";

// The console's own ear on agency's login ends, held open for as long as this server runs, to ring the platform
// administrators' devices (docs/web.md, 「Notifications」). Only the deployed console rings them.

export default defineNitroPlugin((nitro) => {
  if (!builtConsole(import.meta.dev)) return;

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

  nitro.hooks.hook("close", () => aborted.abort());

  void followUnitStream({
    signal: aborted.signal,
    asked: () => {
      const unit = unitAt("AGENCY");

      if (unit === null) throw new Error("agency's address is not set");

      const from = after > 0 ? `&after=${after}` : "";

      return { url: `${unit.address}/events?kinds=${LOGIN_END_KINDS.join(",")}${from}`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    heard: (events) => {
      for (const event of events) took(event.data);
    }
  });
});
