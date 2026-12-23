import type { MachineKind } from "@web/server-client";
import type { PersonNodes } from "#shared/person-machine";
import type { UserNode } from "@web/server-client";

// What taking an account's machine away does to the machine itself (docs/accounts.md, 「Invitations and a person's
// machine」): only a machine the hub holds and nobody co-owns it with is sent a leave, and the leave ends it as it is
// connected, the desktop app asking to be connected again and an installed program removing itself.
export function leaveEffectKey(machine: (UserNode & Partial<PersonNodes>) | null): string | null {
  if (machine === null || !machine.attached || machine.coOwned === true) return null;
  if (machine.kind === "desktop") return "machines.message.unbind_desktop";
  if (machine.kind === "installed") return "machines.message.unbind_installed";

  return null;
}

// One line of the list: the machine the account is bound to, or a node its records name beside it.
export interface MachineItem {
  key: string;
  // The node service's name of the node, none for a bound machine agency holds no record of yet.
  node: string | null;
  bound: boolean;
  name: string;
  mine: boolean;
  coOwned: boolean;
  default: boolean;
  state: { key: string; color: "success" | "warning" | "neutral"; label: string };
  // How the bound machine is connected, while the hub holds it.
  kind: MachineKind | null;
  // The host, the system, the processor and the memory its last reading names, with when it was bound on the bound line.
  line: string;
}
