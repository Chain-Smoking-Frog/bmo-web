import { exactMessageIdOf } from "#shared/message-ids";
import { briefingStateOf } from "#shared/voice-briefings";
import { wording } from "#shared/wording";

import { unitAt, unitBytes, unitFetch } from "./units";

import type { ExactMessageId, VoiceBriefing, VoicePrint } from "#shared/types";

// The voice engine's briefings as the console reads them (the voice engine's `docs/boundary-api.md`, 「Briefings」;
// docs/web.md, the voice briefing chip and the player): a line's summary and its full reading, one briefing waited on,
// and its sound. The engine's address stands in the console's environment as `VOICE_ADDRESS`, and it is called
// under the console's key or, where that is refused, the token `VOICE_TOKEN` names; a console that names none reads no briefing and plays nothing.

const UNIT = "VOICE";

// How many of a room's briefings one read takes, the newest first, which reaches every line a page shows.
const ROOM_BRIEFINGS = 200;

// The keys whose integers name a receiver message in the engine's briefings, read as exact ids: the line a briefing
// speaks and the voice message an old one went out as.
export const BRIEFING_MESSAGE_IDS: ReadonlySet<string> = new Set(["messageId", "voiceMessageId"]);

interface EngineBriefing {
  id: number | string;
  chatId: number;
  messageId: ExactMessageId | number | null;
  kind: string;
  title: string | null;
  state: string;
  durationMs: number | null;
  plays: boolean;
  voiceMessageId: ExactMessageId | number | null;
  synthesisId: number | string | null;
  startedAt: number;
  soundAt?: number | null;
  finishedAt: number | null;
}

/** Whether the console names a voice engine. */
export function voiceNamed(): boolean {
  return unitAt(UNIT) !== null;
}

/** One briefing in the screens' words. */
export function voiceBriefingOf(row: EngineBriefing): VoiceBriefing {
  return {
    id: Number(row.id),
    chatId: Number(row.chatId),
    messageId: exactMessageIdOf(row.messageId),
    kind: row.kind === "full" ? "full" : "summary",
    title: row.title ?? null,
    state: briefingStateOf(row.state),
    durationMs: row.durationMs ?? null,
    plays: row.plays !== false,
    voiceMessageId: exactMessageIdOf(row.voiceMessageId),
    spoken: row.synthesisId !== null && row.synthesisId !== undefined,
    soundAt: row.soundAt ?? null,
    finishedAt: row.finishedAt ?? null
  };
}

/** A room's briefings, the newest first; none where the console names no engine or the engine does not answer. */
export async function roomBriefings(chatId: number): Promise<VoiceBriefing[]> {
  if (!voiceNamed()) return [];

  try {
    const page = await unitFetch<{ items?: EngineBriefing[] }>(UNIT, `/briefings?chatId=${chatId}&limit=${ROOM_BRIEFINGS}`, undefined, { exactIds: BRIEFING_MESSAGE_IDS });

    return (page?.items ?? []).map(voiceBriefingOf);
  } catch {
    return [];
  }
}

/** One briefing, as a chip waits on it. */
export async function readBriefing(id: number): Promise<VoiceBriefing> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  return voiceBriefingOf(await unitFetch<EngineBriefing>(UNIT, `/briefings/${id}`, undefined, { codes: { "not-found": "briefing.error.not_found" }, exactIds: BRIEFING_MESSAGE_IDS }));
}

/** A briefing's sound handed on whole, the stretch a player asked for among it. */
export async function briefingSound(id: number, range: string | undefined): Promise<Response> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  return await unitBytes(UNIT, `/briefings/${id}/sound`, {
    headers: range === undefined ? {} : { range },
    codes: { "not-found": "briefing.error.not_found" }
  });
}

// The engine's keeping of a voice print (its `docs/boundary-api.md`, 「Voice prints」): the engine knows a person by an
// opaque key alone, which the console sets to the signed-in account's number and to nothing a request carries, so one
// account can neither register nor read nor delete another's.
const PRINT_CODES = { "bad-request": "voiceprint.error.bad_recording", failed: "voiceprint.error.unavailable" } as const;

interface EnginePrint {
  seconds: number;
  consentedAt: number;
}

function printOf(row: EnginePrint | null): VoicePrint {
  return row === null ? { registered: false, seconds: null, consentedAt: null } : { registered: true, seconds: row.seconds, consentedAt: row.consentedAt };
}

/** The key an account's print is kept under: its number, refused where the session names no account. */
export function printKeyOf(signed: { id: number | null }): string {
  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  return String(signed.id);
}

/** Whether the account has a print, and when it consented; nothing registered where the engine holds none. */
export async function readVoicePrint(key: string): Promise<VoicePrint> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  try {
    return printOf(await unitFetch<EnginePrint>(UNIT, `/voiceprints/${encodeURIComponent(key)}`, undefined, { passStatus: [404], codes: PRINT_CODES }));
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return printOf(null);

    throw error;
  }
}

/** The recording kept as the account's print, under the consent text's version it was shown. */
export async function saveVoicePrint(key: string, wav: Uint8Array<ArrayBuffer>, consent: string): Promise<VoicePrint> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  return printOf(
    await unitFetch<EnginePrint>(UNIT, `/voiceprints/${encodeURIComponent(key)}?consent=${encodeURIComponent(consent)}`, { method: "PUT", headers: { "content-type": "audio/wav" }, body: new Blob([wav], { type: "audio/wav" }) }, { codes: PRINT_CODES })
  );
}

/** The account's print deleted; deleting where there is none is no failure. */
export async function dropVoicePrint(key: string): Promise<VoicePrint> {
  if (!voiceNamed()) throw fail(503, wording("briefing.error.no_engine"));

  try {
    await unitFetch<null>(UNIT, `/voiceprints/${encodeURIComponent(key)}`, { method: "DELETE" }, { passStatus: [404], codes: PRINT_CODES });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
  }

  return printOf(null);
}
