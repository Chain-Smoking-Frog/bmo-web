import { LANGUAGE_COOKIE } from "#shared/languages";
import { exactMessageIdOf } from "#shared/message-ids";
import { mayWrite } from "#shared/sections";
import { wordingIn } from "#shared/wording";

import { exactJson, exactJsonText } from "./exact-json";
import { askedLanguage } from "./languages";
import { liveAgent, ownRoomSupervisor } from "./live-talk";
import { speakerOf } from "./console-rooms";
import { cookiesOf, signedIn } from "./bundle-relay";
import { openUpstream } from "./old-token";
import { openedRoute } from "./opened-routes";
import { exactMessage, forgetRoomList } from "./receiver";
import { roadFetch } from "./road";
import { accountReads } from "./room-reach";
import { sectionAccessOf } from "./section-access";
import { unitAt, unitHeaders } from "./units";

import type { LiveHeard, LiveSocketEvent, LiveSocketWord } from "#shared/live-talk";
import type { ExactMessageId } from "#shared/types";
import type { SignedIn } from "./accounts";
import type { LiveAgent } from "./live-talk";

// The browser's socket of one live talk (docs/web.md, 「The live talk's socket」): its sound and pauses handed on to
// the voice engine's hearing stream, and each part the engine finishes cut from that sound and kept by the receiver.

/** The browser's end, as crossws gives it. */
export interface LivePeer {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface LiveUpgrade {
  url: string;
  headers: Headers;
}

type Frame = string | Uint8Array;

const SAMPLE_BYTES = 2;
const SAMPLE_RATE = 16_000;
const UNAUTHORIZED = 1008;
const FAILED = 1011;
const TRY_AGAIN = 1013;
const MESSAGE_ID: ReadonlySet<string> = new Set(["messageId"]);

// The open sockets of each talk, by room, account and the moment it was switched on: a talk is let go with the last.
const openTalks = new Map<string, number>();

// How long a talk still counts as held after its last socket, so the gap before the browser opens it again is none.
const HELD_AFTER_MS = 5_000;
// When each room and account last let a talk go.
const letGo = new Map<string, number>();

/** Whether the account holds a live talk in the room, on any of its devices. */
export function talkHeld(chatId: number, account: string, now = Date.now()): boolean {
  const talk = `${chatId}:${account}`;

  if ([...openTalks.keys()].some((key) => key.startsWith(`${talk}:`))) return true;

  return now - (letGo.get(talk) ?? -Infinity) < HELD_AFTER_MS;
}

// One socket fewer on a talk; true where it was the last.
function leave(key: string): boolean {
  const left = (openTalks.get(key) ?? 1) - 1;

  if (left > 0) openTalks.set(key, left);
  else openTalks.delete(key);

  return left <= 0;
}

// The sound received and not yet cut off, as sample numbers of everything received.
class Sound {
  private chunks: Buffer[] = [];
  private start = 0;
  private received = 0;

  add(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.received += chunk.length;
  }

  get samples(): number {
    return Math.floor(this.received / SAMPLE_BYTES);
  }

