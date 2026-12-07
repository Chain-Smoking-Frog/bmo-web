import { secretNameIsPlain } from "#shared/secrets";
import { wording } from "#shared/wording";

import { keepSecret } from "./account-service";
import { signedInUser } from "./accounts";
import { agency, agencyCall } from "./agency";
import { chatRoadName, receiver, receiverCall } from "./receiver";
import { requireSecretSpace, secretFailure } from "./secrets";

import type { H3Event } from "h3";
import type { SupervisorAccountRow, SupervisorAccountsView, SupervisorAccountWrite } from "#shared/axes";

// A supervisor's accounts on chat services (the agency's `docs/supervisors.md`, 「Its accounts on chat services」; this
// repository's docs/web.md, the supervisor's bot accounts): read beside the chat services the receiver lists, and stood,
// changed and removed one service at a time. The value an account signs in with is typed here and kept as a saved
// secret of the signed-in person's own space; the agency is handed where it stands, and the browser never reads it
// back. The agency owns every judgement of a number; this reads the browser's request for shape alone.

/** The rows of a supervisor's bot accounts: each chat service the receiver lists, then each service the supervisor
 * holds an account on that the receiver does not list. A receiver that cannot be read leaves the held ones alone. */
export async function supervisorAccountsOf(name: string, madeFor: H3Event): Promise<SupervisorAccountsView> {
  const [held, listed] = await Promise.all([
    agencyCall(agency(madeFor).GET("/supervisors/{supervisorName}/accounts", { params: { path: { supervisorName: name } } })),
    receiverCall(receiver().GET("/providers")).then(
      (page) => page.items.map((provider) => provider.key),
      () => [] as string[]
    )
  ]);
  const accounts = new Map(held.items.map((account) => [account.service, { number: account.number }]));
  const services = [...listed, ...held.items.map((account) => account.service).filter((service) => !listed.includes(service))];

  return { items: services.map((service): SupervisorAccountRow => ({ service, label: chatRoadName(service), account: accounts.get(service) ?? null })) };
}

/** A service key from an address, refused where it is none. */
export function serviceOf(event: H3Event): string {
  const service = getRouterParam(event, "service") ?? "";

  if (service.trim() === "") throw fail(400, wording("common.error.bad_action"));

  return service;
}

/** The account fields a request names, each a text where it is one, the number trimmed and the value as typed but
 * for blank space at its ends; `whole` asks both. Null where the shape is wrong. */
export function accountFieldsOf(body: unknown, whole: boolean): Partial<SupervisorAccountWrite> | null {
  const held = body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const fields: Partial<SupervisorAccountWrite> = {};

  for (const field of ["number", "value"] as const) {
    if (!(field in held)) continue;
    if (typeof held[field] !== "string") return null;

    fields[field] = (held[field] as string).trim();
  }

  if (whole ? fields.number === undefined || fields.value === undefined : Object.keys(fields).length === 0) return null;
  if (fields.value === "") throw createError({ statusCode: 400, message: wording("agents.error.bot_account_value_needed"), data: { field: "value" } });
  if (fields.value !== undefined && /[\r\n]/.test(fields.value)) throw createError({ statusCode: 400, message: wording("agents.error.bot_account_value_one_line"), data: { field: "value" } });

  return fields;
}

/**
 * The value a supervisor's account on a service signs in with, kept in the signed-in person's own secret space under
 * the name the supervisor and the service make, replacing what it held; where it then stands, as the agency is
 * handed it: relative to the store's folder, the name alone in the platform's space, an administrator's, and under
 * `users/<user>/` in anyone else's (docs/accounts.md, 「The secret store」, a secret's address). A supervisor's name
 * holds no dot, so no two pairs make one name.
 */
async function keptValue(name: string, service: string, value: string, madeFor: H3Event): Promise<string> {
  const signed = await signedInUser(madeFor);
  const user = requireSecretSpace(signed);
  const secret = `bot.${name}.${service}`;

  if (!secretNameIsPlain(secret)) throw fail(400, wording("common.error.bad_action"));

  try {
    await keepSecret(secret, { value, encoding: "text" }, true, user);
  } catch (error) {
    throw secretFailure(error, "secrets.error.save_failed");
  }

  return signed.administrator ? secret : `users/${user}/${secret}`;
}

const path = (name: string, service: string) => ({ params: { path: { supervisorName: name, service } } });

export async function standSupervisorAccount(name: string, service: string, account: SupervisorAccountWrite, madeFor: H3Event): Promise<SupervisorAccountsView> {
  const secret = await keptValue(name, service, account.value, madeFor);

  await agencyCall(agency(madeFor).PUT("/supervisors/{supervisorName}/accounts/{service}", { ...path(name, service), body: { number: account.number, secret } }));

  return await supervisorAccountsOf(name, madeFor);
}

export async function changeSupervisorAccount(name: string, service: string, change: Partial<SupervisorAccountWrite>, madeFor: H3Event): Promise<SupervisorAccountsView> {
  const body = {
    ...(change.number === undefined ? {} : { number: change.number }),
    ...(change.value === undefined ? {} : { secret: await keptValue(name, service, change.value, madeFor) })
  };

  await agencyCall(agency(madeFor).PATCH("/supervisors/{supervisorName}/accounts/{service}", { ...path(name, service), body }));

  return await supervisorAccountsOf(name, madeFor);
}

export async function removeSupervisorAccount(name: string, service: string, madeFor: H3Event): Promise<SupervisorAccountsView> {
  await agencyCall(agency(madeFor).DELETE("/supervisors/{supervisorName}/accounts/{service}", path(name, service)));

  return await supervisorAccountsOf(name, madeFor);
}
