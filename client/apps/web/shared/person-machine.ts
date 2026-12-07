import type { Translate } from "./wording";

// A person's machines as the console's screens read them (docs/accounts.md, 「Invitations and a person's machine」):
// the account service's binding — the hub name the desktop app installed under, whether the hub holds it, its proof —
// beside agency's records of the nodes the account stands on, each named by the node service's name.

// The name the system gives a person's machine: their account's mark, `u<account>`, and for a later machine of theirs
// a mark of its own after it. It is the system's code, never a word its person is shown (docs/web.md, 「Settings」, the
// machine section).
const PERSON_MACHINE = /^u[0-9]+(?:-[0-9a-z]+)?$/;

/** What a screen calls one of the reader's machines, the `nth` of those the system named: such a PC is My PC, numbered
 * from the second, and a machine a person or an organisation named stands under that name. */
export function machineText(t: Translate, name: string, nth: number): string {
  if (!PERSON_MACHINE.test(name.trim())) return name;

  return nth <= 1 ? t("machines.label.own_pc") : t("machines.label.own_pc_numbered", { number: String(nth) });
}

/** Whether a name is one the system gave a person's machine. */
export function systemMachineName(name: string): boolean {
  return PERSON_MACHINE.test(name.trim());
}

/** One of agency's records of an account, a node it stands on, as the screens read it. */
export interface NodeRecordView {
  /** The node service's name of the node, which agency's record names it by. */
  node: string;
  /** The node service's label of it, or null where the node service does not list it. */
  label: string | null;
  /** Whether the node is connected now. */
  attached: boolean;
  own: boolean;
  coOwned: boolean;
  default: boolean;
}

/** What agency's records say of an account's machines, beside its binding. */
export interface PersonNodes {
  /** The node the binding is listed as by the node service, or null while it lists none. */
  node: string | null;
  /** The node service's label of that node, the PC's computer name for a desktop app's PC, or null while it lists none. */
  label?: string | null;
  /** Whether agency's record of the bound node is co-owned. */
  coOwned: boolean;
  /** Whether agency's record of the bound node is the account's default. */
  default: boolean;
  /** Agency's records of the account other than the bound node's. */
  designations: NodeRecordView[];
  /** Whether agency's record names the bound machine, read while the hub holds it. */
  nodeSettled?: boolean;
}
