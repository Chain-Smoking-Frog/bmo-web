import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { relayedRest } from "./bundle-relay";
import { fail } from "./fail";
import { roadFetch } from "./road";
import { unitAt } from "./units";

import type { H3Event } from "h3";

// Federated rooms as the console serves them (the receiver's `docs/federation.md`): what other servers ask is handed
// to the receiver as it came, and a person's own acts go by the console's routes.

/** The most bytes another server's request carries, the receiver's own bound. */
const BODY_MAX_BYTES = 8 * 1024 * 1024;

// The signature is the other server's own, so the receiver's token and the owner headers never go with it.
const HANDED: readonly string[] = ["authorization", "content-type"];
const ANSWERED: readonly string[] = ["content-type", "content-length", "cache-control", "retry-after"];

/** A request of another server handed to the receiver at the path its signature covers, and the receiver's answer. */
export async function toReceiver(event: H3Event, path: string): Promise<Response> {
  const unit = unitAt("RECEIVER");

  if (unit === null) throw fail(502, wording(CONTROL_UNREACHABLE));

  const method = getMethod(event).toUpperCase();
  const tooLarge = () => createError({ statusCode: 413, statusMessage: "Payload Too Large" });
  let body: Uint8Array<ArrayBuffer> | undefined;

  if (method !== "GET") {
    if (Number(getRequestHeader(event, "content-length") ?? 0) > BODY_MAX_BYTES) throw tooLarge();

    body = new Uint8Array((await readRawBody(event, false)) ?? new Uint8Array());

    if (body.byteLength > BODY_MAX_BYTES) throw tooLarge();
  }

  const headers: Record<string, string> = {};

  for (const name of HANDED) {
    const value = getRequestHeader(event, name);

    if (value !== undefined) headers[name] = value;
  }

  let answer: Response;

  try {
    answer = await roadFetch(`${unit.address}${path}`, { method, headers, body });
  } catch {
    throw fail(502, wording(CONTROL_UNREACHABLE));
  }

  const answered = new Headers();

  for (const name of ANSWERED) {
    const value = answer.headers.get(name);

    if (value !== null) answered.set(name, value);
  }

  return new Response(answer.body, { status: answer.status, headers: answered });
}

/** What another server of a shared room asks, with no sign-in: the receiver judges it by its signature. */
export async function fromServer(event: H3Event): Promise<Response> {
  const rest = relayedRest((getRouterParam(event, "path") ?? "").split("/").filter((part) => part !== ""));

  if (rest === null || rest === "") throw createError({ statusCode: 400, statusMessage: "Bad Request" });

  return await toReceiver(event, `/federation/v1/${rest}`);
}

/** The receiver's refusals of a person's federated act, each with the pack's sentence. */
export const FEDERATION_CODES: Readonly<Record<string, string>> = {
  "federation-off": "room.error.federation_off",
  "federation-unreached": "room.error.federation_unreached",
  "federation-unknown": "room.error.federation_unknown",
  "federation-denied": "room.error.federation_denied"
};
