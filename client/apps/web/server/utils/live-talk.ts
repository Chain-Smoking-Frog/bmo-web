import { createParser } from "eventsource-parser";

import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { exactJson } from "./exact-json";
import { supervisorOwner } from "./agent-ownership";
import { agencyRoute } from "./agency";
import { accountRooms } from "./console-rooms";
import { fail } from "./fail";
import { receiverCall, receiver, receiverRoute } from "./receiver";
import { roadFetch } from "./road";
import { privacyIn } from "./room-privacy";
import { unitAt, unitHeaders } from "./units";

import type { LiveTalkLine, LiveTurnEnd } from "#shared/live-talk";
import type { ExactMessageId } from "#shared/types";
import type { SignedIn } from "./accounts";
import type { ReceiverRoom } from "./receiver";
import type { SpooledFile } from "./streamed-forms";

// A live talk as the console's server carries it (docs/web.md, 「Live talk」): who answers it in a room, and one
// answer's words from the receiver joined with their sound from the voice engine, sentence by sentence.

const ANSWER_IDS: ReadonlySet<string> = new Set(["messageId", "answerId"]);

/** What an answer is said in: the agent's voice, or the registered service chosen over it, called for the account. */
export interface AnswerVoice {
  voice: string;
  speech: number | null;
  account: number;
}

/** The waits after which a talk takes the speaker to be done, in milliseconds. */
export interface LiveWaits {
  silenceMs: number;
  patienceMs: number;
}

/** The agent a live talk in a room is held with, what it speaks in and what hears it. */
export interface LiveAgent extends AnswerVoice {
  name: string;
  // The registered service that hears the talk; null for the voice engine's own.
  hearing: number | null;
  waits: LiveWaits | null;
  // Whether it answers alone, with no model answering first.
  alone: boolean;
}

interface LiveRow {
  name: string;
  ownerAccount?: unknown;
  voice?: unknown;
  liveOn?: unknown;
  liveModel?: unknown;
  liveHearing?: unknown;
  liveVoice?: unknown;
  liveSilenceMs?: unknown;
  livePatienceMs?: unknown;
}

const named = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const numbered = (value: unknown): number | null => (typeof value === "number" ? value : null);

/**
 * Who the signed-in person talks with live in a room, by the receiver's own rule: the supervisor whose own room it
 * is, `ownSupervisor`, else, in the person's private room or their one-to-one, the agent that speaks there. None unless
 * that agent is the person's, has the live talk on and a voice or a speech service to speak it in.
 */
export async function liveAgent(chatId: number, signed: SignedIn, ownSupervisor: string | null): Promise<LiveAgent | null> {
  if (signed.id === null) return null;

  let name = ownSupervisor ?? "";

  if (name === "") {
    if (!(await talksAlone(chatId, signed.id))) return null;

    name = (await receiverCall(receiver().GET("/rooms/{roomId}/answerers", { params: { path: { roomId: chatId } } }))).voice;
  }

  if (name === "") return null;

  const page = await agencyRoute<{ items: LiveRow[] }>("GET", "/supervisors");
  const row = page.items.find((one) => one.name === name);

  if (row === undefined || supervisorOwner(row)?.id !== signed.id || row.liveOn !== true) return null;

  const voice = named(row.voice);
  const speech = numbered(row.liveVoice);

  if (voice === "" && speech === null) return null;

  const silenceMs = numbered(row.liveSilenceMs);
  const patienceMs = numbered(row.livePatienceMs);

  return {
    name,
    voice,
    speech,
    account: signed.id,
    alone: named(row.liveModel) === "",
    hearing: numbered(row.liveHearing),
    waits: silenceMs === null || patienceMs === null ? null : { silenceMs, patienceMs }
  };
}

// Whether the room is private to the account, or a shared room of one person and one supervisor that the account is
// the person of. A receiver that does not say a room is one-to-one gives it no talk.
async function talksAlone(chatId: number, account: number): Promise<boolean> {
  const room = await receiverRoute<ReceiverRoom>(`/rooms/${chatId}`);
  const { privateOf, sealed } = privacyIn(room);

  if (privateOf !== null || sealed) return privateOf === account;

  return room.personAndSupervisor === true && (await accountRooms(account)).includes(chatId);
}

