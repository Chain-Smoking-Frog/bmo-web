import { wording } from "#shared/wording";

import type { RoadsChanged } from "./axes";
import type { H3Event } from "h3";

// The changes of a supervisor's roads (the agency's `docs/supervisors.md`): one road added, changed, removed, moved
// or put in use at a time. This reads the browser's request for shape alone; the agency owns every refusal, the account a road
// names among them.

function supervisorOf(event: H3Event): string {
  return axisName(getRouterParam(event, "name"));
}

function positionOf(event: H3Event): number {
  const position = Number(getRouterParam(event, "position"));

  if (!Number.isInteger(position) || position < 0) throw fail(400, wording("common.error.bad_action"));

  return position;
}

async function fieldsOf(event: H3Event): Promise<Record<string, unknown>> {
  const body = await readBody<unknown>(event);

  return body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

// A field's text, none where it is not a text or empty.
const textOf = (fields: Record<string, unknown>, field: string): string | null => (typeof fields[field] === "string" && fields[field] !== "" ? (fields[field] as string) : null);

const countOf = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);

/** One road added at a position or last: a provider and a model, with its account and how it runs where named. */
export async function roadAdded(event: H3Event): Promise<RoadsChanged> {
  await signedInUser(event);

  const supervisor = supervisorOf(event);
  const fields = await fieldsOf(event);
  const provider = textOf(fields, "provider");
  const model = textOf(fields, "model");

  if (provider === null || model === null) throw fail(400, wording("common.error.bad_action"));

  return await addRoad(
    supervisor,
    {
      provider,
      model,
      account: textOf(fields, "account"),
      effort: textOf(fields, "effort"),
      thinking: textOf(fields, "thinking"),
      thinkingBudget: countOf(fields.thinkingBudget),
      answerTokens: countOf(fields.answerTokens),
      advisor: textOf(fields, "advisor"),
      position: countOf(fields.position)
    },
    event
  );
}

/** The road at a position changed by the fields the request names, each laid over the road; one named as none is let go. */
export async function roadChanged(event: H3Event): Promise<RoadsChanged> {
  await signedInUser(event);

  const supervisor = supervisorOf(event);
  const position = positionOf(event);
  const fields = await fieldsOf(event);
  const change: Record<string, unknown> = {};

  for (const field of ["provider", "account", "model", "effort", "thinking", "advisor"]) {
    if (field in fields) change[field] = textOf(fields, field);
  }
  if ("answerTokens" in fields) change.answerTokens = countOf(fields.answerTokens);
  if (Object.keys(change).length === 0) throw fail(400, wording("common.error.bad_action"));

  return await changeRoad(supervisor, position, change, event);
}

/** The road at a position removed. */
export async function roadRemoved(event: H3Event): Promise<RoadsChanged> {
  await signedInUser(event);

  return await removeRoad(supervisorOf(event), positionOf(event), event);
}

/** The road at a position moved to another. */
export async function roadMoved(event: H3Event): Promise<RoadsChanged> {
  await signedInUser(event);

  const supervisor = supervisorOf(event);
  const position = positionOf(event);
  const to = countOf((await fieldsOf(event)).to);

  if (to === null) throw fail(400, wording("common.error.bad_action"));

  return await moveRoad(supervisor, position, to, event);
}

/** The road at a position put in use. */
export async function roadUsed(event: H3Event): Promise<RoadsChanged> {
  await signedInUser(event);

  return await useRoad(supervisorOf(event), positionOf(event), event);
}
