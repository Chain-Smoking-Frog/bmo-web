import { agencyRoute } from "./agency";

import type { QueueReason, QueueStandingView } from "#shared/types";

interface HeldReason {
  subject?: string;
  code?: string;
  source?: string;
  since?: number;
}

/**
 * Why each waiting item and each free agent does not start, as the agency's queue standing kept it at its last
 * look (the agency's `docs/api.md`, 「queue」). Only the code is read: the agency's own sentence is English of
 * its own, and the words a person sees are this console's pack's (`#shared/queue-standing`). Where the agency
 * answers nothing, or does not answer, the maps stand empty, which is what a queue with no reason to give looks
 * like. Both the board that puts a reason on a row and the search that reaches the words on it read it here.
 */
export async function readQueueStanding(): Promise<QueueStandingView> {
  const answer = await agencyRoute<{ readAt?: number | null; reasons?: HeldReason[] }>("GET", "/queue/standing").catch(() => null);
  const items: Record<number, QueueReason> = {};
  const agents: Record<string, QueueReason> = {};

  for (const held of answer?.reasons ?? []) {
    const subject = held.subject ?? "";
    const code = held.code ?? "";
    if (code === "") continue;

    const reason: QueueReason = { code, source: held.source ?? "system", since: held.since ?? 0 };
    const item = subject.match(/^item:(\d+)$/);

    if (item !== null) items[Number(item[1])] = reason;
    else if (subject.startsWith("agent:")) agents[subject.slice("agent:".length)] = reason;
  }

  return { readAt: answer?.readAt ?? null, items, agents };
}
