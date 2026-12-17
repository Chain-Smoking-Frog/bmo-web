import { useNowSeconds } from "bmo-ui/app/domain/time";

import { runDoing, roundsDoing, runsOfAgent } from "./agent-state";
import { useAgentRuns } from "./agent-runs";
import { roomTitle } from "./agents";
import { useSupervisorRounds } from "./events";
import { restMarkOf, useRest } from "./rest";
import { useRoomList } from "./room-list";

import type { AgentDoing } from "./agent-state";
import type { LogPlace } from "./log";
import type { RunIdentity } from "#shared/run-name";
import type { RoomSummary } from "#shared/types";
import type { Ref } from "vue";

// What each agent of an agents table is doing now (docs/web.md, 「What each agent is doing now」), shared by every
// table that lists an account's agents: a supervisor's rounds as the console's stream tells them, a role agent's runs
// as the role slots hold them, the deployment's rest where it closes the agent's road, and the log a pressed cell
// opens. A table stands one `AgentStateCell` per row from `doingsOf` and one `AgentLogDialog` from `log`.

/** One agent's log opened from its state cell: the run pressed, at its own place. */
export interface OpenedLog {
  name: string;
  place: LogPlace | null;
  run: RunIdentity | null;
}

export interface AgentDoings {
  /** What the agent of this name is doing: its supervisor rounds as one, then each run it carries, earliest first. */
  doingsOf: (name: string) => AgentDoing[];
  /** Whether what the agents are doing has been told at all; until it has, a cell holds a dash. */
  known: Readonly<Ref<boolean>>;
  /** Now in epoch seconds, ticking each second, for how long each run has been at it. */
  now: Readonly<Ref<number>>;
  /** The rest's mark where the deployment's rest closes the agent's road, none otherwise. */
  restOf: (name: string) => string | null;
  /** The rooms, so a log names a chat agent by its room. */
  rooms: Readonly<Ref<RoomSummary[] | null | undefined>>;
  log: Ref<OpenedLog | null>;
  logOpen: Ref<boolean>;
  /** Opens the log of the agent's `at`th run; an agent doing nothing opens nothing. */
  openLog: (name: string, at: number) => void;
}

export function useAgentDoings(): AgentDoings {
  const { t } = useI18n();
  const rounds = useSupervisorRounds();
  const { data: runs } = useAgentRuns();
  const { data: rooms } = useRoomList();
  const { data: rest } = useRest();
  const { now } = useNowSeconds(1_000);

  function doingsOf(name: string): AgentDoing[] {
    const doing = roundsDoing(t, rounds.value?.get(name) ?? [], (chatId) => roomTitle(t, rooms.value ?? [], chatId));

    return [...(doing === null ? [] : [doing]), ...runsOfAgent(runs.value?.runs ?? [], name).map((run) => runDoing(t, run))];
  }

  const known = computed(() => rounds.value !== null || runs.value !== null);
  const log = ref<OpenedLog | null>(null);
  const logOpen = ref(false);

  function openLog(name: string, at: number): void {
    const doing = doingsOf(name)[at];

    if (doing === undefined) return;

    log.value = { name, place: doing.place, run: doing.identity };
    logOpen.value = true;
  }

  return { doingsOf, known, now, restOf: (name) => restMarkOf(t, rest.value, name, now.value), rooms, log, logOpen, openLog };
}
