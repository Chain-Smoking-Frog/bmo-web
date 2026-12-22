import { MICROPHONE_SETTINGS } from "#shared/live-talk";
import { wording } from "#shared/wording";

import { speakerOf } from "../../../utils/console-rooms";
import { untilLetGo } from "../../../utils/live-request";
import { answeredTurn, askLiveTurn, liveAgent, ownRoomSupervisor } from "../../../utils/live-talk";
import { forgetRoomList, RECEIVER_CODES } from "../../../utils/receiver";
import { requireWritableRoom } from "../../../utils/room-reach";
import { spoolForm, streamedForm } from "../../../utils/streamed-forms";

// The most characters a turn's text field holds: the microphone's settings are the longest of them.
const FIELD_CHARS = 512;

// The browser's words on its microphone, held to the keys a turn says and to one line of the log.
function microphoneLine(said: string): string {
  try {
    const read = Object(JSON.parse(said)) as Record<string, unknown>;

    return JSON.stringify(Object.fromEntries(["label", ...MICROPHONE_SETTINGS].map((name) => [name, read[name]])));
  } catch {
    return JSON.stringify(said);
  }
}

// One turn of a live talk: the recording of what was said goes to the receiver under the signed-in account, and the
// answer comes back as lines of words and sound (docs/web.md, 「Live talk」).
export default defineEventHandler(async (event): Promise<Response> => {
  const startedAt = Date.now();

  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireWritableRoom(event, chatId);
  const signed = await signedInUser(event);
  const speaker = await speakerOf(signed);
  // Refused before the recording goes: the receiver would keep it and hand it on.
  const agent = await liveAgent(chatId, signed, await ownRoomSupervisor(chatId));

  if (agent === null) throw fail(409, wording("room.error.live_unavailable"));

  const form = await spoolForm(event, "file", FIELD_CHARS);
  const aborted = untilLetGo(event);

  try {
    const file = form.files[0];
    const since = form.fields.get("since") ?? "";
    const language = form.fields.get("language") ?? "";

    if (file === undefined || file.size === 0) throw fail(400, wording("room.error.no_voice"));
    if (!/^\d{1,32}$/.test(since) || !/^(?:[a-z]{2,3})?$/.test(language)) throw fail(400, wording("common.error.bad_action"));

    const microphone = form.fields.get("microphone");

    // Logged for the operator alone, so a turn's sound can be told from what the device did to it.
    if (microphone !== undefined) console.info(`room ${chatId}: a live turn's microphone: ${microphoneLine(microphone)}`);

    const fields: [string, string][] = [["account", speaker.account], ["name", speaker.name], ["since", since]];

    if (language !== "") fields.push(["language", language]);
    if (agent.hearing !== null) fields.push(["hearing", String(agent.hearing)]);
    // Words said over the agent's answer: a recording of nothing but these is no turn.
    if (form.fields.get("over") === "1") fields.push(["passing", wording("room.message.live_agreements")]);

    const recording = file.type.startsWith("audio/") ? file : { ...file, type: "audio/wav" };
    // The receiver reads the whole form before it answers, so the scratch file is dropped once it has.
    const answer = await askLiveTurn(chatId, streamedForm(fields, [recording], "file"), aborted.signal, { ...RECEIVER_CODES, "not-own-room": "room.error.live_unavailable" });

    forgetRoomList();

    return answeredTurn({ chatId, speaker: agent, startedAt }, answer, aborted);
  } finally {
    await form.drop();
  }
});
