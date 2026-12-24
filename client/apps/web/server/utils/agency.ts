import { agencyClient } from "@agency/client";

import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { signedInUser } from "./accounts";
import { sectionsOf } from "./account-service";
import { guardAgencyCall } from "./agency-guard";
import { OWNER_KEY_HEADER, OWNER_ROLE_HEADER, ownerHeaders } from "./owner-key";
import { unitAt, unitHeaders } from "./units";
import { answered } from "./unit-answer";

import type { AgencyClient, AgencyFetch } from "@agency/client";
import type { components } from "@agency/client/schema";
import type { H3Event } from "h3";
import type { RefusalBody, UnitAnswerCall, UnitResult } from "./unit-answer";
import { roadFetch } from "./road";

// The agency's fixed API as its published package states it (the agency's `docs/api.md`, 「The control port」):
// JSON in camelCase, a page for a list, and a refusal answered with the status's kebab-case code and an English
// sentence. The English is for an agent to read, so a person is told the code's sentence from the pack, and a
// refused field is said under that field.

// The agency's codes, each with the pack's key for its sentence.
const AGENCY_CODES: Readonly<Record<string, string>> = {
  "bad-request": "agents.error.agency_bad_request",
  "not-found": "agents.error.agency_not_found",
  conflict: "agents.error.agency_conflict",
  "unprocessable-entity": "agents.error.agency_unprocessable",
  "service-unavailable": "agents.error.agency_unavailable",
  "internal-server-error": "agents.error.agency_failed",
  "bad-gateway": "agents.error.agency_failed",
  "name-taken": "agents.error.agent_name_taken",
  "too-large": "common.error.file_too_large",
  forbidden: "agents.error.agency_forbidden",
  "access-unchecked": "agents.error.agency_access_unchecked"
};

// A refusal of what the person a call acts for may not do is answered as one, so the screen says it is refused rather
// than that the agency failed.
const AGENCY_PASSED: readonly number[] = [403];

// Whom a call acts for (the agency's `docs/api.md`, 「Who a caller acts for」; docs/boundary.md, 「Calls the console
// makes」). A call handed the request it is made for carries the person signed in on it, read once for the request,
// so the agency keeps a member to their own supply and to the parts of agent management their console sections
// grant; a request with nobody signed in is refused before the call goes out. A call handed no request is the
// console's own, made under its key as `service:web` and carrying no owner: the console's own bookkeeping and set-up,
// which no person's sections bound, and which the agency judges by the relations `service:web` holds (a person's call
// holds `act_for` besides, for the people it acts for).
const OWNER = "agencyOwner";

async function ownerOf(event: H3Event): Promise<Record<string, string>> {
  const held = event.context[OWNER] as Record<string, string> | undefined;

  if (held !== undefined) return held;

  const headers = ownerHeaders(await signedInUser(event));

  event.context[OWNER] = headers;

  return headers;
}

// What a call made for a person carries for the guard: its method, its path and the body a change names a unit in.
async function guardedOf(request: Request): Promise<{ method: string; path: string; body: Record<string, unknown> | null }> {
  const body = request.method === "GET" || request.method === "HEAD" ? null : await request.clone().json().catch(() => null);

  return { method: request.method, path: new URL(request.url).pathname, body: body !== null && typeof body === "object" ? (body as Record<string, unknown>) : null };
}

// Whether the row an agent management route names is an organisation unit's, read as `service:web`; a row the
// agency does not answer is none.
async function rowIsUnits(root: string, name: string): Promise<boolean> {
  const held = await rowOf(root, name);

  return typeof held.ownerUnit === "number" || typeof held.unit === "number";
}

// The part whose rows the agency answers in a list alone, serving no read of one (its `docs/api.md`, 「roles」).
const LISTED_ROWS = "/role-agents";

// The row an agent management route names, read as `service:web`; none where the agency does not answer it.
async function rowOf(root: string, name: string): Promise<Record<string, unknown>> {
  const unit = unitAt("AGENCY");

  if (unit === null) return {};

  const listed = root === LISTED_ROWS;
  const path = listed ? root : `${root}/${encodeURIComponent(name)}`;
  const answer = await roadFetch(`${unit.address}${path}`, { headers: { ...unitHeaders(unit), accept: "application/json" } }).catch(() => null);
  const body: unknown = answer?.ok === true ? await answer.json().catch(() => null) : null;
  const row = listed ? (body as { items?: { name?: unknown }[] } | null)?.items?.find((one) => one.name === name) : body;

  return row !== null && typeof row === "object" ? (row as Record<string, unknown>) : {};
}

/** Whether the row an agent management route names is filed under the person's own account. */
export async function rowIsOwn(root: string, name: string, key: string): Promise<boolean> {
  const held = await rowOf(root, name);

  return held.ownerAccount !== null && held.ownerAccount !== undefined && String(held.ownerAccount) === key;
}

function carryingOwnerOf(event: H3Event): AgencyFetch {
  return async (request) => {
    const owner = await ownerOf(event);
    const key = owner[OWNER_KEY_HEADER] ?? null;
    const role = owner[OWNER_ROLE_HEADER] ?? null;
    // Who may reach which part of agent management is the console's to judge, before the call goes out.
    const refused = await guardAgencyCall(await guardedOf(request), { key, role }, {
      sections: async () => await sectionsOf(key ?? "", { key: key ?? "" }),
      rowIsUnits,
      rowIsOwn: async (root, name) => key !== null && (await rowIsOwn(root, name, key))
    });

    if (refused !== null) {
      return new Response(JSON.stringify({ code: refused.code, error: refused.error }), { status: refused.status, headers: { "content-type": "application/json" } });
    }

    const headers = new Headers(request.headers);

    for (const [name, value] of Object.entries(owner)) headers.set(name, value);

    return await roadFetch(new Request(request, { headers }));
  };
}