/** The supervisor whose own room this is, as the receiver says it; none in any other room. */
export async function ownRoomSupervisor(chatId: number): Promise<string | null> {
  const own = await receiverRoute<{ supervisor?: string | null }>(`/rooms/${chatId}/own-room`);

  return typeof own.supervisor === "string" ? own.supervisor : null;
}

/** The answer of a turn cut down to what was heard of it; the number the answer then stands under. */
export async function sayHeard(chatId: number, messageId: ExactMessageId, account: number, text: string): Promise<ExactMessageId | null> {
  const said = await receiverRoute<{ answerId: ExactMessageId | null }>(
    `/rooms/${chatId}/live-turns/${messageId}/said`,
    { method: "PUT", body: { account, text } },
    { exactIds: ANSWER_IDS, passStatus: [404] }
  );

  return said.answerId;
}

// The sentences of words still arriving: each handed on once, when more follows it or it closes on its own mark.
class Sentences {
  private readonly segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
  private held = "";

  push(words: string): string[] {
    this.held += words;

    const found = [...this.segmenter.segment(this.held)].map((one) => one.segment);
    const last = found.at(-1) ?? "";
    // A period after a digit may yet be a decimal point.
    const closed = /(?:[!?…。！？]|(?<!\d)\.)["'”’)\]]*\s*$/.test(last);
    const whole = closed ? found : found.slice(0, -1);

    this.held = closed ? "" : last;

    return whole.map((one) => one.trim()).filter((one) => one !== "");
  }

  rest(): string[] {
    const last = this.held.trim();

    this.held = "";

    return last === "" ? [] : [last];
  }
}

/** A stream of a talk's lines, `run` writing them until it is done or the browser lets go. */
export function talkLines(aborted: AbortController, run: (write: (line: LiveTalkLine) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (line: LiveTalkLine): void => {
        if (!aborted.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      };

      void run(write)
        .catch((error: unknown) => {
          if (aborted.signal.aborted) return;

          console.warn(`live talk: an answer broke off: ${String(error)}`);
          write({ type: "failed", code: "cut", handed: false, answerId: null });
        })
        .finally(() => {
          if (!aborted.signal.aborted) controller.close();
        });
    },
    cancel() {
      aborted.abort();
    }
  });

  return new Response(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-cache", "x-accel-buffering": "no" } });
}

// A body's pieces as they come; the console's types give a web stream no iterator of its own.
async function* chunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();

  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) yield next.value;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

// Sentences said one after another, each one's samples written as they come; `sounding` is told before the first.
function speaking({ voice, speech, account }: AnswerVoice, write: (line: LiveTalkLine) => void, signal: AbortSignal, sounding: (speech: unknown) => void) {
  let queue: Promise<void> = Promise.resolve();
  let count = 0;
  let sounded = false;
  // Why the voice failed, its code where the engine refused a chosen service with one.
  let broken: { reason?: string } | null = null;

  const one = async (index: number, text: string): Promise<void> => {
    const unit = unitAt("VOICE");

    if (broken !== null || signal.aborted) return;
    if (unit === null) throw new Error("no voice engine is named");

    const answer = await roadFetch(`${unit.address}/speech-streams`, {
      method: "POST",
      headers: { ...unitHeaders(unit), ...(speech === null ? {} : { "owner-key": String(account) }), "content-type": "application/json" },
      body: JSON.stringify({ ...(voice === "" ? {} : { voiceName: voice }), text, ...(speech === null ? {} : { service: speech }) }),
      signal
    });

    // Words with nothing to say in them, a mark or a picture alone, sound nothing.
    if (answer.status === 400) return;
    if (!answer.ok || answer.body === null) {
      const refused = speech === null ? null : ((await answer.json().catch(() => null)) as { code?: unknown } | null);
      const reason = typeof refused?.code === "string" ? refused.code : undefined;

      throw Object.assign(new Error(`the voice engine answered ${answer.status}${reason === undefined ? "" : ` ${reason}`}`), { reason });
    }

    let odd: Uint8Array = new Uint8Array();
    let opened = false;

    for await (const chunk of chunks(answer.body)) {
      const bytes = Buffer.concat([odd, chunk]);
      const whole = bytes.length - (bytes.length % 2);

      odd = bytes.subarray(whole);
      if (whole === 0) continue;

      if (!opened) {
        if (!sounded) sounding(speechTiming(answer.headers.get("speech-timing")));

        sounded = true;
        opened = true;
        write({ type: "sentence", index, text });
      }

      write({ type: "sound", index, data: bytes.subarray(0, whole).toString("base64") });
    }
  };

  return {
    say(text: string): void {
      const index = count++;

      queue = queue
        .then(() => one(index, text))
        .catch((error: unknown) => {
          if (!signal.aborted) console.warn(`live talk: a sentence was not said: ${String(error)}`);

          const reason = (error as { reason?: string } | null)?.reason;

          broken = reason === undefined ? {} : { reason };
        });
    },
    /** Settles once every sentence has sounded; null, or why the voice failed. */
    async done(): Promise<{ reason?: string } | null> {
      await queue;

      return broken;
    }
  };
}

