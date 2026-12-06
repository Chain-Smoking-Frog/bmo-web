import { wording } from "#shared/wording";

import type { components } from "@agency/client/schema";
import type { FallbackChanged } from "#shared/types";
import type { H3Event } from "h3";

type FallbackChange = components["schemas"]["FallbackChange"];

interface FallbackBody {
  action?: unknown;
  account?: unknown;
  name?: unknown;
  kind?: unknown;
  path?: unknown;
  enabled?: unknown;
  keyFile?: unknown;
  workspace?: unknown;
  lendable?: unknown;
  unitId?: unknown;
}

// What the agency's fallback change takes: the Claude account list's own actions, and no road and no route action
// (the agency's `docs/api.md`, 「providers, models and model files」). Accounts are registered alone: no order and no
// choice, since each road names the account it goes out on.
const ACCOUNT_ACTIONS = ["set-account-enabled", "add-account", "update-account", "remove-account"];

const KINDS = ["directory", "token", "api-key"];

// The Claude accounts. The agency owns every refusal; this only stops a malformed browser request from travelling.
// **A credential is never accepted here** — what an account carries over is the path it is reached by, or for an API
// key the name of the secret it is saved under, so no token and no key can pass through this route even if a page
// tried to send one.
export default defineEventHandler(async (event): Promise<FallbackChanged> => {
  await requireUserSession(event);

  const body = await readBody<FallbackBody>(event);
  const action = body?.action;

  if (!ACCOUNT_ACTIONS.includes(String(action))) throw fail(400, wording("common.error.bad_action"));

  if (action === "set-account-enabled" && (typeof body.account !== "string" || typeof body.enabled !== "boolean")) {
    throw fail(400, wording("agents.error.account_switch_needed"));
  }

  if (action === "add-account" && (typeof body.name !== "string" || body.name.trim() === "" || typeof body.path !== "string" || body.path.trim() === "")) {
    throw fail(400, wording("agents.error.account_fields_needed"));
  }

  if ((action === "update-account" || action === "remove-account") && typeof body.account !== "string") {
    throw fail(400, wording("agents.error.pick_account"));
  }

  if (body.kind !== undefined && !KINDS.includes(String(body.kind))) {
    throw fail(400, wording("agents.error.bad_credential_kind"));
  }

  // Whether the account goes out for another person's run, and the unit a platform account is given to, null giving it
  // back: each is an edit's alone and travels only where the edit names it, since an absent one leaves the account as it
  // stands at the agency and a null unit would take the account back from its unit.
  if (body.lendable !== undefined && (action !== "update-account" || typeof body.lendable !== "boolean")) {
    throw fail(400, wording("agents.error.account_lend_bad"));
  }

  if (body.unitId !== undefined && (action !== "update-account" || (body.unitId !== null && !isUnitId(body.unitId)))) {
    throw fail(400, wording("agents.error.account_unit_bad"));
  }

  const keyed = body.kind === "api-key";

  return await toAgency(event, {
    action,
    account: typeof body.account === "string" ? body.account : undefined,
    enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    kind: body.kind,
    path: typeof body.path === "string" ? body.path : undefined,
    keyFile: keyed ? body.keyFile : undefined,
    workspace: keyed ? body.workspace : undefined,
    lendable: body.lendable,
    unitId: body.unitId
  });
});

const isUnitId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const truth = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);

// One change handed to the agency, which writes it, its refusal said on the screen by the pack's sentence for its
// code. The agency's fixed API takes the change as one PATCH of the fallback, made for the person signed in.
async function toAgency(event: H3Event, sent: Record<string, unknown>): Promise<FallbackChanged> {
  const change: FallbackChange = {
    action: text(sent.action),
    order: null,
    provider: null,
    enabled: truth(sent.enabled),
    account: text(sent.account),
    name: text(sent.name),
    kind: text(sent.kind),
    path: text(sent.path),
    // An endpoint account's own fields are none the screen sets; an API key's secret is named by its name alone.
    endpoint: null,
    keyFile: text(sent.keyFile),
    models: null,
    basePrompt: null,
    registration: null,
    key: null,
    mode: null,
    // A key's workspace left empty is let go, its requests spent in the key's default; another kind names none.
    ...(sent.workspace === undefined ? {} : { workspace: text(sent.workspace) }),
    ...(typeof sent.lendable === "boolean" ? { lendable: sent.lendable } : {}),
    ...(sent.unitId === undefined ? {} : { unitId: isUnitId(sent.unitId) ? sent.unitId : null })
  };

  await agencyCall(agency(event).PATCH("/fallback", { body: change }));

  return { ok: true };
}
