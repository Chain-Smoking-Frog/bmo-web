import { exactMessageIdOf } from "#shared/message-ids";
import { withoutMark } from "#shared/text-marks";
import { wording } from "#shared/wording";

import { markedOf } from "../../../utils/archive";
import { untilLetGo } from "../../../utils/live-request";
import { liveAgent, ownRoomSupervisor, spokenMessage } from "../../../utils/live-talk";
import { exactMessage } from "../../../utils/receiver";
import { requireWritableRoom } from "../../../utils/room-reach";

// The answer the supervisor's own round gave to a handed turn, said in the talk's voice (docs/web.md, 「Live talk」): one
// message of the room, and only one of the agent the talk is held with.
export default defineEventHandler(async (event): Promise<Response> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireWritableRoom(event, chatId);
  const agent = await liveAgent(chatId, await signedInUser(event), await ownRoomSupervisor(chatId));

  if (agent === null) throw fail(409, wording("room.error.live_unavailable"));

  const body = await readBody<{ messageId?: unknown }>(event);
  const messageId = typeof body?.messageId === "string" ? exactMessageIdOf(body.messageId) : null;

  if (messageId === null) throw fail(400, wording("common.error.bad_action"));

  const message = await exactMessage(chatId, messageId);

  if (message.agentName !== agent.name) throw fail(404, wording("room.error.message_unknown"));

  // A voice note keeps what it said in its transcript.
  return spokenMessage(agent, message.transcript?.trim() || withoutMark(markedOf(message)).words, untilLetGo(event));
});
