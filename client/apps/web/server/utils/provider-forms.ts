import { wording } from "#shared/wording";

import type { ProviderAddressView, ProviderFormAsk, ProviderProtocol } from "#shared/axes";

// A custom provider's form as the console's screen sends it, read into the fields the agency's provider routes take
// (its `docs/api.md`, 「providers, models and model files」). Only the shape is held here: what a name, an address or
// a model may be is the agency's to refuse, field by field.

const PROTOCOLS: readonly ProviderProtocol[] = ["openai", "anthropic"];

function refused(): Error {
  return fail(400, wording("common.error.bad_action"));
}

function textOf(value: unknown): string {
  if (typeof value !== "string") throw refused();

  return value.trim();
}

function addressOf(value: unknown): ProviderAddressView {
  if (value === null || typeof value !== "object") throw refused();

  const held = value as Record<string, unknown>;
  const mostRuns = held.mostRuns ?? null;

  if (mostRuns !== null && typeof mostRuns !== "number") throw refused();

  return { node: textOf(held.node), url: textOf(held.url), mostRuns };
}

/** The fields a body names, each read to its shape; a field it does not name stays absent. */
export function providerFormAskOf(body: unknown): ProviderFormAsk {
  if (body === null || typeof body !== "object") throw refused();

  const held = body as Record<string, unknown>;
  const ask: ProviderFormAsk = {};

  if ("name" in held) ask.name = textOf(held.name);
  if ("label" in held) ask.label = textOf(held.label);
  if ("protocol" in held) {
    const protocol = PROTOCOLS.find((one) => one === held.protocol);

    if (protocol === undefined) throw refused();
    ask.protocol = protocol;
  }
  if ("keyFile" in held) ask.keyFile = held.keyFile === null ? null : textOf(held.keyFile) || null;
  if ("addresses" in held) {
    if (!Array.isArray(held.addresses)) throw refused();
    ask.addresses = held.addresses.map(addressOf);
  }
  if ("models" in held) {
    if (!Array.isArray(held.models)) throw refused();
    ask.models = held.models.map(textOf);
  }

  return ask;
}
