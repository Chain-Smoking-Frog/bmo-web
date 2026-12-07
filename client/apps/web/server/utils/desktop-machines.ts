import { proveDesktopMachines, settleDesktopMachine, userNode } from "./account-service";
import { labelNode, listedNodes } from "./hardware";
import { allRecords, codeOf, freshMarks, nodeOfAgent, putRecord, settleMachine } from "./person-node";
import { settleWatch, watchTimes } from "./settle-watch";

import type { ListedNode } from "./hardware";
import type { WatchTimes } from "./settle-watch";

// The PCs the desktop app was paired on (docs/accounts.md, 「Desktop pairing」). The account service names each PC's
// machine and keeps the PC's computer name; once the hub holds the machine and the node service lists it, the machine
// is set in agency as the account's node, as an installed node is, the account's bound machine proven as a sign-in
// proves it, and the node shown by the PC's computer name where nobody renamed it since it was listed.

/** How many labels are tried for one PC: its computer name, then the name with a number after it. */
const LABEL_TRIES = 5;

/** What one pass came to: the PCs set now, and those still waiting on their machine. */
export interface DesktopPass {
  settled: string[];
  waiting: number;
}

/**
 * The node shown by the PC's computer name, where it still shows its machine name: the name itself, or with a number
 * after it where another node reads alike, so the node is never left unnamed for a clash.
 */
async function nameNode(node: ListedNode, computer: string): Promise<void> {
  if (node.label !== node.agentName && node.label !== node.name) return;

  for (let tried = 1; tried <= LABEL_TRIES; tried++) {
    const label = tried === 1 ? computer : `${computer} (${tried})`;

    try {
      await labelNode(node.name, label);

      return;
    } catch (error) {
      if (codeOf(error) !== "label-taken") throw error;
    }
  }
}

/**
 * One pass over the paired PCs: those whose machine the hub holds now are marked attached, and each attached one the
 * node service lists is set in agency as its account's node where agency holds no record of it, the account's bound
 * machine proven, the node named after the PC, and the PC marked settled. A step refused leaves the PC waiting and
 * goes to the log.
 */
export async function settleDesktopMachines(): Promise<DesktopPass> {
  const pending = (await proveDesktopMachines()).items;
  const attached = pending.filter((one) => typeof one.attachedAt === "number");
  const settled: string[] = [];

  if (attached.length > 0) {
    const [nodes, all] = await Promise.all([listedNodes(), allRecords()]);

    for (const pc of attached) {
      const node = nodeOfAgent(nodes, pc.agent);

      if (node === null) continue;

      try {
        if ((await userNode(pc.user)).agent === pc.agent) {
          await settleMachine(pc.user);
        } else if (!all.some((one) => one.owner === pc.user && one.node === node.name)) {
          const marks = freshMarks(pc.user, node.name, all);

          await putRecord(pc.user, node.name, marks);
          all.push({ owner: pc.user, node: node.name, marks });
        }

        if (typeof pc.computer === "string") await nameNode(node, pc.computer);
      } catch (error) {
        console.error(`account ${pc.user}: its paired PC ${pc.agent} could not be set as its node ${node.name}: ${String(error)}`);
        continue;
      }

      await settleDesktopMachine(pc.agent);
      settled.push(pc.agent);
      console.info(`account ${pc.user}: its paired PC ${pc.agent} was set as its node ${node.name}`);
    }
  }

  return { settled, waiting: pending.length - settled.length };
}

/** How the passes are repeated once a PC is paired or the server starts; a test shortens them. */
export const desktopWatch: WatchTimes = watchTimes();

const machines = settleWatch("paired PCs", desktopWatch, async () => (await settleDesktopMachines()).waiting);

/** The running watch, settled once it ends; none where none runs. */
export function desktopRound(): Promise<void> | null {
  return machines.round();
}

/** The paired PCs watched from now on for a while, one watch at a time; a kick while one runs lengthens it. */
export function watchDesktopMachines(): void {
  machines.kick();
}