/**
 * The agency at the address its setting names, asked under the console's key: as `service:web`, or, handed the
 * request a call is made for, as the person signed in on it, for whom `service:web` acts.
 */
export function agency(madeFor?: H3Event): AgencyClient {
  const unit = unitAt("AGENCY");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  // A call made for nobody signed in still travels the road; one made for a person carries the road
  // and the owner's headers.
  return agencyClient(unit.address, unit.token ?? "", madeFor === undefined ? roadFetch : carryingOwnerOf(madeFor));
}

// The vendored client predates supervisors of one room, which the agency lists only under `bound=all`.
export type ListedSupervisor = components["schemas"]["Supervisor"] & { boundRoom?: number | null };

/** Every supervisor the agency registers, those of one room among them: what a room's screen reads names, faces and
 * sessions from. A list a supervisor is chosen or changed from reads the agency's own, which leaves those out. */
export async function everySupervisor(madeFor?: H3Event): Promise<ListedSupervisor[]> {
  const query: { ownerAccount?: number; bound: "all" } = { bound: "all" };
  const page = await agencyCall(agency(madeFor).GET("/supervisors", { params: { query } }));

  return page.items;
}

/**
 * One call on an agency route the published client the console vendors names no type for, by the path the agency's
 * `docs/api.md` documents, made as `service:web`, or, handed the request it is made for, as the person signed
 * in on it, and answered and refused as every other agency call is.
 */
export async function agencyRoute<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, call: AgencyCall = {}, madeFor?: H3Event): Promise<T> {
  const unit = unitAt("AGENCY");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  const owner = madeFor === undefined ? {} : await ownerOf(madeFor);
  const { long = false, ...answering } = call;
  const asked = roadFetch(`${unit.address}${path}`, {
    method,
    headers: { ...unitHeaders(unit), ...owner, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    // Bun's fetch gives up after five minutes unless told not to.
    ...(long ? { timeout: false } : {})
  }).then(async (response) => {
    const parsed: unknown = await response.json().catch(() => undefined);

    return response.ok ? { data: parsed as T, response } : { error: (parsed ?? {}) as { code?: string; error?: string; field?: string }, response };
  });

  return await agencyCall<T, { code?: string; error?: string; field?: string }>(asked, answering);
}

/** How one agency call is answered: a unit call's options, and the pack's key for the sentence a refused field takes
 * where the call has one of its own. */
export type AgencyCall = UnitAnswerCall & {
  fields?: Readonly<Record<string, string>>;
  // A call whose answer may take longer than five minutes.
  long?: boolean;
};

/** One call on the agency, its refusals said in the pack's words — a call's own codes before the agency's common
 * ones — and a refused field said under that field. */
export async function agencyCall<T, E extends { code?: string; error?: string; field?: string }>(
  asked: Promise<{ data?: T; error?: E; response: Response }>,
  call: AgencyCall = {}
): Promise<T> {
  const { fields = {}, ...unitCall } = call;

  try {
    return await answered(asked, { ...unitCall, passStatus: [...AGENCY_PASSED, ...(unitCall.passStatus ?? [])], codes: { ...AGENCY_CODES, ...unitCall.codes } });
  } catch (error) {
    throw error instanceof Error ? fieldRefusal(error, fields) : error;
  }
}

/** One agency call's answer as it came, for a caller that reads a response the published client names no type for.
 * A call that reached no agency is this app's failure, said as every other agency call says it. */
export async function agencyAnswer<T, E extends RefusalBody>(asked: Promise<UnitResult<T, E>>): Promise<UnitResult<T, E>> {
  try {
    return await asked;
  } catch {
    throw fail(503, wording(CONTROL_UNREACHABLE));
  }
}

// A refusal about one field is said by the call's own sentence for that field, else by the one sentence for a
// refused value; the screen puts it under the field the refusal names. A refusal naming a part of a field, one row
// of a list or one key of an object, takes the sentence of the field it is a part of.
function fieldRefusal(error: Error, fields: Readonly<Record<string, string>>): Error {
  const asked = error as Error & { statusCode?: number; data?: { field?: string } };
  const field = asked.data?.field;

  return asked.statusCode === 400 && typeof field === "string"
    ? createError({ statusCode: 400, message: wording(fields[field] ?? fields[wholeField(field)] ?? "agents.error.field_refused"), data: { field } })
    : error;
}

// The field a refusal's field name is a part of: its name before the first index or key.
function wholeField(field: string): string {
  return field.split(/[.[]/, 1)[0]!;
}

// The states a job stands in while it is still going: `starting` while its worker is launched, `running` while its
// send goes and `reviewing` while its report awaits its orderer's move, its agent's seat, checkout and lease still its
// own; the agency's `running` filter asks for all three in one list (its `docs/api.md`, 「assignments and jobs」, and
// `docs/job-review.md`). The published client names no `reviewing` state, so a state is read here as text.
const JOB_STATES_UNDER_WAY: ReadonlySet<string> = new Set(["starting", "running", "reviewing"]);

/** Whether a job in this state is still going: starting, running or under its orderer's review. */
export function isJobUnderWay(state: string): boolean {
  return JOB_STATES_UNDER_WAY.has(state);
}
