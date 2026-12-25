import { NODE_NAME_MOST } from "#shared/person-machine";

import { MACHINES_SLOT } from "./slots";
import { unitAt, unitFetch } from "./units";

import type { MachineFacts, MonitorNode } from "#shared/hardware";

// The machines the console's own screens name, as whatever fills `agency/machines` keeps them (docs/web.md, 「The
// console's machines」): the node list, a node's label, and what a PC's last reading says of it. With the slot empty
// there is no machine to name.

// Its refusals of a node's label.
const LABEL_CODES: Readonly<Record<string, string>> = {
  "not-found": "hardware.error.no_node",
  "label-taken": "hardware.error.node_name_taken",
  "bad-field": "hardware.error.node_name"
};

interface Page<T> {
  items?: T[];
  more?: boolean;
}

interface NodeAnswer {
  name: string;
  label: string;
  kind: MonitorNode["kind"];
  thisMachine?: boolean;
  state?: MonitorNode["state"];
  tone?: MonitorNode["tone"];
  ownership?: MonitorNode["ownership"];
  account?: string | null;
  monitored?: boolean;
  agentName?: string | null;
}

interface MachineAnswer {
  name: string;
  hardware?: { host: string | null; os: string | null; cpu: { model: string | null; threadCount: number }; memory: { totalKb: number | null } } | null;
}

// Every node of the list, page after page, as the node service answers it.
async function nodeAnswers(): Promise<NodeAnswer[]> {
  if (unitAt(MACHINES_SLOT) === null) return [];

  const nodes: NodeAnswer[] = [];
  let after: string | null = null;

  for (;;) {
    const query: string = after === null ? "" : `?after=${encodeURIComponent(after)}`;
    const page: Page<NodeAnswer> = await unitFetch<Page<NodeAnswer>>(MACHINES_SLOT, `/nodes${query}`);
    const items = page.items ?? [];

    nodes.push(...items);

    if (page.more !== true || items.length === 0) return nodes;

    after = items.at(-1)!.name;
  }
}

/** One node as the monitor reads it. A field an older node service leaves out reads as that service meant it: no
 * state is a node never checked, no ownership a shared node, and no monitoring a node monitored where it is shared. */
export function monitorNodeOf(node: NodeAnswer): MonitorNode {
  const ownership = node.ownership ?? "shared";

  return {
    name: node.name,
    label: node.label,
    kind: node.kind,
    thisMachine: node.thisMachine === true,
    connected: node.state === "connected",
    state: node.state ?? "unknown",
    tone: node.tone ?? "unknown",
    ownership,
    account: ownership === "personal" ? (node.account ?? null) : null,
    monitored: node.monitored ?? ownership === "shared"
  };
}

/** A node of the list as a person's machines are read against it: its name, which agency's records name it by, its
 * label, the hub agent it stands under, whose name the hub's calls take, whether it is connected now, and whose it is:
 * shared, or one account's personal PC with the account's id. */
export interface ListedNode {
  name: string;
  label: string;
  agentName: string | null;
  connected: boolean;
  ownership: MonitorNode["ownership"];
  account: string | null;
}

/** The node list, in its order, as a person's machines are read against it. */
export async function listedNodes(): Promise<ListedNode[]> {
  return (await nodeAnswers()).map((node) => {
    const monitor = monitorNodeOf(node);

    return {
      name: node.name,
      label: node.label,
      agentName: node.agentName ?? null,
      connected: monitor.connected,
      ownership: monitor.ownership,
      account: monitor.account
    };
  });
}

/** The node list, in its order, as far as the monitor reads it. */
export async function listNodes(): Promise<MonitorNode[]> {
  return (await nodeAnswers()).map(monitorNodeOf);
}

/** A node shown by another label from now on; refused `label-taken` where another node reads alike with it. */
export async function labelNode(name: string, label: string): Promise<MonitorNode> {
  const answer = await unitFetch<NodeAnswer>(MACHINES_SLOT, `/nodes/${encodeURIComponent(name)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ label })
  }, { codes: LABEL_CODES, passStatus: [404, 409, 422], refusal: (body) => ({ ...body, most: NODE_NAME_MOST }) });

  return monitorNodeOf(answer);
}

/**
 * What each machine's last reading says of the PC, by the node's name, read in one call; a machine not read yet, or
 * whose reading names nothing, is left out.
 */
export async function machineFacts(): Promise<Record<string, MachineFacts>> {
  const facts: Record<string, MachineFacts> = {};

  if (unitAt(MACHINES_SLOT) === null) return facts;

  const page = await unitFetch<Page<MachineAnswer>>(MACHINES_SLOT, "/machines");

  for (const { name, hardware: read } of page.items ?? []) {
    if (read === null || read === undefined) continue;

    facts[name] = {
      host: read.host,
      os: read.os,
      cpu: read.cpu.model,
      threads: read.cpu.threadCount > 0 ? read.cpu.threadCount : null,
      memoryKb: read.memory.totalKb
    };
  }

  return facts;
}
