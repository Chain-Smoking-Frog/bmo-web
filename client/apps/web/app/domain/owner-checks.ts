import { POLL_INTERVAL_MS } from "#shared/config";
import { useLiveRefresh } from "./events";
import { sameKept } from "./same-kept";

import type { OwnerCheck } from "#shared/types";

/** The checks left to the reader on items whose work is done (docs/web.md, 「The side panel」), read once for every
 * place that shows or counts them. */
export interface OwnerChecks {
  checks: ComputedRef<OwnerCheck[]>;
  // Marks one done: it leaves at once, and stays gone however the next read comes back while the change lands.
  done: (id: number) => Promise<void>;
  // Marks the ones named done in one request, answering how many the server took off.
  doneAll: (ids: number[]) => Promise<number>;
}

interface ChecksState {
  all: Ref<OwnerCheck[]>;
  marked: Ref<number[]>;
}

let state: ChecksState | null = null;
let reading: Promise<void> | null = null;

export function useOwnerChecks(): OwnerChecks {
  const held = hold();

  // Each caller listens for itself, and the reading it asks for is shared, as the questions' is.
  useLiveRefresh(() => void reload(), { on: ["todo"], everyMs: POLL_INTERVAL_MS });

  return {
    checks: computed(() => held.all.value.filter((check) => !held.marked.value.includes(check.id))),
    done: async (id) => {
      await $fetch("/api/todos", { method: "POST", body: { action: "checked", id } });

      mark([id]);
    },
    doneAll: async (ids) => {
      const { cleared } = await $fetch<{ cleared: number }>("/api/todos/checks", { method: "POST", body: { ids } });

      mark(ids);

      return cleared;
    }
  };
}

function mark(ids: number[]): void {
  const held = hold();

  held.marked.value = [...new Set([...held.marked.value, ...ids])];
}

async function reload(): Promise<void> {
  reading ??= read().finally(() => {
    reading = null;
  });

  return reading;
}

async function read(): Promise<void> {
  const held = hold();

  try {
    const listed = await $fetch<OwnerCheck[]>("/api/todos/checks");

    held.all.value = sameKept(held.all.value, listed);
    // A check marked done that a read no longer lists has left for good, so it is no longer held off.
    held.marked.value = held.marked.value.filter((id) => listed.some((check) => check.id === id));
  } catch {
    // A read that failed says nothing: the next word from the bot asks again, and the screen keeps the last list.
  }
}

// The one state, made on the first screen that asks for it and kept for the rest.
function hold(): ChecksState {
  if (state !== null) return state;

  const made: ChecksState = { all: ref<OwnerCheck[]>([]), marked: ref<number[]>([]) };

  state = made;

  if (import.meta.client) void reload();

  return made;
}