function speechTiming(said: string | null): unknown {
  try {
    return said === null ? null : JSON.parse(said);
  } catch {
    return null;
  }
}

/** A message already in the room, said in the agent's voice sentence by sentence. */
export function spokenMessage(speaker: AnswerVoice, text: string, aborted: AbortController): Response {
  return talkLines(aborted, async (write) => {
    const voiced = speaking(speaker, write, aborted.signal, () => {});

    const sentences = new Sentences();

    for (const sentence of [...sentences.push(text), ...sentences.rest()]) voiced.say(sentence);

    const broken = await voiced.done();

    write(broken === null ? { type: "ended", answerId: null, handed: false } : { type: "failed", code: "voice", handed: false, answerId: null, ...broken });
  });
}

/** The voice engine's judgement of whether the speaker of a recording is done (its `POST /turn-ends`). */
export async function askTurnEnd(sound: SpooledFile, signal: AbortSignal): Promise<LiveTurnEnd> {
  const unit = unitAt("VOICE");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  let answer: Response;

  try {
    answer = await roadFetch(`${unit.address}/turn-ends`, {
      method: "POST",
      headers: { ...unitHeaders(unit), "content-type": "audio/wav" },
      body: Bun.file(sound.path),
      signal
    });
  } catch {
    throw fail(503, wording(CONTROL_UNREACHABLE));
  }

  if (!answer.ok) throw fail(answer.status === 400 ? 400 : 502, wording("room.error.live_turn_failed"));

  const judged = (await answer.json()) as LiveTurnEnd;

  return { ended: judged.ended, ms: judged.ms };
}

/** The receiver's answer to a turn: the recording's form sent on, refused in the pack's words where it is. */
export async function askLiveTurn(chatId: number, form: { body: ReadableStream<Uint8Array>; headers: Record<string, string> }, signal: AbortSignal, codes: Readonly<Record<string, string>>): Promise<ReadableStream<Uint8Array>> {
  const unit = unitAt("RECEIVER");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  let answer: Response;

  try {
    answer = await roadFetch(`${unit.address}/rooms/${chatId}/live-turns`, {
      method: "POST",
      headers: { ...unitHeaders(unit), ...form.headers, accept: "text/event-stream" },
      body: form.body,
      duplex: "half",
      signal
    } as RequestInit);
  } catch {
    throw fail(503, wording(CONTROL_UNREACHABLE));
  }

  if (answer.ok && answer.body !== null) return answer.body;

  const refused = (await answer.json().catch(() => null)) as { code?: unknown } | null;
  const key = typeof refused?.code === "string" ? codes[refused.code] : undefined;

  throw fail([400, 403, 404, 413].includes(answer.status) ? answer.status : 502, wording(key ?? "room.error.receiver_failed"));
}

async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: Record<string, unknown> }> {
  const held: { event: string; data: Record<string, unknown> }[] = [];
  const parser = createParser({
    onEvent(one) {
      held.push({ event: one.event ?? "", data: exactJson(one.data, ANSWER_IDS) as Record<string, unknown> });
    }
  });
  const decoder = new TextDecoder();

  for await (const chunk of chunks(body)) {
    parser.feed(decoder.decode(chunk, { stream: true }));
    yield* held.splice(0);
  }
}

