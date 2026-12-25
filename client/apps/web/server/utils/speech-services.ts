import { wording } from "#shared/wording";

import { dropSecret, keepSecret } from "./account-service";
import { agency, agencyCall } from "./agency";
import { supervisorOwner } from "./agent-ownership";
import { requireAdministrator, signedInUser } from "./accounts";
import { fail } from "./fail";
import { requireOwnerKey } from "./owner-key";
import { secretFailure } from "./secrets";
import { SPEECH_SLOT } from "./slots";
import { unitFetch } from "./units";

import type { SpeechKind, SpeechProvider, SpeechService, SpeechServiceTested } from "#shared/speech-services";
import type { H3Event } from "h3";

// The speech services of a live talk as the voice engine registers them (its `docs/boundary-api.md`, 「Speech
// services」; docs/web.md, 「Live talk」). The key of a registration never goes into it: it is written to the secret
// store under the name the engine gives, in the space the engine reads it from.

/** Whose registrations a call is about: the platform's, or the signed-in person's own. */
export interface SpeechActor {
  // The person the engine is told the call is for; null for the platform's, which names none.
  owner: string | null;
  // Who the key is written as, and whether into their own folder rather than the platform's space.
  user: string;
  own: boolean;
}

// The engine's refusals, said in the pack's sentences with the engine's own words beside them.
const SPEECH_CODES: Readonly<Record<string, string>> = {
  "bad-request": "speech.error.bad_request",
  "service-gone": "speech.error.gone",
  "service-not-allowed": "speech.error.not_allowed",
  "service-key-refused": "speech.error.key_refused",
  "service-over-limit": "speech.error.over_limit",
  "service-refused": "speech.error.refused",
  "service-slow": "speech.error.slow",
  "service-unreachable": "speech.error.unreachable",
  "service-bad-answer": "speech.error.bad_answer",
  "access-unchecked": "speech.error.unchecked"
};

// The fields of a registration the engine takes; it refuses any other.
const REGISTRATION_FIELDS = ["kind", "provider", "label", "address", "model", "voice", "everyone", "people"] as const;
const TRIAL_FIELDS = ["id", "kind", "provider", "address", "model", "voice", "key", "sound", "text", "language"] as const;

const picked = (body: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(fields.flatMap((name) => (body[name] === undefined ? [] : [[name, body[name]]])));

/** The actor a route's `scope` names; the platform's is the administrator's alone. */
export async function speechActor(event: H3Event): Promise<SpeechActor> {
  const { scope } = getQuery(event);

  if (scope === "platform") return { owner: null, user: requireOwnerKey(await requireAdministrator(event)), own: false };
  if (scope !== "me") throw fail(400, wording("common.error.bad_action"));

  const user = requireOwnerKey(await signedInUser(event));

  return { owner: user, user, own: true };
}

/** A route's body, which is an object. */
export async function speechBody(event: H3Event): Promise<Record<string, unknown>> {
  const body = await readBody<unknown>(event);

  if (typeof body !== "object" || body === null || Array.isArray(body)) throw fail(400, wording("common.error.bad_action"));

  return body as Record<string, unknown>;
}

/** The registration a path names. */
export function serviceId(event: H3Event): number {
  const written = getRouterParam(event, "id") ?? "";

  if (!/^[1-9]\d{0,14}$/.test(written)) throw fail(400, wording("common.error.bad_action"));

  return Number(written);
}

async function asked<T>(owner: string | null, path: string, method = "GET", body?: Record<string, unknown>): Promise<T> {
  return await unitFetch<T>(
    SPEECH_SLOT,
    path,
    {
      method,
      headers: { ...(owner === null ? {} : { "owner-key": owner }), ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    },
    { codes: SPEECH_CODES, refusal: (refused) => ({ ...refused, said: refused.error }) }
  );
}

export async function speechProviders(): Promise<SpeechProvider[]> {
  return (await asked<{ items: SpeechProvider[] }>(null, "/speech-providers")).items;
}

/** A person's own and the platform's they may use, or, with no person, every platform one. */
export async function speechServices(owner: string | null, kind?: SpeechKind): Promise<SpeechService[]> {
  return (await asked<{ items: SpeechService[] }>(owner, `/speech-services${kind === undefined ? "" : `?kind=${kind}`}`)).items;
}

// A key typed into a form, none where the field is left empty.
const typedKey = (body: Record<string, unknown>): string => (typeof body.key === "string" ? body.key.trim() : "");

async function keepKey(actor: SpeechActor, service: SpeechService, key: string): Promise<void> {
  try {
    await keepSecret(service.keyName, { value: key, encoding: "text" }, true, actor.user, {}, false, actor.own);
  } catch (error) {
    throw secretFailure(error, "secrets.error.save_failed");
  }
}

/** A registration made, with its key where one is typed; one whose key was not kept does not stay. */
export async function addSpeechService(actor: SpeechActor, body: Record<string, unknown>): Promise<SpeechService> {
  const made = await asked<SpeechService>(actor.owner, "/speech-services", "POST", picked(body, REGISTRATION_FIELDS));
  const key = typedKey(body);

  if (key === "") return made;

  try {
    await keepKey(actor, made, key);
  } catch (error) {
    await asked(actor.owner, `/speech-services/${made.id}`, "DELETE").catch((left: unknown) => console.warn(`speech service ${made.id} was left with no key: ${String(left)}`));

    throw error;
  }

  return { ...made, keyHeld: true };
}

export async function changeSpeechService(actor: SpeechActor, id: number, body: Record<string, unknown>): Promise<SpeechService> {
  const changed = await asked<SpeechService>(actor.owner, `/speech-services/${id}`, "PATCH", picked(body, REGISTRATION_FIELDS));
  const key = typedKey(body);

  if (key === "") return changed;

  await keepKey(actor, changed, key);

  return { ...changed, keyHeld: true };
}

/** The registration first, then its key. */
export async function dropSpeechService(actor: SpeechActor, id: number): Promise<void> {
  const held = (await speechServices(actor.owner)).find((one) => one.id === id && (actor.owner === null || one.mine));

  if (held === undefined) throw fail(404, wording("speech.error.gone", { said: "" }));

  await asked(actor.owner, `/speech-services/${id}`, "DELETE");

  if (!held.keyHeld) return;

  try {
    await dropSecret(held.keyName, actor.user, {}, actor.own);
  } catch (error) {
    throw secretFailure(error, "secrets.error.delete_failed");
  }
}

export async function trySpeechService(actor: SpeechActor, body: Record<string, unknown>): Promise<SpeechServiceTested> {
  return await asked<SpeechServiceTested>(actor.owner, "/speech-services/tests", "POST", picked(body, TRIAL_FIELDS));
}

/** The account a supervisor's talk calls its services for: its owner, whoever reads or saves its settings. */
export async function talkAccount(event: H3Event, name: string): Promise<number> {
  const row = (await agencyCall(agency(event).GET("/supervisors"))).items.find((one) => one.name === name);
  const owner = row === undefined ? null : supervisorOwner(row);

  if (owner === null) throw fail(404, wording("common.error.bad_action"));

  return owner.id;
}

/** Refused, under the setting's own field, where the account may not use the registration for that kind. */
export async function requireUsableService(field: string, id: number, kind: SpeechKind, account: number): Promise<void> {
  const usable = await speechServices(String(account), kind);

  if (usable.some((one) => one.id === id)) return;

  throw createError({ statusCode: 409, message: wording("speech.error.not_allowed", { said: "" }), data: { field, code: "service-not-allowed" } });
}
