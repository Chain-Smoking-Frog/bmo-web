import { POLL_INTERVAL_MS } from "#shared/config";
import { useLiveRefresh } from "./events";
import { sameKept } from "./same-kept";

import type { HeldItem } from "#shared/types";

/** The held items, each with why it is held and what its hold waits for (docs/web.md, 「The side panel」), read once
 * for every place that shows or counts them. */
export interface HeldItems {
  held: ComputedRef<HeldItem[]>;
}

let state: Ref<HeldItem[]> | null = null;
let reading: Promise<void> | null = null;

export function useHeldItems(): HeldItems {
  const held = hold();

  // Each caller listens for itself, and the reading it asks for is shared, as the checks' is.
  useLiveRefresh(() => void reload(), { on: ["todo"], everyMs: POLL_INTERVAL_MS });

  return { held: computed(() => held.value) };
}

/** Whether every moment an item's hold waits for has ended, so nothing it waits for is still to come: the item can go
 * on, or wants a new decision. A hold naming no moment never ends this way. */
export function waitEnded(item: HeldItem): boolean {
  return item.waits.length > 0 && item.waits.every((wait) => wait.outcome !== null);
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
    held.value = sameKept(held.value, await $fetch<HeldItem[]>("/api/todos/held"));
  } catch {
    // A read that failed says nothing: the next word from the bot asks again, and the screen keeps the last list.
  }
}

// The one state, made on the first screen that asks for it and kept for the rest.
function hold(): Ref<HeldItem[]> {
  if (state !== null) return state;

  const made = ref<HeldItem[]>([]);

  state = made;

  if (import.meta.client) void reload();

  return made;
}
