import { wording } from "#shared/wording";

import { SPEECH_SLOT } from "./slots";
import { unitAt, unitBytes } from "./units";

// The speech engine as the console reads it, whatever fills `receiver/speech` (its `docs/boundary-api.md`,
// 「Briefings」; docs/web.md, the player): a briefing's sound. With the slot empty the console plays nothing.

// The keys whose integers name a receiver message in the engine's briefings, read as exact ids: the line a briefing
// speaks and the voice message an old one went out as.
export const BRIEFING_MESSAGE_IDS: ReadonlySet<string> = new Set(["messageId", "voiceMessageId"]);

/** Whether anything fills the speech slot. */
export function voiceNamed(): boolean {
  return unitAt(SPEECH_SLOT) !== null;
}

/** A briefing's sound handed on whole, the stretch a player asked for among it. */
export async function briefingSound(id: number, range: string | undefined): Promise<Response> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  return await unitBytes(SPEECH_SLOT, `/briefings/${id}/sound`, {
    headers: range === undefined ? {} : { range },
    codes: { "not-found": "briefing.error.not_found" }
  });
}
