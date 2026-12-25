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
import { forgetRoomList } from "./receiver";
import { roadFetch } from "./road";
import { accountReads } from "./room-reach";
import { sectionAccessOf } from "./section-access";
import { SPEECH_SLOT } from "./slots";
import { unitAt, unitHeaders } from "./units";

import type { LiveHeard, LiveSocketEvent, LiveSocketWord, LiveStages, LiveVoice } from "#shared/live-talk";
import type { ExactMessageId } from "#shared/types";
import type { SignedIn } from "./accounts";
import type { LiveAgent } from "./live-talk";

// The browser's socket of one live talk (docs/web.md, 「The live talk's socket」): all its sound handed on to the voice
// engine's hearing stream, and each part and other sound the engine tells cut from it and kept by the receiver.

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
// A sound that is no speech may be told after a part it began before, so this much is held behind a part's end.
const KEPT_BEHIND = 30 * SAMPLE_RATE;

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

// The sound received and not yet let go, as sample numbers of everything received.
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

  /** The bytes of samples `from` to `to`, as far as they are held. */
  slice(from: number, to: number): Buffer {
    const held = this.held();

    return Buffer.from(held.subarray(this.at(held, from), this.at(held, to)));
  }

  /** Lets go of everything before sample `to`. */
  drop(to: number): void {
    const held = this.held();
    const taken = this.at(held, to);

    this.start += taken;
    this.chunks = [Buffer.from(held.subarray(taken))];
  }

  private held(): Buffer {
    const held = Buffer.concat(this.chunks);

    this.chunks = [held];

    return held;
  }

  private at(held: Buffer, sample: number): number {
    return Math.min(Math.max(sample * SAMPLE_BYTES - this.start, 0), held.length);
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
  // The words the hearing stream is told of, the most wanted first.
  heard: string[];
}

// Who the hearing stream says a voice is.
interface Speaker {
  key?: string | null;
  unknown?: number | null;
  number?: number | null;
  settled?: boolean;
}

// A part or a sound as the hearing stream tells it: where it lies in the sound.
interface Span {
  from: number;
  to: number;
}

interface Part extends Span {
  id?: number;
  text: string;
  // How long before the event its speaker stopped.
  quietMs?: number;
  // Whether its speaker speaks on already.
  speaksOn?: boolean;
  speaker?: Speaker;
}

// An event of the hearing stream.
type Hearing =
  | { type: "speaking"; on: boolean }
  | { type: "partial"; text?: string; speaker?: Speaker }
  | ({ type: "part" } & Part)
  | ({ type: "sound" } & Span)
  | { type: "quiet"; to: number }
  // Nobody has spoken since the part `part`, told with more to come.
  | { type: "rested"; part: number }
  | { type: "failed"; code?: string; reason?: string };

// A voice the account knows: the key the hearing stream tells it by, and its name.
interface KnownVoice {
  key: string;
  name: string;
}

interface Opened {
  talk: string;
  voices: KnownVoice[];
  names: string[];
}

