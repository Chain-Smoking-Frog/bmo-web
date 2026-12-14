import { HISTORY_SPANS, LIVE_CHART_SECONDS, LIVE_KEEP_SECONDS, measures, seriesKey } from "#shared/hardware";
import { NODE_NAME_MOST } from "#shared/person-machine";
import { wording } from "#shared/wording";

import { unitFetch } from "./units";

import type {
  HistoryBand, HistoryMetric, HistoryRange, HistorySpan, LiveRange, MachineFacts, MachineHardware, MonitorNode, NodeOwnershipChange
} from "#shared/hardware";

// The machines and their hardware as the monitor screen reads them (docs/web.md, 「Monitor screen」), from the node
// service at the address `NODE_ADDRESS` names (its `docs/api.md`, 「Nodes」 and 「Machines」): the node list, a
// machine with its latest reading, its tracking and CPU limit, and its recorded readings, a span of stretches at
// a time. The console reads them and keeps no copy; what it does is put each answer in the shape the screen draws.

const UNIT = "NODE";

// The node service's refusals the screen says in its own words.
const NODE_CODES: Readonly<Record<string, string>> = {
  "not-found": "hardware.error.no_machine",
  "bad-field": "hardware.error.cpu_limit_range"
};

// Its refusals of a node's ownership change.
const OWNERSHIP_CODES: Readonly<Record<string, string>> = {
  "not-found": "hardware.error.no_node",
  "bad-field": "hardware.error.ownership_refused"
};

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
  label: string;
  kind: MachineHardware["kind"];
  tracking: boolean;
  cpuLimit?: number | null;
  readAt?: number | null;
  hardware?: MachineHardware["hardware"];
  failure?: string | null;
}

interface Band {
  min: number;
  max: number;
  mean: number;
}

interface Reading {
  at: number;
  cpu?: { usePct?: Band; celsius?: Band; watts?: Band; mhz?: Band };
  memory?: { usedGb?: Band };
  gpus?: { index: number; usePct?: Band; celsius?: Band; watts?: Band; mhz?: Band; vramUsedGb?: Band }[];
  storage?: { key: string; usedGb?: Band; celsius?: Band }[];
  fans?: { chip: string; label: string; rpm?: Band }[];
}

function path(name: string): string {
  return `/machines/${encodeURIComponent(name)}`;
}

// Every node of the list, page after page, as the node service answers it.
async function nodeAnswers(): Promise<NodeAnswer[]> {
  const nodes: NodeAnswer[] = [];
  let after: string | null = null;

  for (;;) {
    const query: string = after === null ? "" : `?after=${encodeURIComponent(after)}`;
    const page: Page<NodeAnswer> = await unitFetch<Page<NodeAnswer>>(UNIT, `/nodes${query}`);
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

/** A node's ownership and account set; a shared node is sent no account, which it takes none of. */
export async function changeNodeOwnership(name: string, change: NodeOwnershipChange): Promise<MonitorNode> {
  const body = { ownership: change.ownership, account: change.ownership === "shared" ? null : change.account };
  const answer = await unitFetch<NodeAnswer>(UNIT, `/nodes/${encodeURIComponent(name)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  }, { codes: OWNERSHIP_CODES, passStatus: [404, 422] });

  return monitorNodeOf(answer);
}

/** A node shown by another label from now on; refused `label-taken` where another node reads alike with it. */
export async function labelNode(name: string, label: string): Promise<MonitorNode> {
  const answer = await unitFetch<NodeAnswer>(UNIT, `/nodes/${encodeURIComponent(name)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ label })
  }, { codes: LABEL_CODES, passStatus: [404, 409, 422], refusal: (body) => ({ ...body, most: NODE_NAME_MOST }) });

  return monitorNodeOf(answer);
}

/** A node taken off the list; with `leave`, a hub node's agent is first sent a leave through its hub, so it uninstalls
 * itself and departs rather than coming back on the next pass (the node service's `docs/nodes.md`). */
export async function removeNode(name: string, leave: boolean): Promise<void> {
  await unitFetch<null>(UNIT, `/nodes/${encodeURIComponent(name)}${leave ? "?leave=true" : ""}`, { method: "DELETE" }, {
    passStatus: [409],
    codes: { conflict: "hardware.error.node_leave_refused" }
  });
}

function machineOf(answer: MachineAnswer, now: number = Date.now()): MachineHardware {
  return {
    name: answer.name,
    label: answer.label,
    kind: answer.kind,
    hardware: answer.hardware ?? null,
    failure: answer.failure ?? null,
    readAt: Math.floor((answer.readAt ?? now) / 1000),
    tracking: answer.tracking,
    cpuLimit: answer.cpuLimit ?? null
  };
}

/** One machine with its latest reading, read live where the recorder holds nothing fresh of it. */
export async function machineHardware(name: string): Promise<MachineHardware> {
  return machineOf(await unitFetch<MachineAnswer>(UNIT, path(name), undefined, { codes: NODE_CODES }));
}

/** Every machine's latest recorded reading, in the node service's order, read in one call and probing none. */
export async function machineReadings(): Promise<MachineHardware[]> {
  const page = await unitFetch<Page<MachineAnswer>>(UNIT, "/machines");

  return (page.items ?? []).map((answer) => machineOf(answer));
}

