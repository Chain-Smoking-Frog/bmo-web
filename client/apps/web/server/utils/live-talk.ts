import { supervisorOwner } from "./agent-ownership";
import { agencyRoute } from "./agency";
import { accountRooms } from "./console-rooms";
import { receiverCall, receiver, receiverRoute } from "./receiver";
import { roadFetch } from "./road";
import { privacyIn } from "./room-privacy";
import { SPEECH_SLOT } from "./slots";
import { unitAt, unitHeaders } from "./units";

import type { LiveTalkLine } from "#shared/live-talk";
import type { SignedIn } from "./accounts";
import type { ReceiverRoom } from "./receiver";

// A live talk as the console's server carries it (docs/web.md, 「Live talk」): who answers it in a room, and a message's
// words said by the voice engine sentence by sentence.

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
}

interface LiveRow {
  name: string;
  ownerAccount?: unknown;
  voice?: unknown;
  liveOn?: unknown;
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
  if (signed.id === null || unitAt(SPEECH_SLOT) === null) return null;

  let name = ownSupervisor ?? "";

  if (name === "") {
    if (!(await talksAlone(chatId, signed.id))) return null;

    name = (await receiverCall(receiver().GET("/rooms/{roomId}/answerers", { params: { path: { roomId: chatId } } }))).voice;
  }

  if (name === "") return null;

  const page = await agencyRoute<{ items: LiveRow[] }>("GET", "/supervisors?bound=all");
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
  // Why the voice failed, and why the engine would not read a sentence, each with the engine's code where it gave one.
  let broken: { reason?: string } | null = null;
  let refused: { reason?: string } | null = null;
  // The engine reads the sentences sent under one passage on from each other, in the order they arrive.
  const passage = crypto.randomUUID();

  const one = async (index: number, text: string): Promise<void> => {
    const unit = unitAt(SPEECH_SLOT);

    if (broken !== null || signal.aborted) return;
    if (unit === null) throw unreachable("no voice engine is named");

    const answer = await roadFetch(`${unit.address}/speech-streams`, {
      method: "POST",
      headers: { ...unitHeaders(unit), ...(speech === null ? {} : { "owner-key": String(account) }), "content-type": "application/json" },
      body: JSON.stringify({ ...(voice === "" ? {} : { voiceName: voice }), text, passage, ...(speech === null ? {} : { service: speech }) }),
      signal
    }).catch((error: unknown) => {
      throw unreachable(`the voice engine was not reached: ${String(error)}`);
    });

    // A sentence the engine cannot read, a code block alone among them, leaves the rest of the answer to be said.
    if (answer.status === 400) {
      refused ??= { reason: await engineCode(answer) };

      return;
    }

    if (!answer.ok || answer.body === null) {
      const reason = await engineCode(answer);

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
      // The engine fails on words with no letter or digit, a picture alone.
      if (!/[\p{L}\p{N}]/u.test(text)) return;

      const index = count++;

      queue = queue
        .then(() => one(index, text))
        .catch((error: unknown) => {
          if (!signal.aborted) console.warn(`live talk: a sentence was not said: ${String(error)}`);

          const reason = (error as { reason?: string } | null)?.reason;

          broken = reason === undefined ? {} : { reason };
        });
    },
    /** Settles once every sentence has sounded; null, or why the voice failed or left the answer silent. */
    async done(): Promise<{ reason?: string } | null> {
      await queue;

      return broken ?? (sounded ? null : refused);
    }
  };
}

const unreachable = (message: string): Error => Object.assign(new Error(message), { reason: "unreachable" });

async function engineCode(answer: Response): Promise<string | undefined> {
  const said = (await answer.json().catch(() => null)) as { code?: unknown } | null;

  return typeof said?.code === "string" ? said.code : undefined;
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