  /** The bytes of samples `from` to `to`; everything before `to` is let go. */
  cut(from: number, to: number): Buffer {
    const held = Buffer.concat(this.chunks);
    const at = (sample: number): number => Math.min(Math.max(sample * SAMPLE_BYTES - this.start, 0), held.length);
    const part = Buffer.from(held.subarray(at(from), at(to)));
    const rest = Buffer.from(held.subarray(at(to)));

    this.start += held.length - rest.length;
    this.chunks = [rest];

    return part;
  }
}

function wav(samples: Buffer): Buffer {
  const head = Buffer.alloc(44);

  head.write("RIFF", 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(SAMPLE_RATE, 24);
  head.writeUInt32LE(SAMPLE_RATE * SAMPLE_BYTES, 28);
  head.writeUInt16LE(SAMPLE_BYTES, 32);
  head.writeUInt16LE(SAMPLE_BYTES * 8, 34);
  head.write("data", 36);
  head.writeUInt32LE(samples.length, 40);

  return Buffer.concat([head, samples]);
}

// What was said of the agent's voice at a place in the sound, taken by the first part that ends past it.
interface Note {
  at: number;
  over?: true;
  cut?: { messageId: ExactMessageId; seconds: number };
}

interface Talk {
  chatId: number;
  agent: LiveAgent;
  account: string;
  name: string;
  since: number;
  // The name the receiver holds the talk under.
  talk: string;
}

// A part as the hearing stream tells it, and the words it was told in.
interface Part {
  text: string;
  from: number;
  to: number;
  timings?: { settledMs?: unknown };
  speaker?: { key?: string | null; unknown?: number | null; voices?: number };
}

function receiverAt(path: string, method: string, body: FormData | string): Promise<Response> {
  const unit = unitAt("RECEIVER");

  if (unit === null) throw new Error("no receiver is named");

  return roadFetch(`${unit.address}${path}`, {
    method,
    headers: { ...unitHeaders(unit), ...(typeof body === "string" ? { "content-type": "application/json" } : {}) },
    body
  });
}

// The talk opened at the receiver, under its name there; null where the receiver refuses it.
async function openTalk(chatId: number, account: string, name: string, since: number): Promise<string | null> {
  const answer = await receiverAt(`/rooms/${chatId}/live-talks`, "POST", JSON.stringify({ account: Number(account), name, since }));

  if (!answer.ok) {
    console.warn(`room ${chatId}: a live talk was not opened: ${answer.status} ${await answer.text().catch(() => "")}`);

    return null;
  }

  return ((await answer.json()) as { talk: string }).talk;
}

// Whether the login may change a room through the console, which the route guard judges of requests and not of upgrades.
async function mayTalk(signed: SignedIn, chatId: number): Promise<boolean> {
  if (signed.id === null) return false;

  if (!signed.administrator) {
    const opened = openedRoute("GET", `/api/rooms/${chatId}/live`);
    const access = await sectionAccessOf(String(signed.id), { key: String(signed.id) });

    if (opened === null || !(opened.sections ?? []).some((section) => mayWrite(access, section))) return false;
  }

  return await accountReads(signed.id, chatId);
}

export class LiveSocket {
  private upstream: WebSocket | null = null;
  // What the browser sent before the hearing stream stood open.
  private waiting: Frame[] = [];
  private readonly sound = new Sound();
  private notes: Note[] = [];
  private talk: Talk | null = null;
  private passing = "";
  private key: string | null = null;
  // The parts are posted one at a time, in the order they were told.
  private posted: Promise<void> = Promise.resolve();
  private over = false;

  constructor(private readonly peer: LivePeer) {}

  async open(request: LiveUpgrade): Promise<void> {
    try {
      await this.start(request);
    } catch (error) {
      console.warn(`live talk: a socket did not open: ${String(error)}`);
      this.fail("unreachable", FAILED);
    }
  }

  private async start(request: LiveUpgrade): Promise<void> {
    const asked = new URL(request.url, "http://console.invalid");
    const chatId = Number(/\/rooms\/(-?\d+)\/live$/.exec(asked.pathname)?.[1] ?? NaN);
    const since = asked.searchParams.get("since") ?? "";
    const signed = await signedIn(request);

    if (signed === "unanswered") return this.shut(TRY_AGAIN, "the accounts do not answer");

    if (signed === null || !Number.isSafeInteger(chatId) || !/^\d{1,15}$/.test(since) || !(await mayTalk(signed, chatId))) {
      return this.shut(UNAUTHORIZED, "unauthorized");
    }

    const agent = await liveAgent(chatId, signed, await ownRoomSupervisor(chatId));

    if (agent === null || agent.waits === null) return this.fail("unavailable", UNAUTHORIZED);

    const speaker = await speakerOf(signed);
    const language = asked.searchParams.get("language") ?? "";
    const said = askedLanguage(cookiesOf(request.headers).get(LANGUAGE_COOKIE), request.headers.get("accept-language") ?? undefined);

    if (this.over) return;

    this.passing = wordingIn(said)("room.message.live_agreements");
    const key = `${chatId}:${speaker.account}:${since}`;
    let talk: string | null = null;

    openTalks.set(key, (openTalks.get(key) ?? 0) + 1);

    try {
      talk = await openTalk(chatId, speaker.account, speaker.name, Number(since));
    } finally {
      if (talk === null) leave(key);
    }

    if (talk === null) return this.fail("unavailable", UNAUTHORIZED);

    this.key = key;

    this.talk = { chatId, agent, account: speaker.account, name: speaker.name, since: Number(since), talk };

    // The socket may have closed while the talk was opened, its close having found no talk to let go.
    if (this.over) return await this.release();

    this.hear(this.talk, /^[a-z]{2,3}$/.test(language) ? language : said.split("-")[0]!);
  }

  private hear({ agent, talk }: Talk, language: string): void {
    const unit = unitAt("VOICE");

    if (unit === null) return this.fail("unreachable", FAILED);

    const target = new URL(`${unit.address}/hearing-streams`);

    target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
    target.search = new URLSearchParams({
      language,
      talk,
      silenceMs: String(agent.waits!.silenceMs),
      patienceMs: String(agent.waits!.patienceMs),
      ...(agent.hearing === null ? {} : { service: String(agent.hearing) })
    }).toString();

    openUpstream(target, new Headers({ ...unitHeaders(unit), "owner-key": String(agent.account) }), `${unit.address}/hearing-streams`, {
      socket: (socket) => {
        this.upstream = socket;
        if (this.over) socket.close();
      },
      open: (socket) => {
        for (const frame of this.waiting.splice(0)) socket.send(frame);
        this.tell({ type: "ready" });
      },
      message: (message) => this.heard(String(message.data)),
      close: () => this.fail("hearing-lost", FAILED)
    });
  }

  /** A frame of the browser's: sound, or one of the words of `LiveSocketWord`. */
  message(data: Frame): void {
    if (this.over) return;

    if (typeof data !== "string") {
      const chunk = Buffer.from(data);

      this.sound.add(chunk);
      this.forward(chunk);

      return;
    }

    let word: LiveSocketWord;

    try {
      word = JSON.parse(data) as LiveSocketWord;
    } catch {
      return;
    }

    const at = this.sound.samples;

    switch (word?.type) {
      case "pause":
      case "resume":
        this.forward(JSON.stringify({ type: word.type }));
        break;
      case "over":
        this.notes.push({ at, over: true });
        break;
      case "cut": {
        const messageId = exactMessageIdOf(word.messageId);

        if (messageId !== null && Number.isFinite(word.seconds)) this.notes.push({ at, cut: { messageId, seconds: word.seconds } });
        break;
      }
      case "uncut":
        // What was said since the last `over`; an earlier part still to come keeps its own.
        this.notes.splice(Math.max(this.notes.findLastIndex((note) => note.over === true), 0));
        break;
      case "timed":
        this.timed(word);
        break;
    }
  }

  // The browser's own figures of one answer, numbers alone, as one line of the log.
  private timed(word: Record<string, unknown>): void {
    if (this.talk === null) return;

    const figures = Object.entries(word)
      .filter(([name, value]) => /^[a-zA-Z]{1,32}$/.test(name) && typeof value === "number" && Number.isFinite(value))
      .slice(0, 16);

    console.info(`room ${this.talk.chatId}: a live talk's times: ${JSON.stringify(Object.fromEntries(figures))}`);
  }

  private forward(frame: Frame): void {
    if (this.upstream?.readyState === WebSocket.OPEN) this.upstream.send(frame);
    else this.waiting.push(frame);
  }

  // An event of the hearing stream.
  private heard(raw: string): void {
    // A part told after the socket closed is not kept: its talk may already be let go.
    if (this.over) return;

    let event: Partial<Part> & { type?: string; code?: string; reason?: string };

    try {
      event = JSON.parse(raw) as typeof event;
    } catch {
      return;
    }

    if (event.type === "partial") this.tell({ type: "partial", text: event.text ?? "" });
    else if (event.type === "failed") this.tell({ type: "failed", code: event.code ?? "failed", ...(event.reason === undefined ? {} : { reason: event.reason }) });
    else if (event.type === "part") this.part(raw, event as Part);
  }

  private part(raw: string, part: Part): void {
    const talk = this.talk!;
    const sound = wav(this.sound.cut(part.from, part.to));
    const taken = this.notes.filter((note) => note.at < part.to);

    this.notes = this.notes.filter((note) => note.at >= part.to);

    const over = taken.some((note) => note.over === true);
    const cut = taken.findLast((note) => note.cut !== undefined)?.cut;

    this.posted = this.posted.then(async () => {
      try {
        this.tell({ type: "part", ...(await this.post(talk, raw, part, sound, over, cut)), text: part.text, to: part.to });
      } catch (error) {
        console.warn(`room ${talk.chatId}: a part of a live talk was not kept: ${String(error)}`);
        this.tell({ type: "failed", code: "unkept", to: part.to });
      }
    });
  }

  // The part kept by the receiver, the talk opened again once where the receiver holds it no longer.
  private async post(talk: Talk, raw: string, part: Part, sound: Buffer, over: boolean, cut: Note["cut"]): Promise<LiveHeard> {
    const send = (): Promise<Response> => {
      const form = new FormData();

      form.set("talk", talk.talk);
      form.set("part", raw);
      if (over) form.set("passing", this.passing);
      if (cut !== undefined) form.set("cut", exactJsonText(cut, MESSAGE_ID));
      form.set("file", new File([new Uint8Array(sound)], "part.wav", { type: "audio/wav" }));

      return receiverAt(`/rooms/${talk.chatId}/live-parts`, "POST", form);
    };

    let answer = await send();

    if (answer.status === 404 && ((await answer.clone().json().catch(() => null)) as { code?: unknown } | null)?.code === "no-talk") {
      talk.talk = (await openTalk(talk.chatId, talk.account, talk.name, talk.since)) ?? talk.talk;
      answer = await send();
    }

    if (!answer.ok) throw new Error(`the receiver answered ${answer.status} ${await answer.text().catch(() => "")}`);

    const { messageId } = exactJson(await answer.text(), MESSAGE_ID) as { messageId: ExactMessageId | null };

    if (messageId !== null) forgetRoomList();

    const hearMs = typeof part.timings?.settledMs === "number" ? part.timings.settledMs : null;
    const key = part.speaker?.key ?? null;
    let speaker: string | null = null;

    // The receiver shows a name for another account's recognised voice alone, which it keeps on the message.
    if (messageId !== null && key !== null && key !== talk.account) {
      // The published client names no `heardSpeaker`.
      speaker = await exactMessage(talk.chatId, messageId).then((message) => (message as { heardSpeaker?: string | null }).heardSpeaker ?? null).catch(() => null);
    }

    // An unknown voice is numbered only where the talk has heard several.
    const unknown = key === null && (part.speaker?.voices ?? 0) > 1 ? (part.speaker?.unknown ?? null) : null;

    return { messageId, speaker, unknown, hearMs };
  }

  private tell(event: LiveSocketEvent): void {
    if (!this.over) this.peer.send(JSON.stringify(event));
  }

  private fail(code: string, closing: number): void {
    this.tell({ type: "failed", code });
    this.shut(closing, code);
  }

  private shut(code: number, reason: string): void {
    if (this.over) return;

    this.peer.close(code, reason);
    void this.close();
  }

  /** The socket is gone: the parts already told are kept before the talk is let go. */
  async close(): Promise<void> {
    if (this.over) return;

    this.over = true;
    this.upstream?.close();
    await this.release();
  }

  private async release(): Promise<void> {
    const { key, talk } = this;

    // A talk still being opened is let go by `start` once it is.
    if (key === null || talk === null) return;

    this.key = null;
    await this.posted;

    if (!leave(key)) return;

    letGo.set(`${talk.chatId}:${talk.account}`, Date.now());

    try {
      await receiverAt(`/rooms/${talk.chatId}/live-talks`, "DELETE", JSON.stringify({ account: Number(talk.account), since: talk.since }));
    } catch (error) {
      console.warn(`room ${talk.chatId}: a live talk was not let go: ${String(error)}`);
    }
  }
}