export interface LiveTurn {
  chatId: number;
  speaker: LiveAgent;
  // The moment the console took the turn's request.
  startedAt: number;
}

/**
 * One turn's lines: the receiver's words as they come, each sentence said as soon as it stands. A turn handed on or
 * failed with no word of its own says nothing: the supervisor's answer is what sounds.
 */
export function answeredTurn(turn: LiveTurn, answer: ReadableStream<Uint8Array>, aborted: AbortController): Response {
  return talkLines(aborted, async (write) => {
    const sentences = new Sentences();
    let hearMs: number | null = null;
    let heardAt: number | null = null;
    let wordsAt: number | null = null;
    let sentenceAt: number | null = null;
    const since = (from: number | null, to: number | null): number | null => (from === null || to === null ? null : to - from);
    const voiced = speaking(turn.speaker, write, aborted.signal, (speech) => {
      const now = Date.now();
      const timing = {
        hearMs,
        heardMs: since(turn.startedAt, heardAt),
        wordsMs: since(heardAt, wordsAt),
        sentenceMs: since(heardAt, sentenceAt),
        voiceMs: now - (sentenceAt ?? now),
        serverMs: now - turn.startedAt,
        speech
      };

      console.info(`room ${turn.chatId}: a live turn's first sound: ${JSON.stringify(timing)}`);
      write({ type: "timing", ...timing });
    });
    const say = (found: string[]): void => {
      for (const sentence of found) {
        sentenceAt ??= Date.now();
        voiced.say(sentence);
      }
    };

    let kept: ExactMessageId | null = null;
    let worded = false;
    let handed = false;
    let answerId: ExactMessageId | null = null;
    // Stands until the receiver's own last event says how the turn ended.
    let failed: string | null = "cut";
    // Why a chosen service did not hear the turn, as the receiver says it.
    let unheard: string | null = null;

    try {
      for await (const { event, data } of events(answer)) {
        if (event === "heard") {
          heardAt = Date.now();
          hearMs = typeof data.hearMs === "number" ? data.hearMs : null;
          kept = (data.messageId as ExactMessageId | null) ?? null;
          write({
            type: "heard",
            messageId: kept,
            text: String(data.text ?? ""),
            speaker: typeof data.heardSpeaker === "string" ? data.heardSpeaker : null,
            unknown: typeof data.heardUnknown === "number" ? data.heardUnknown : null
          });
        } else if (event === "words") {
          const words = String(data.text ?? "");

          wordsAt ??= Date.now();
          worded ||= words.trim() !== "";
          write({ type: "words", text: words });
          say(sentences.push(words));
        } else if (event === "handed") {
          handed = true;
          write({ type: "handed", request: String(data.request ?? "") });
        } else if (event === "ended") {
          answerId = (data.answerId as ExactMessageId | null) ?? null;
          failed = null;
          // The receiver holds its stream open while it wakes the supervisor, which the last sentence must not wait on.
          break;
        } else if (event === "failed") {
          failed = String(data.code ?? "");
          if (turn.speaker.hearing !== null && typeof data.reason === "string") unheard = data.reason;
          break;
        }
      }
    } catch (error) {
      if (aborted.signal.aborted) return;

      console.warn(`room ${turn.chatId}: a live turn's answer broke off: ${String(error)}`);
    }

    if (aborted.signal.aborted) return;

    say(sentences.rest());

    // A failure after the words were kept hands them to the supervisor's round, as the receiver does.
    handed ||= failed !== null && kept !== null;

    // Told before anything more sounds, so that a talk broken into here still waits for the answer.
    if (failed !== null && handed) write({ type: "handed", request: "" });

    const broken = await voiced.done();

    if (failed !== null) write({ type: "failed", code: failed, handed, answerId, ...(unheard === null ? {} : { reason: unheard }) });
    else if (broken !== null) write({ type: "failed", code: "voice", handed, answerId, ...broken });
    else write({ type: "ended", answerId, handed });
  });
}
