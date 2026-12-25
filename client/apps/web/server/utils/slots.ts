import { consoleKey } from "./console-key";

import type { UnitAddress } from "./units";
import type { Attached, AttachedRoad } from "#shared/attached";
import type { components } from "@web/server-client";

// Whatever fills a slot the console asks (docs/boundary.md, 「Settings」): the attached service that states it, called
// under the console's key, as the attachments the console last read say. An empty slot is no unit.

type Attachment = components["schemas"]["Attachment"];

/** The slot of the engine that speaks and hears. */
export const SPEECH_SLOT = "receiver/speech";

/** The slot of the service that keeps the machines. */
export const MACHINES_SLOT = "agency/machines";

/** The slot of a chat road, filled with the road's key. */
export const ROAD_SLOT = "receiver/road";

// The sentences of a road's service the screens read, told apart by their keys' head, which the screens go without.
const ROAD_WORDS = "messengers.message.";

let kept: readonly Attachment[] = [];

/** Stands the attachments as the account service last listed them. */
export function keepAttachments(attachments: readonly Attachment[]): void {
  kept = attachments;
}

export function slotAt(slot: string, environment: Record<string, string | undefined> = process.env): UnitAddress | null {
  const filler = kept.find((one) => one.fills?.some((fill) => fill.slot === slot));

  return filler === undefined ? null : { address: filler.address.replace(/\/+$/, ""), token: consoleKey(environment) };
}

/** What the screens read of the services that fill the console's slots. */
export function attachedSlots(): Attached {
  const roads: Record<string, AttachedRoad> = {};

  for (const one of kept) {
    for (const fill of one.fills ?? []) {
      const key = fill.slot === ROAD_SLOT ? (fill.settings as Record<string, unknown> | undefined)?.key : undefined;

      if (typeof key !== "string") continue;

      const words = Object.entries(one.words ?? {}).flatMap(([word, said]) => (word.startsWith(ROAD_WORDS) ? [[word.slice(ROAD_WORDS.length), said] as const] : []));

      roads[key] = { name: one.name, words: Object.fromEntries(words) };
    }
  }

  return { speech: slotAt(SPEECH_SLOT) !== null, roads };
}
