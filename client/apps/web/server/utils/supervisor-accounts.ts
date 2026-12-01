import { wording } from "#shared/wording";

import { agency, agencyCall } from "./agency";
import { chatRoadName, receiver, receiverCall } from "./receiver";

import type { H3Event } from "h3";
import type { SupervisorAccountRow, SupervisorAccountsView, SupervisorAccountView } from "#shared/axes";

// A supervisor's accounts on chat services (the agency's `docs/supervisors.md`, 「Its accounts on chat services」; this
// repository's docs/web.md, the supervisor's bot accounts): read beside the chat services the receiver lists, and stood,
// changed and removed one service at a time. The agency owns every judgement of a value; this reads the browser's
// request for shape alone.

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
  const accounts = new Map(held.items.map((account) => [account.service, { number: account.number, secret: account.secret }]));
  const services = [...listed, ...held.items.map((account) => account.service).filter((service) => !listed.includes(service))];

  return { items: services.map((service): SupervisorAccountRow => ({ service, label: chatRoadName(service), account: accounts.get(service) ?? null })) };
}

/** A service key from an address, refused where it is none. */
export function serviceOf(event: H3Event): string {
  const service = getRouterParam(event, "service") ?? "";

  if (service.trim() === "") throw fail(400, wording("common.error.bad_action"));

  return service;
}

/** The account fields a request names, each a text where it is one; `whole` asks both. Null where the shape is wrong. */
export function accountFieldsOf(body: unknown, whole: boolean): Partial<SupervisorAccountView> | null {
  const held = body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const fields: Partial<SupervisorAccountView> = {};

  for (const field of ["number", "secret"] as const) {
    if (!(field in held)) continue;
    if (typeof held[field] !== "string") return null;

    fields[field] = (held[field] as string).trim();
  }

  if (whole ? fields.number === undefined || fields.secret === undefined : Object.keys(fields).length === 0) return null;

  return fields;
}

const path = (name: string, service: string) => ({ params: { path: { supervisorName: name, service } } });

export async function standSupervisorAccount(name: string, service: string, account: SupervisorAccountView, madeFor: H3Event): Promise<SupervisorAccountsView> {
  await agencyCall(agency(madeFor).PUT("/supervisors/{supervisorName}/accounts/{service}", { ...path(name, service), body: account }));

  return await supervisorAccountsOf(name, madeFor);
}

export async function changeSupervisorAccount(name: string, service: string, change: Partial<SupervisorAccountView>, madeFor: H3Event): Promise<SupervisorAccountsView> {
  await agencyCall(agency(madeFor).PATCH("/supervisors/{supervisorName}/accounts/{service}", { ...path(name, service), body: change }));

  return await supervisorAccountsOf(name, madeFor);
}

export async function removeSupervisorAccount(name: string, service: string, madeFor: H3Event): Promise<SupervisorAccountsView> {
  await agencyCall(agency(madeFor).DELETE("/supervisors/{supervisorName}/accounts/{service}", path(name, service)));

  return await supervisorAccountsOf(name, madeFor);
}
