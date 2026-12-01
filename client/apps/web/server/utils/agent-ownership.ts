import type { Role } from "@agency/client";
import type { RoleSlotRun } from "#shared/types";

// Whom an agency row is filed under, and which agents a reader's lists hold (docs/web.md, 「Access」). A supervisor is
// the BMO of the account the agency files it under, and where it names no account the unit it files it under; one
// filed under neither is nobody's, and the console takes up no act for it: it stands in no list and every route
// naming it answers as if it did not stand, a platform administrator's among them (docs/accounts.md, 「Whose BMO a
// supervisor is」). A reader's unscoped lists hold the supervisors filed under their own account; a unit's
// supervisors stand in the unit-scoped reads, which the agency narrows to the readers who reach that unit. A role
// agent or a repository filed under no account is the deployment's and stands in every reader's lists beside their
// own. Another account's agent is reached by its address, and looked up from the organisation screen's people tab.

/** Whose a supervisor is: an account's BMO, an organisation unit's agent, or nobody's where the agency files it
 * under neither. */
export type SupervisorOwner = { of: "account"; id: number } | { of: "unit"; id: number } | null;

/** Whose an agency row is: as a supervisor is, or the deployment's, which is a role agent's or a repository's
 * standing when it names no account. */
export type Owner = SupervisorOwner | { of: "deployment" };

/** The whole number a filing field holds: a number, or the digits of one; none where it holds neither. */
function filedNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^[0-9]+$/.test(value)) return Number(value);

  return null;
}

/** The account an agency row is filed under; none where it names none. A role agent and a repository carry the
 * field though the published client leaves it out of their schemas. */
export function filedAccount(row: object): number | null {
  return filedNumber("ownerAccount" in row ? (row as { ownerAccount?: unknown }).ownerAccount : null);
}

/** The organisation unit an agency row is filed under; none where it names none. */
export function filedUnit(row: object): number | null {
  return filedNumber("ownerUnit" in row ? (row as { ownerUnit?: unknown }).ownerUnit : null);
}

/** Whose a supervisor is, read off the agency's own filing alone: its account's where it names one, else the unit
 * it is filed under's, else nobody's. Its name, a person's BMO's `u<user>` among them, decides nothing. */
export function supervisorOwner(row: object): SupervisorOwner {
  const account = filedAccount(row);
  if (account !== null) return { of: "account", id: account };

  const unit = filedUnit(row);

  return unit === null ? null : { of: "unit", id: unit };
}

/** Whose a role agent or a repository is: the account it is filed under's, else the deployment's. */
export function rowOwner(row: object): Owner {
  const account = filedAccount(row);

  return account === null ? { of: "deployment" } : { of: "account", id: account };
}

/** Whether a reader's lists hold an agent filed under `owner`: their own account's, and the deployment's. Nobody's
 * agent stands in no list, and a unit's only in the reads scoped to that unit. */
export function listedFor(owner: Owner, reader: number | null): boolean {
  if (owner === null || owner.of === "unit") return false;

  return owner.of === "deployment" || owner.id === reader;
}

/** The supervisors a reader's lists hold, each judged by the agency's own filing (docs/accounts.md, 「Whose BMO a
 * supervisor is」). */
export function listedSupervisors<Row extends object>(rows: readonly Row[], reader: number | null): Row[] {
  return rows.filter((row) => listedFor(supervisorOwner(row), reader));
}

/** The repositories, or the role agents, a reader's lists hold. */
export function listedRows<Row extends object>(rows: readonly Row[], reader: number | null): Row[] {
  return rows.filter((row) => listedFor(rowOwner(row), reader));
}

/** A role as a reader's lists hold it: the role itself, which is the deployment's, with only its agents the reader's
 * lists hold. */
export function listedRole(role: Role, reader: number | null): Role {
  return { ...role, agents: listedRows(role.agents, reader) };
}

/** Whose each agent of the agency's lists is, by its name: the supervisors and every role's agents. */
export function agentOwners<Row extends { name: string }>(supervisors: readonly Row[], roles: readonly Role[]): Map<string, Owner> {
  return new Map([
    ...supervisors.map((supervisor) => [supervisor.name, supervisorOwner(supervisor)] as const),
    ...roles.flatMap((role) => role.agents.map((agent) => [agent.name, rowOwner(agent)] as const))
  ]);
}

/** The runs a reader's lists hold: those of an agent the lists hold, and those that name no agent. */
export function listedRuns(runs: readonly RoleSlotRun[], owners: ReadonlyMap<string, Owner>, reader: number | null): RoleSlotRun[] {
  return runs.filter((run) => run.agent === null || listedFor(owners.get(run.agent) ?? null, reader));
}
