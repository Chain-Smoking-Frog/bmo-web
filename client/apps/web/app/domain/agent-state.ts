import type { RoleReservation } from "#shared/agent-runs";

// How the roles tab reads the slots a reservation keeps of each role (the agency's `docs/api.md`, 「slots」).

/** How many of a role's slots a reservation keeps. */
export function reservedOf(reservations: readonly RoleReservation[], role: string): number {
  return reservations.find((one) => one.role === role)?.reserved ?? 0;
}
