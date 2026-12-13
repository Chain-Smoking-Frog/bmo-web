import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { carries, refusalFields, refusalReason } from "./units";

import type { UnitCall, UnitRefusal } from "./units";

// One call made through a unit's published client (docs/boundary.md, 「Calls the console makes」). The client
// hands back the route's answer beside its response, and a non-2xx answer is the unit's own `{code, error}`
// body. A call waits for that answer however long it takes; one that reaches no unit, or whose connection
// breaks, is this app's failure and is answered the same way as any other unit call (docs/web.md, 「How the
// units are talked to」).

/** The answer a published client carries: the route's body, its refusal, and the response either stands on. */
export interface UnitResult<T, E> {
  data?: T;
  error?: E;
  response: Response;
}

/** The refusal body every unit answers in the common wire format. */
export interface RefusalBody {
  code?: string;
  error?: string;
  field?: string;
  // A refusal the unit carried out as an answer to a row's state, holding its own code.
  refusal?: RefusalBody;
}

// The call a unit makes beyond the request itself; it is the one `unitFetch` takes (docs/boundary.md, 「A
// refusal is said by the pack's sentence for its code」).
export type UnitAnswerCall = Omit<UnitCall, "refusal"> & {
  refusal?: (body: RefusalBody) => RefusalBody;
};

/** The route's answer, or the refusal or failure it answered with. */
export async function answered<T, E extends RefusalBody>(asked: Promise<UnitResult<T, E>>, call: UnitAnswerCall = {}): Promise<T> {
  let result: UnitResult<T, E>;

  try {
    result = await asked;
  } catch {
    throw fail(503, wording(CONTROL_UNREACHABLE));
  }

  if (result.error !== undefined || !result.response.ok) {
    const status = call.passStatus?.includes(result.response.status) === true ? result.response.status : statusOf(result.response.status);
    const body = result.error ?? null;
    const held = body === null || call.refusal === undefined ? body : call.refusal(body);
    const coded = typeof held?.code === "string" ? call.codes?.[held.code] : undefined;
    const reason = coded !== undefined ? wording(coded, refusalFields(held)) : refusalReason(body, result.response.status, carries(call, result.response.status));

    // The unit's own status and words stay on the server as the error's cause, as `unitFetch` keeps them.
    throw createError({
      statusCode: status,
      message: reason,
      data: { field: typeof held?.field === "string" ? held.field : null, code: typeof held?.code === "string" ? held.code : null },
      cause: { status: result.response.status, said: typeof body?.error === "string" ? body.error : null } satisfies UnitRefusal
    });
  }

  return result.data as T;
}

/** A call whose route answers no body: taken, and nothing returned. */
export async function done<T, E extends RefusalBody>(asked: Promise<UnitResult<T, E>>, call: UnitAnswerCall = {}): Promise<void> {
  await answered(asked, call);
}

// A unit that refused the call refused it for a reason of its own, and the caller has something to say about
// each of those, so they travel on as they are. Anything else is this app's own gateway failure.
function statusOf(status: number): number {
  return status === 400 || status === 404 || status === 409 || status === 429 || status === 413 || status === 503 ? status : 502;
}
