import { wording } from "#shared/wording";

import type { H3Event } from "h3";

// What the console hands the agency of a usage source (its `docs/usage-sources.md`); the agency owns every rule and
// every refusal, and this only keeps a malformed browser request from travelling. A secret travels as its name alone.

export interface UsageSourceAsked {
  name?: string;
  url?: string;
  // Null takes the key away; absent leaves it.
  secret?: string | null;
  enabled?: boolean;
}

/** How a refusal of the agency's usage source routes reads to the person. */
export const USAGE_SOURCE_CALL = {
  codes: {
    "private-address": "usage.error.source_private",
    "too-many-sources": "usage.error.source_too_many",
    "unknown-source": "usage.error.source_unknown"
  },
  fields: { name: "usage.error.source_name", url: "usage.error.source_url", secret: "usage.error.source_secret" }
};

function textOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The parts of a source a body gives; an add needs the name and the address. */
export function usageSourceAsk(body: unknown, adding: boolean): UsageSourceAsked {
  const given = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const secret = given.secret === null || (typeof given.secret === "string" && given.secret.trim() === "") ? null : textOf(given.secret);
  const ask: UsageSourceAsked = {
    name: textOf(given.name),
    url: textOf(given.url),
    secret: "secret" in given ? secret : undefined,
    enabled: typeof given.enabled === "boolean" ? given.enabled : undefined
  };

  if (adding && (ask.name === undefined || ask.url === undefined)) throw fail(400, wording("usage.error.source_incomplete"));

  return ask;
}

/** The source the path names. */
export function sourceIdOf(event: H3Event): number {
  const id = Number(getRouterParam(event, "id"));

  if (!Number.isSafeInteger(id) || id < 1) throw fail(404, wording("usage.error.source_unknown"));

  return id;
}