// What the screen is told of a voice; none where the hearing stream numbered nobody.
function voiceOf(speaker: Speaker | undefined, name: string | null, unknown: number | null): LiveVoice | null {
  return typeof speaker?.number !== "number" ? null : { number: speaker.number, speaker: name, unknown, settled: speaker.settled === true };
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
async function openTalk(chatId: number, account: string, name: string, since: number): Promise<Opened | null> {
  const answer = await receiverAt(`/rooms/${chatId}/live-talks`, "POST", JSON.stringify({ account: Number(account), name, since, tellsSounded: true }));

  if (!answer.ok) {
    console.warn(`room ${chatId}: a live talk was not opened: ${answer.status} ${await answer.text().catch(() => "")}`);

    return null;
  }

  return (await answer.json()) as Opened;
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
  // The names voices are known by, by the hearing stream's keys.
  private readonly names = new Map<string, string>();
  // The parts and sounds are posted one at a time, in the order they were told, and what follows them waits its turn.
  private posted: Promise<void> = Promise.resolve();
  private over = false;
  // The part last kept, by the hearing stream's number for it.
  private lastKept: { part: number; messageId: ExactMessageId } | null = null;
  // Whether the receiver was told that words are being heard, and how often it was told so.
  private hearingOn = false;
  private hearings = 0;
  // What was told of the hearing, in the order it changed.
  private toldHearing: Promise<unknown> = Promise.resolve();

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
    let opened: Opened | null = null;

    openTalks.set(key, (openTalks.get(key) ?? 0) + 1);

    try {
      opened = await openTalk(chatId, speaker.account, speaker.name, Number(since));
    } finally {
      if (opened === null) leave(key);
    }

    if (opened === null) return this.fail("unavailable", UNAUTHORIZED);

    this.key = key;
    this.learn(opened.voices);
    this.talk = { chatId, agent, account: speaker.account, name: speaker.name, since: Number(since), talk: opened.talk, heard: opened.names };

    // The socket may have closed while the talk was opened, its close having found no talk to let go.
    if (this.over) return await this.release();

    this.hear(this.talk, /^[a-z]{2,3}$/.test(language) ? language : said.split("-")[0]!);
  }

  private learn(voices: KnownVoice[]): void {
    for (const { key, name } of voices) this.names.set(key, name);
  }

  private hear({ agent, talk, heard }: Talk, language: string): void {
    const unit = unitAt(SPEECH_SLOT);

    if (unit === null) return this.fail("unreachable", FAILED);

    const target = new URL(`${unit.address}/hearing-streams`);

    target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
    target.search = new URLSearchParams({
      language,
      talk,
      silenceMs: String(agent.waits!.silenceMs),
      patienceMs: String(agent.waits!.patienceMs),
      ...(this.names.size === 0 ? {} : { expected: [...this.names.keys()].join(",") }),
      ...(heard.length === 0 ? {} : { names: heard.join(",") }),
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
      case "sounded": {
        const messageId = exactMessageIdOf(word.messageId);

        if (messageId !== null && Number.isFinite(word.agoMs) && Number.isFinite(word.playMs)) void this.sounded(messageId, word.agoMs, word.playMs);
        break;
      }
    }
  }

  // Told at once, so that newer words no longer take the line back.
  private async sounded(messageId: ExactMessageId, agoMs: number, playMs: number): Promise<void> {
    if (this.talk === null) return;

    const whole = (ms: number): number => Math.max(0, Math.round(ms));
    const answer = await this.say(this.talk, `live-lines/${messageId}/sounded`, "PUT", { agoMs: whole(agoMs), playMs: whole(playMs) });
    const stages = ((await answer?.json().catch(() => null)) as { stages?: LiveStages | null } | null | undefined)?.stages;

    if (stages) this.tell({ type: "stages", messageId, stages });
  }

  // Words are being heard, begun `ago` ms back where given, or all that was heard has been told: a send of the
  // agent's waits for them.
  private hearingIs(talk: Talk, on: boolean, ago?: () => number): Promise<unknown> {
    this.hearingOn = on;
    this.toldHearing = this.toldHearing.then(() => this.say(talk, "live-hearing", "PUT", { on, ...(ago && { agoMs: ago() }) }));

    return this.toldHearing;
  }

  private forward(frame: Frame): void {
    if (this.upstream?.readyState === WebSocket.OPEN) this.upstream.send(frame);
    else this.waiting.push(frame);
  }

  // An event of the hearing stream.
  private heard(raw: string): void {
    // A part told after the socket closed is not kept: its talk may already be let go.
    if (this.over) return;

    let event: Hearing;

    try {
      event = JSON.parse(raw) as Hearing;
    } catch {
      return;
    }

    switch (event.type) {
      case "speaking": {
        const { on } = event;

        if (on) {
          this.hearings++;
          void this.hearingIs(this.talk!, true);
          this.queue(() => this.tell({ type: "speaking", on }));

          break;
        }

        const heard = this.hearings;

        this.queue(async () => {
          this.tell({ type: "speaking", on });
          // Told once every part was, so after the parts before it, and not where words began since.
          if (this.hearingOn && heard === this.hearings) await this.hearingIs(this.talk!, false);
        });
        break;
      }
      case "partial": {
        const { speaker } = event;
        const name = this.names.get(speaker?.key ?? "") ?? null;

        this.tell({ type: "partial", text: event.text ?? "", voice: voiceOf(speaker, name, speaker?.unknown ?? null) });
        break;
      }
      case "part":
        this.part(raw, event);
        break;
      case "sound":
        this.noise(raw, event);
        break;
      case "quiet": {
        const { to } = event;

        this.sound.drop(to);
        this.queue(() => this.tell({ type: "quiet", to }));
        break;
      }
      case "rested": {
        const { part } = event;

        this.queue(async () => {
          if (this.lastKept?.part === part) await this.say(this.talk!, "live-rests", "POST", { messageId: this.lastKept.messageId });
        });
        break;
      }
      case "failed":
        this.tell({ type: "failed", code: event.code ?? "failed", ...(event.reason === undefined ? {} : { reason: event.reason }) });
        break;
    }
  }

  private queue(next: () => void | Promise<void>): void {
    this.posted = this.posted.then(next);
  }

  private part(raw: string, part: Part): void {
    const talk = this.talk!;
    const sound = wav(this.sound.slice(part.from, part.to));
    const told = Date.now();

    this.sound.drop(part.to - KEPT_BEHIND);

    const taken = this.notes.filter((note) => note.at < part.to);

    this.notes = this.notes.filter((note) => note.at >= part.to);
    // Counted as it is told, so that an end told after it ends this too.
    if (part.speaksOn === true) this.hearings++;

    const over = taken.some((note) => note.over === true);
    const cut = taken.findLast((note) => note.cut !== undefined)?.cut;

    this.queue(async () => {
      try {
        const kept = await this.keepPart(talk, raw, part, told, sound, over, cut);

        if (kept.messageId !== null && part.id !== undefined) this.lastKept = { part: part.id, messageId: kept.messageId };
        // The kept part ended the hearing told before it, and no other is told while the speaker goes on.
        // Begun where this part ended, so that the next part's end is past it.
        if (part.speaksOn === true) void this.hearingIs(talk, true, () => Date.now() - told + (part.quietMs ?? 0));

        this.tell({ type: "part", ...kept, text: part.text, to: part.to });
      } catch (error) {
        console.warn(`room ${talk.chatId}: a part of a live talk was not kept: ${String(error)}`);
        this.tell({ type: "failed", code: "unkept", to: part.to });
      }
    });
  }

  // A sound that is no speech: kept in the room, and nothing of it told to the browser.
  private noise(raw: string, { from, to }: Span): void {
    const talk = this.talk!;
    const sound = wav(this.sound.slice(from, to));
    const told = Date.now();

    this.queue(async () => {
      try {
        await this.send(talk, "live-sounds", "sound.wav", sound, told, (form) => form.set("sound", raw));
        forgetRoomList();
      } catch (error) {
        console.warn(`room ${talk.chatId}: a sound of a live talk was not kept: ${String(error)}`);
      }
    });
  }

  // A write of the talk's to the receiver, the talk opened again once where it is held no longer.
  private async call(talk: Talk, path: string, method: "POST" | "PUT", body: () => FormData | string, reopens = true): Promise<Response> {
    const post = (): Promise<Response> => receiverAt(`/rooms/${talk.chatId}/${path}`, method, body());
    let answer = await post();

    if (reopens && answer.status === 404 && ((await answer.clone().json().catch(() => null)) as { code?: unknown } | null)?.code === "no-talk") {
      const opened = await openTalk(talk.chatId, talk.account, talk.name, talk.since);

      if (opened !== null) {
        talk.talk = opened.talk;
        this.learn(opened.voices);
      }

      answer = await post();
    }

    if (!answer.ok) throw new Error(`the receiver answered ${answer.status} ${await answer.text().catch(() => "")}`);

    return answer;
  }

  // A form of the talk and its sound, `told` the moment the hearing stream told of it.
  private async send(talk: Talk, path: string, name: string, sound: Buffer, told: number, fill: (form: FormData) => void): Promise<string> {
    const answer = await this.call(talk, path, "POST", () => {
      const form = new FormData();

      form.set("talk", talk.talk);
      form.set("lag", String(Date.now() - told));
      fill(form);
      form.set("file", new File([new Uint8Array(sound)], name, { type: "audio/wav" }));

      return form;
    });

    return answer.text();
  }

  // What the receiver is told beside the talk's sound; a failure is logged and the talk goes on.
  private async say(talk: Talk, path: string, method: "POST" | "PUT", said: Record<string, unknown>): Promise<Response | null> {
    try {
      // Nothing is waited for of a closed socket's, so it opens no talk again that nobody would let go.
      return await this.call(talk, path, method, () => exactJsonText({ account: Number(talk.account), talk: talk.talk, ...said }, MESSAGE_ID), !this.over);
    } catch (error) {
      console.warn(`room ${talk.chatId}: the receiver was not told of a live talk's ${path}: ${String(error)}`);

      return null;
    }
  }

  private async keepPart(talk: Talk, raw: string, part: Part, told: number, sound: Buffer, over: boolean, cut: Note["cut"]): Promise<LiveHeard> {
    const answer = await this.send(talk, "live-parts", "part.wav", sound, told, (form) => {
      form.set("part", raw);
      if (over) form.set("passing", this.passing);
      if (cut !== undefined) form.set("cut", exactJsonText(cut, MESSAGE_ID));
    });
    const { messageId, speaker, unknown, withdrawn } = exactJson(answer, MESSAGE_ID) as {
      messageId: ExactMessageId | null;
      speaker: string | null;
      unknown: number | null;
      withdrawn?: { messageId: ExactMessageId }[];
    };

    if (messageId !== null) forgetRoomList();
    if (speaker !== null && typeof part.speaker?.key === "string") this.names.set(part.speaker.key, speaker);

    return { messageId, voice: voiceOf(part.speaker, speaker, unknown), withdrawn: (withdrawn ?? []).map((line) => line.messageId) };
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
