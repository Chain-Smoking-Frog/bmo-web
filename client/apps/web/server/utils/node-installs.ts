import { joinURL } from "ufo";

import { makeNodeInstall, nodeInstallState, proveNodeInstalls, settleNodeInstall } from "./account-service";
import { listedNodes } from "./hardware";
import { allRecords, codeOf, freshMarks, nodeOfAgent, putRecord } from "./person-node";

import type { ProfileCaller } from "./account-service";
import type { NodeInstall, NodeInstallState } from "@web/server-client";
import type { H3Event } from "h3";

// A node added by an install code (docs/accounts.md, 「A node added by an install code」). The account service names
// the machine and keeps the code; the line the person runs fetches its script through this console, and once the hub
// holds the machine and the node service lists it, the machine is set in agency as the account's node with the marks
// a fresh record takes, and the install is marked settled.

/** An install as a screen reads it: waiting for its machine, its machine set as the account's node, or closed. */
export type InstallStage = "waiting" | "settled" | "closed";

/** One install of the account with the stage it stands at. */
export interface InstallView {
  agent: string;
  closesAt: number;
  stage: InstallStage;
}

/**
 * The console's public address an install line fetches its script under: the configured one, else the address the
 * request came to with the app's base.
 */
export function consoleOf(event: H3Event): string {
  const configured = String(useRuntimeConfig(event).public.consoleAddress ?? "").trim();
  const base = configured !== "" ? configured : joinURL(getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin, useRuntimeConfig(event).app.baseURL);

  return base.replace(/\/+$/, "");
}

/** A node install made for the account, its lines fetching the script from the console `event` came to. */
export async function makeInstall(user: string, caller: ProfileCaller, event: H3Event): Promise<NodeInstall> {
  return await makeNodeInstall(user, consoleOf(event), caller);
}

/** What the installs come to after one pass: those set now, and those still waiting on their machine. */
export interface SettlePass {
  settled: string[];
  waiting: number;
}

/**
 * One pass over the installs: those whose machine the hub holds now are marked attached, and each attached one the
 * node service lists is set in agency as its account's node, where agency holds no record of that node for the
 * account, and marked settled. One agency refuses stays waiting and goes to the log.
 */
export async function settleInstalls(): Promise<SettlePass> {
  const pending = (await proveNodeInstalls()).items;
  const attached = pending.filter((one) => typeof one.attachedAt === "number");
  const settled: string[] = [];

  if (attached.length > 0) {
    const [nodes, all] = await Promise.all([listedNodes(), allRecords()]);

    for (const install of attached) {
      const node = nodeOfAgent(nodes, install.agent);

      if (node === null) continue;

      if (!all.some((one) => one.owner === install.user && one.node === node.name)) {
        const marks = freshMarks(install.user, node.name, all);

        try {
          await putRecord(install.user, node.name, marks);
        } catch (error) {
          if (codeOf(error) !== "not-a-hub-node") {
            console.error(`account ${install.user}: agency did not set its installed node ${node.name}: ${String(error)}`);
          }
          continue;
        }
        all.push({ owner: install.user, node: node.name, marks });
      }

      await settleNodeInstall(install.agent);
      settled.push(install.agent);
      console.info(`account ${install.user}: its installed machine ${install.agent} was set as its node ${node.name}`);
    }
  }

  return { settled, waiting: pending.length - settled.length };
}

/**
 * How the passes are repeated once a script is fetched or the server starts: every `everyMs` while installs wait, for
 * at most `forMs` after the last kick, the time read off `now` and each interval waited out by `wait`. A test
 * shortens them.
 */
export const installWatch = {
  everyMs: 5_000,
  forMs: 20 * 60_000,
  now: (): number => Date.now(),
  wait: async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))
};

let watching: Promise<void> | null = null;
let watchUntil = 0;

/** The running watch, settled once it ends; none where none runs. */
export function installRound(): Promise<void> | null {
  return watching;
}

async function watch(): Promise<void> {
  while (installWatch.now() < watchUntil) {
    try {
      if ((await settleInstalls()).waiting === 0) return;
    } catch (error) {
      console.warn(`node installs: a pass could not be made: ${String(error)}`);
    }
    await installWatch.wait(installWatch.everyMs);
  }
}

/** The installs watched from now on for a while, one watch at a time; a kick while one runs lengthens it. */
export function watchInstalls(): void {
  watchUntil = installWatch.now() + installWatch.forMs;

  if (watching !== null) return;

  watching = watch().finally(() => {
    watching = null;
  });
}

/** One install of the account as a screen reads it, after a pass that settles what can be settled now. */
export async function installView(user: string, agent: string, caller: ProfileCaller): Promise<InstallView> {
  await settleInstalls().catch((error: unknown) => console.warn(`node installs: a pass could not be made: ${String(error)}`));

  return viewOf(await nodeInstallState(user, agent, caller));
}

function viewOf(state: NodeInstallState): InstallView {
  const stage: InstallStage =
    typeof state.settledAt === "number" ? "settled" : typeof state.attachedAt === "number" || state.closesAt > Date.now() ? "waiting" : "closed";

  return { agent: state.agent, closesAt: state.closesAt, stage };
}
