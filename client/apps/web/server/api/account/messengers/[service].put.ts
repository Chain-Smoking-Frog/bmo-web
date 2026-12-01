import { wording } from "#shared/wording";

import { AccountRefusal, keepSecret, messengersOf, setMessenger } from "../../../utils/account-service";
import { callerOf } from "../../../utils/organization";

import type { MessengerAccountView } from "../../../utils/account-service";

// The account service's refusals of an account this screen says in its own words; any other passes as it came.
const REFUSALS: Record<string, string> = {
  "not-offered": "messengers.error.not_offered",
  "unknown-service": "messengers.error.unknown_service",
  "not-installed": "messengers.error.not_installed",
  "not-your-node": "messengers.error.not_your_node",
  "no-node": "messengers.error.no_node",
  "bad-mode": "messengers.error.bad_mode"
};

// The signed-in person's messenger account on one chat service set: their own login, or the one signed in on a node
// they reach, named or their default (docs/web.md, 「Settings」, the messengers section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const signed = await signedInUser(event);
  const service = getRouterParam(event, "service") ?? "";
  const body = await readBody<Partial<MessengerAccountView> & { signIn?: Record<string, unknown> }>(event);

  if (signed.id === null) throw fail(403, wording("messengers.error.no_user"));
  if (body?.mode !== "own" && body?.mode !== "node") throw fail(400, wording("messengers.error.bad_mode"));

  const handle = typeof body.handle === "string" && body.handle.trim() !== "" ? body.handle.trim() : undefined;
  const node = body.mode === "node" && typeof body.node === "string" && body.node.trim() !== "" ? body.node.trim() : undefined;

  try {
    await setMessenger(signed.id, service, { mode: body.mode, handle, node }, callerOf(signed));

    // What the service signs the person's own account in with, kept in their own folder of the secret store under
    // the name it declares, an administrator's too, where the service reads it; a `field=value` line a field: the
    // fields given are laid over those that stand, so a field left empty keeps what it holds and a value asked later,
    // a login code, is typed alone (docs/web.md, 「Settings」, the messengers section).
    const asked = body.signIn ?? {};
    const declared = (await messengersOf(signed.id, callerOf(signed))).items.find((item) => item.service === service)?.signIn ?? null;
    const given = declared === null ? [] : declared.fields.flatMap((field) => (typeof asked[field] === "string" && asked[field] !== "" ? [[field, asked[field] as string] as const] : []));

    if (declared !== null && given.length > 0) {
      if (given.some(([, value]) => /[\r\n]/.test(value))) throw fail(400, wording("messengers.error.sign_in_one_line"));

      await keepSecret(declared.secret, { value: `${given.map(([field, value]) => `${field}=${value}`).join("\n")}\n`, encoding: "text" }, true, String(signed.id), {}, true, true);
    }
  } catch (error) {
    const line = error instanceof AccountRefusal ? REFUSALS[error.code] : undefined;

    if (line !== undefined && error instanceof AccountRefusal) throw fail(error.status, wording(line, { service }));
    throw error;
  }

  return { ok: true };
});
