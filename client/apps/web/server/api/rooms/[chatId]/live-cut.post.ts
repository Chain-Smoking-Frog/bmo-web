import { MAX_SAY_TEXT_LENGTH } from "#shared/config";
import { exactMessageIdOf } from "#shared/message-ids";
import { wording } from "#shared/wording";

import { speakerOf } from "../../../utils/console-rooms";
import { sayHeard } from "../../../utils/live-talk";
import { requireWritableRoom } from "../../../utils/room-reach";

import type { ExactMessageId } from "#shared/types";

// An answer that was broken into is kept only as far as it was heard (docs/web.md, 「Live talk」). A turn the
// receiver no longer holds keeps its answer as it stands.
export default defineEventHandler(async (event): Promise<{ answerId: ExactMessageId | null }> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireWritableRoom(event, chatId);
  const speaker = await speakerOf(await signedInUser(event));
  const body = await readBody<{ messageId?: unknown; text?: unknown }>(event);
  const messageId = typeof body?.messageId === "string" ? exactMessageIdOf(body.messageId) : null;
  const text = typeof body?.text === "string" ? body.text.trim() : null;

  if (messageId === null || text === null) throw fail(400, wording("common.error.bad_action"));
  if (text.length > MAX_SAY_TEXT_LENGTH) throw fail(400, wording("common.error.too_long", { n: MAX_SAY_TEXT_LENGTH.toLocaleString("ko-KR") }));

  try {
    return { answerId: await sayHeard(chatId, messageId, Number(speaker.account), text) };
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;

    console.warn(`room ${chatId}: the live turn ${messageId} is held no longer, so its answer stands whole`);

    return { answerId: null };
  }
});
