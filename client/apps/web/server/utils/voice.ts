import { wording } from "#shared/wording";

import { unitAt, unitBytes, unitFetch } from "./units";

import type { HearingCorrection } from "#shared/types";

// The voice engine as the console reads it: a briefing's sound (its `docs/boundary-api.md`, 「Briefings」; docs/web.md,
// the player) and the hearing corrections. The engine's address stands in the console's environment as
// `VOICE_ADDRESS`, and it is called under the console's key or, where that is refused, the token `VOICE_TOKEN` names;
// a console that names none plays nothing.

const UNIT = "VOICE";

// The keys whose integers name a receiver message in the engine's briefings, read as exact ids: the line a briefing
// speaks and the voice message an old one went out as.
export const BRIEFING_MESSAGE_IDS: ReadonlySet<string> = new Set(["messageId", "voiceMessageId"]);

/** Whether the console names a voice engine. */
export function voiceNamed(): boolean {
  return unitAt(UNIT) !== null;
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
