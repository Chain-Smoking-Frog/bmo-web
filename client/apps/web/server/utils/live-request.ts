import type { H3Event } from "h3";

/** A controller that aborts once the browser lets the request go, so nothing asked for it goes on. */
export function untilLetGo(event: H3Event): AbortController {
  const aborted = new AbortController();

  event.node?.res.on("close", () => aborted.abort());
  event.web?.request?.signal?.addEventListener("abort", () => aborted.abort());

  return aborted;
}
