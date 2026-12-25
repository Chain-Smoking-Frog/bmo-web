// The machines as the console's own screens read them (docs/web.md, 「The console's machines」).

import type { NodeState, NodeTone } from "./console-shapes";

// What a machine's last reading says of the PC, in a line the machines list shows: the host name, the system, the
// processor with its thread count, and the memory it holds, each null where the reading does not name it.
export interface MachineFacts {
  host: string | null;
  os: string | null;
  cpu: string | null;
  threads: number | null;
  memoryKb: number | null;
}

// Whether a node is a machine of the platform or one person's own PC (bmo-node's `docs/nodes.md`, 「A node's
// ownership」); only a shared node is a machine the monitor reads.
export type NodeOwnership = "shared" | "personal";

// One node of the node service's list as the monitor reads it: its name, its label, how it is reached, whether it is
// this machine, which then stands as this machine's tile alone, its last check and whose it is.
export interface MonitorNode {
  name: string;
  label: string;
  kind: "ssh" | "hub";
  thisMachine: boolean;
  // Whether its last check reached it; a hub node's agent is sent a leave only while it is attached.
  connected: boolean;
  state: NodeState;
  tone: NodeTone;
  ownership: NodeOwnership;
  // The account a personal node belongs to, its id as a decimal number written out; null where none is known and on
  // a shared node.
  account: string | null;
  // Whether the hardware monitor reads it: a shared node, or a personal node of an account it is set to monitor.
  monitored: boolean;
}
