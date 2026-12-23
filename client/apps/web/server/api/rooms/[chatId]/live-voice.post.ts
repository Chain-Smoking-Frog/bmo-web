import { LIVE_VOICE_PHASES } from "#shared/live-talk";
import { wording } from "#shared/wording";

import { talkHeld } from "../../../utils/live-socket";
import { requireReadableRoom } from "../../../utils/room-reach";

import type { LiveVoicePhase } from "#shared/live-talk";

// What this device sounds of a live talk's line, handed to the account's open tabs while it holds the talk
// (docs/web.md, 「Live talk」).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);
  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const { briefingId, phase } = Object(await readBody(event)) as { briefingId?: unknown; phase?: unknown };

  if (!Number.isSafeInteger(briefingId) || !LIVE_VOICE_PHASES.includes(phase as LiveVoicePhase)) throw fail(400, wording("common.error.bad_action"));

  if (signed.id !== null && talkHeld(chatId, String(signed.id))) {
    publishConsoleEvent("live-voice", { account: signed.id, chatId, briefingId, phase });
  }

  // Answered 204.
  return null;
});
