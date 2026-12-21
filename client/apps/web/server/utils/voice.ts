import { exactMessageIdOf } from "#shared/message-ids";
import { briefingStateOf } from "#shared/voice-briefings";
import { wording } from "#shared/wording";

import { unitAt, unitBytes, unitFetch } from "./units";

import type { ExactMessageId, HearingCorrection, VoiceBriefing } from "#shared/types";

// The voice engine as the console reads it: its briefings (the voice engine's `docs/boundary-api.md`, 「Briefings」;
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

// The engine's refusals of a hearing correction, said in the pack's sentences.
const CORRECTION_CODES: Readonly<Record<string, string>> = { "bad-request": "hearing.error.bad_request" };

// The most corrections the engine answers in one page.
const CORRECTION_PAGE = 1000;

/** Every hearing correction the engine keeps, in the order of the misheard words. */
export async function hearingCorrections(): Promise<HearingCorrection[]> {
  const rows: HearingCorrection[] = [];

  for (let after: string | null = null; ; ) {
    const query = new URLSearchParams({ limit: String(CORRECTION_PAGE), ...(after === null ? {} : { after }) });
    const page: { items: HearingCorrection[]; more: boolean } = await unitFetch(UNIT, `/hearing-corrections?${query}`);

    rows.push(...page.items.map(({ heard, meant, hitCount }) => ({ heard, meant, hitCount })));

    if (!page.more || page.items.length === 0) return rows;

    after = page.items.at(-1)!.heard;
  }
}

/** A misheard word's correction written, its row made where it has none. */
export async function setHearingCorrection(heard: string, meant: string): Promise<void> {
  await unitFetch(
    UNIT,
    `/hearing-corrections/${encodeURIComponent(heard)}`,
    { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ meant }) },
    { codes: CORRECTION_CODES }
  );
}

/** A misheard word's correction taken away; one already gone is no failure. */
export async function dropHearingCorrection(heard: string): Promise<void> {
  try {
    await unitFetch(UNIT, `/hearing-corrections/${encodeURIComponent(heard)}`, { method: "DELETE" }, { codes: CORRECTION_CODES });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
  }
}

/** The misheard words a request names; a dot segment would resolve the engine's path to another route. */
export function heardOf(heard: unknown): string {
  if (typeof heard !== "string" || heard.trim() === "" || heard.trim() === "." || heard.trim() === "..") throw fail(400, wording("hearing.error.bad_request"));

  return heard.trim();
}