/**
 * What each machine's last reading says of the PC, by the node's name, read in one call; a machine not read yet, or
 * whose reading names nothing, is left out.
 */
export async function machineFacts(): Promise<Record<string, MachineFacts>> {
  const facts: Record<string, MachineFacts> = {};

  for (const machine of await machineReadings()) {
    const read = machine.hardware;

    if (read === null) continue;

    facts[machine.name] = {
      host: read.host,
      os: read.os,
      cpu: read.cpu.model,
      threads: read.cpu.threadCount > 0 ? read.cpu.threadCount : null,
      memoryKb: read.memory.totalKb
    };
  }

  return facts;
}

/** A machine's live tracking or CPU limit changed, as the service now holds it. */
export async function changeMachine(name: string, change: { tracking?: boolean; cpuLimit?: number | null }): Promise<MachineHardware> {
  return machineOf(
    await unitFetch<MachineAnswer>(
      UNIT,
      path(name),
      { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change) },
      { codes: NODE_CODES, carryReason: [422] }
    )
  );
}

// Each figure of one reading under the series name the screen draws it by.
function bandsOf(reading: Reading): [string, Band][] {
  const found: [string, Band][] = [];
  const put = (device: string, metric: HistoryMetric, band: Band | undefined): void => {
    if (band !== undefined) found.push([seriesKey(device, metric), band]);
  };

  put("cpu", "use", reading.cpu?.usePct);
  put("cpu", "temp", reading.cpu?.celsius);
  put("cpu", "watts", reading.cpu?.watts);
  put("cpu", "mhz", reading.cpu?.mhz);
  put("memory", "gb", reading.memory?.usedGb);

  for (const gpu of reading.gpus ?? []) {
    put(`gpu${gpu.index}`, "use", gpu.usePct);
    put(`gpu${gpu.index}`, "temp", gpu.celsius);
    put(`gpu${gpu.index}`, "watts", gpu.watts);
    put(`gpu${gpu.index}`, "mhz", gpu.mhz);
    put(`gpu${gpu.index}:vram`, "gb", gpu.vramUsedGb);
  }

  for (const device of reading.storage ?? []) {
    put(`storage:${device.key}`, "gb", device.usedGb);
    put(`storage:${device.key}`, "temp", device.celsius);
  }

  for (const fan of reading.fans ?? []) put(`fan:${fan.chip}:${fan.label}`, "rpm", fan.rpm);

  return found;
}

async function readings(name: string, spanMs: number, afterMs: number, limit: number): Promise<Reading[]> {
  const query = new URLSearchParams({ spanMs: String(spanMs), after: String(afterMs), limit: String(limit) });
  const page = await unitFetch<Page<Reading>>(UNIT, `${path(name)}/readings?${query}`, undefined, { codes: NODE_CODES });

  return page.items ?? [];
}

/** A machine's live readings since an instant, in seconds, no further back than the live record reaches, or over the
 * last chart minute of the console's own clock where none is named; only the figures measuring what `metrics` lists
 * where it lists any; and that clock as it answered. */
export async function machineLive(name: string, since: number | null, metrics: readonly string[], now: number = Date.now()): Promise<LiveRange> {
  const nowSeconds = Math.floor(now / 1000);
  const reach = nowSeconds - LIVE_KEEP_SECONDS;
  const from = Math.max(reach, since === null ? nowSeconds - LIVE_CHART_SECONDS : Math.floor(since));
  const read = await readings(name, 1_000, from * 1000, LIVE_KEEP_SECONDS + 1);
  const at = read.map((reading) => Math.floor(reading.at / 1000));
  const series: Record<string, (number | null)[]> = {};

  read.forEach((reading, index) => {
    for (const [key, band] of bandsOf(reading)) {
      if (metrics.length > 0 && !measures(key, metrics)) continue;

      (series[key] ??= Array.from({ length: read.length }, () => null))[index] = band.mean;
    }
  });

  return { at, series, now: nowSeconds };
}

/** One span of a machine's record, ending now, gathered into the span's points. */
export async function machineHistory(name: string, span: HistorySpan, now: number = Date.now()): Promise<HistoryRange> {
  const { seconds, pointSeconds } = HISTORY_SPANS[span];
  const end = Math.floor(now / 1000);
  const start = Math.floor((end - seconds) / pointSeconds) * pointSeconds;
  const at: number[] = [];

  for (let one = start; one < end; one += pointSeconds) at.push(one);

  const read = await readings(name, pointSeconds * 1000, start * 1000 - 1, at.length + 1);
  const series: Record<string, HistoryBand> = {};

  for (const reading of read) {
    const index = Math.floor((Math.floor(reading.at / 1000) - start) / pointSeconds);

    if (index < 0 || index >= at.length) continue;

    for (const [key, band] of bandsOf(reading)) {
      const kept = (series[key] ??= { min: at.map(() => null), max: at.map(() => null), mean: at.map(() => null) });

      kept.min[index] = band.min;
      kept.max[index] = band.max;
      kept.mean[index] = band.mean;
    }
  }

  return { at, pointSeconds, series };
}

/** The machine a road names, refused where it names none. */
export function machineNamed(raw: string | undefined): string {
  const name = raw ?? "";

  if (name === "") throw fail(400, wording("hardware.error.no_machine"));

  return name;
}
