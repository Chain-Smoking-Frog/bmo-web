// A person's machines as the console's screens read them (docs/accounts.md, 「Invitations and a person's machine」):
// the account service's binding — the hub name the desktop app installed under, whether the hub holds it, its proof —
// beside agency's records of the nodes the account stands on, each named by the node service's name.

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
  /** Whether agency's record of the bound node is co-owned. */
  coOwned: boolean;
  /** Whether agency's record of the bound node is the account's default. */
  default: boolean;
  /** Agency's records of the account other than the bound node's. */
  designations: NodeRecordView[];
  /** Whether agency's record names the bound machine, read while the hub holds it. */
  nodeSettled?: boolean;
}
