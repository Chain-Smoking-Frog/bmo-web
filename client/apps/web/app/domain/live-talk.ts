import { withoutMark } from "#shared/text-marks";

import { LiveLink } from "./live-link";
import { LIVE_WAITS, MicFeed, PER_MS } from "./live-sound";

import type { TalkSocket } from "./live-link";
import type { TalkWaits } from "./live-sound";
import type { LiveSocketEvent, LiveStages, LiveTalkLine, LiveVoice, LiveVoicePhase } from "#shared/live-talk";
import type { Translate } from "#shared/wording";
import type { BotEvent, ExactMessageId, VoiceBriefing } from "#shared/types";

// A live talk in the browser (docs/web.md, 「Live talk」): what is said goes as it is said, what the agent speaks is
// played as it is made, and neither waits for the other. The microphone, the socket and the speaker are handed in.

export type LiveState = "off" | "listening" | "speaking";

// How long the engine is waited for to hear the voice the browser heard begin, and how long a closing talk waits for
// its last part.
export const LIVE_PART_MS = 4_000;
export const LIVE_CLOSING_MS = 10_000;
// Sent past the patience as the talk closes, so that the engine surely reaches it.
const PAST_PATIENCE_MS = 1_000;
// A sound that stood this long before the talk began, by clocks that may differ, is none of this talk's.
export const SINCE_MARGIN_MS = 60_000;

// The voice engine's codes for a chosen speech service, each with the pack's key saying why and what to do.
const SERVICE_REASONS: Readonly<Record<string, string>> = {
  "service-gone": "room.error.live_service.gone",
  "service-not-allowed": "room.error.live_service.not_allowed",
  "service-key-refused": "room.error.live_service.key_refused",
  "service-over-limit": "room.error.live_service.over_limit",
  "service-refused": "room.error.live_service.refused",
  "service-slow": "room.error.live_service.slow",
  "service-unreachable": "room.error.live_service.unreachable",
  "service-bad-answer": "room.error.live_service.bad_answer",
  "access-unchecked": "room.error.live_service.unchecked"
};

/** What a failed talk says of a chosen service's reason, naming the side that failed; null for any other. */
export function serviceFailureText(t: Translate, what: TalkFailure, reason: string | undefined): string | null {
  const key = reason !== undefined && Object.hasOwn(SERVICE_REASONS, reason) ? SERVICE_REASONS[reason] : undefined;

  if (key === undefined) return null;

  return t(key, { side: t(what === "voice" ? "room.error.live_service.voice" : "room.error.live_service.hearing") });
}

// The voice engine's codes for why a line was not said aloud, each with the pack's key saying so.
const VOICE_REASONS: Readonly<Record<string, string>> = {
  "bad-request": "room.error.live_voice.unreadable",
  "unconverted-run": "room.error.live_voice.unreadable",
  "unknown-emotion": "room.error.live_voice.unreadable",
  "not-found": "room.error.live_voice.unusable",
  "retired-voice": "room.error.live_voice.unusable",
  unreachable: "room.error.live_voice.unreachable",
  failed: "room.error.live_voice.unmade",
  "speaking-failed": "room.error.live_voice.unmade",
  "speech-slow": "room.error.live_voice.unmade"
};

/** What is said of a line that was not heard: a chosen service's reason, the engine's own, or only that it was not. */
export function voiceFailureText(t: Translate, reason: string | undefined): string {
  const key = reason !== undefined && Object.hasOwn(VOICE_REASONS, reason) ? VOICE_REASONS[reason]! : "room.error.live_voice_failed";

  return serviceFailureText(t, "voice", reason) ?? t(key);
}

/** What tells what is said: the microphone and the voice detector on it. */
export interface TalkEars {
  // While the agent's sound is heard, what counts as a voice beginning asks for more, so that sound does not cut itself.
  speaking: (on: boolean) => void;
  close: () => void;
}

export interface EarHandlers {
  // Each piece of the microphone's sound, 16 kHz mono, and whether a voice sounds in it.
  frame: (samples: Int16Array, voiced: boolean) => void;
  // A voice that is surely speech has begun.
  started: () => void;
  failed: (error: unknown) => void;
}

export interface SoundEvents {
  sounding: () => void;
  ended: () => void;
  failed: (error: unknown) => void;
}

/** Plays one spoken line at a time, from the first of its sound that stands. */
export interface TalkSpeaker {
  play: (url: string, events: SoundEvents) => void;
  // Holds the line where it stands, and lets it go on from there.
  hush: () => void;
  resume: () => void;
  stop: () => void;
  // How much of the line has been heard.
  heardSeconds: () => number;
  close: () => void;
}

/** Follows a line another device of the account sounds, on a speaker that is not heard here. A line that cannot be
 * followed moves nothing but the spectrum, so nothing is said of it. */
export function lineFollower(speaker: Pick<TalkSpeaker, "play" | "hush" | "resume" | "stop">, soundUrl: (briefingId: number) => string): (briefingId: number, phase: LiveVoicePhase) => void {
  let following: number | null = null;
  // A line played to its end is let go, or a later resume would start it over.
  const stop = (): void => {
    following = null;
    speaker.stop();
  };

  return (briefingId, phase) => {
    if (phase === "playing") {
      if (briefingId === following) return speaker.resume();

      following = briefingId;
      speaker.play(soundUrl(briefingId), { sounding: () => {}, ended: stop, failed: () => {} });
    } else if (briefingId === following) {
      if (phase === "paused") speaker.hush();
      else stop();
    }
  };
}

/** What the voice chips ask of the console's server. */
export interface TalkRoad {
  // A message of the room said aloud; null where it is another agent's.
  speech: (messageId: ExactMessageId, signal: AbortSignal) => Promise<AsyncIterable<LiveTalkLine> | null>;
}

export interface TalkPlayer {
  // A piece of a sentence's sound, played after what stands before it.
  play: (sound: Uint8Array) => void;
  drained: () => Promise<void>;
  close: () => void;
}

/** A room's message, as far as a talk needs it. */
export interface SaidMessage {
  messageId: ExactMessageId | null;
  text: string;
  literal?: boolean;
  deletedAt?: number | null;
}

/** The last words of each side of a talk, as a screen shows them. */
export interface Captions {
  person: string;
  agent: string;
  // The number of the voice the person's words are said in.
  voice?: number;
  // The message the person's words are kept as; none while they are being said.
  messageId?: ExactMessageId;
}

/** Who spoke in this talk: each voice by its number, and the voice of each message a part left. */
export interface TalkVoices {
  voices: ReadonlyMap<number, LiveVoice>;
  lines: ReadonlyMap<ExactMessageId, number>;
}

export type TalkFailure = "open" | "turn" | "voice" | "mic";

export type SpeechPhase = Extract<BotEvent, { type: "voice-briefing" }>["phase"];

export interface TalkDeps {
  // Called as the button is pressed, so that the microphone and the sound are asked for in that press.
  open: (handlers: EarHandlers) => Promise<{ ears: TalkEars; speaker: TalkSpeaker }>;
  // A new socket of the talk switched on at `since`.
  socket: (since: number) => TalkSocket;
  soundUrl: (briefingId: number) => string;
  waits: () => TalkWaits | undefined;
  now: () => number;
  // Runs once after a while; answers how to call that off.
  after: (ms: number, run: () => void) => () => void;
  changed: (state: LiveState) => void;
  timed: (times: LiveTimes) => void;
  caption: (captions: Captions) => void;
  voiced?: (voices: TalkVoices) => void;
  // `reason` is the voice engine's code where a chosen speech service failed.
  failed: (what: TalkFailure, error: unknown, reason?: string) => void;
}

/** The stages of the answer last heard, and the words it answered. */
export type LiveTimes = LiveStages & { messageId: ExactMessageId | null };

// One spoken line of the agent's, waiting or playing.
interface Line {
  id: number;
  // When it was told of.
  at: number;
  sounded: boolean;
  // The words last kept when it was told of.
  answers: ExactMessageId | null;
}

// A line that began to sound at `at`, its first sound held `playMs` before it, which the server is yet to be told.
interface Sounding {
  at: number;
  playMs: number;
  answers: ExactMessageId | null;
}

// What an open talk holds.
interface Open {
  ears: TalkEars;
  speaker: TalkSpeaker;
  link: LiveLink;
  feed: MicFeed;
  since: number;
}

export class LiveTalk {
  state: LiveState = "off";
  private on: Open | null = null;
  private opening = false;
  // Something is being said that the engine has not told the end of, over which nothing is spoken.
  private holding = false;
  private hushed = false;
  // The engine hears a part being said.
  private hearing = false;
  // Calls off the wait for the engine to hear the voice the browser heard begin.
  private unheard: (() => void) | null = null;
  // Words were told as spoken over the line, and no part has taken them yet.
  private overTold = false;
  private voicedAt = -Infinity;
  private line: Line | null = null;
  private queued: Line[] = [];
  private readonly told = new Set<number>();
  // The room's message each spoken line stands under, as far as it has been named.
  private readonly named = new Map<number, ExactMessageId>();
  private said: SaidMessage[] = [];
  private captions: Captions = { person: "", agent: "" };
  // The person's words of the last part kept, shown again where what came after was nothing.
  private kept: Pick<Captions, "person" | "voice" | "messageId"> = { person: "" };
  private readonly voices = new Map<number, LiveVoice>();
  private readonly lines = new Map<ExactMessageId, number>();
  // The voice numbers a part told as settled.
  private readonly settledVoices = new Set<number>();
  // The message the last part was kept as.
  private part: ExactMessageId | null = null;
  // The lines taken back or deleted, by their messages.
  private readonly gone = new Set<ExactMessageId>();
  // The messages whose sound was told as not made, so a line of theirs breaking off is not told of again.
  private readonly silent = new Set<ExactMessageId>();
  private readonly unreported = new Map<number, Sounding>();
  // What each line told as sounded answered, until the server tells its stages.
  private readonly awaiting = new Map<ExactMessageId, ExactMessageId | null>();
  // `heard` once the engine was hearing a part of what the closing talk said.
  private closing: { link: LiveLink; heard: boolean; calledOff: () => void } | null = null;
  // Moves as the talk is turned off, so that what was under way for it is dropped.
  private run = 0;

  constructor(private readonly deps: TalkDeps) {}

  async start(): Promise<void> {
    if (this.state !== "off" || this.opening) return;

    const run = ++this.run;
    const since = this.deps.now();

    this.opening = true;

    try {
      const opened = await this.deps.open({
        frame: (samples, voiced) => {
          if (run !== this.run || this.on === null) return;
          if (voiced) this.voicedAt = this.deps.now();

          this.on.feed.frame(samples);
        },
        started: () => {
          if (run === this.run) this.started();
        },
        failed: (error) => {
          if (run !== this.run) return;

          this.stop();
          this.deps.failed("mic", error);
        }
      });

      if (run !== this.run) {
        opened.ears.close();
        opened.speaker.close();

        return;
      }

      const link = new LiveLink({
        socket: () => this.deps.socket(since),
        after: this.deps.after,
        event: (event) => this.event(link, event),
        broke: () => {
          if (run === this.run) this.deafened();
        },
        lost: (code) => {
          if (run !== this.run) return this.closed(link);

          this.stop();
          this.deps.failed("turn", code ?? "lost", code);
        }
      });
      const feed = new MicFeed((samples) => link.sound(samples));

      this.on = { ears: opened.ears, speaker: opened.speaker, link, feed, since };
      this.move("listening");
    } catch (error) {
      if (run === this.run) this.deps.failed("open", error);
    } finally {
      if (run === this.run) this.opening = false;
    }
  }

  stop(): void {
    const on = this.on;

    this.run++;
    this.opening = false;
    this.on = null;

    if (on !== null) {
      const patienceMs = (this.deps.waits() ?? LIVE_WAITS).patienceMs;
      const waiting = this.hearing || this.holding || this.deps.now() - this.voicedAt < patienceMs;

      on.ears.close();
      on.speaker.close();
      on.feed.quiet();

      // What was just said is still being cut into its part, which only an open socket keeps.
      if (waiting) {
        this.closed(this.closing?.link);
        // A voice just heard may be a part the engine has not opened yet, whose end alone closes the talk.
        this.closing = { link: on.link, heard: this.hearing && !this.sounding(), calledOff: this.deps.after(LIVE_CLOSING_MS, () => this.closed(on.link)) };
        on.link.sound(new Int16Array((patienceMs + PAST_PATIENCE_MS) * PER_MS));
      } else {
        on.link.close();
      }
    }

    this.unheard?.();
    this.unheard = null;
    this.hearing = false;
    this.overTold = false;
    this.voicedAt = -Infinity;
    this.holding = false;
    this.hushed = false;
    this.line = null;
    this.queued = [];
    this.told.clear();
    this.named.clear();
    this.part = null;
    this.gone.clear();
    this.silent.clear();
    this.unreported.clear();
    this.awaiting.clear();
    this.kept = { person: "" };
    this.voices.clear();
    this.lines.clear();
    this.settledVoices.clear();
    this.tellVoices();
    this.caption({ person: "", agent: "" });
    this.move("off");
  }

  /** The room's messages as they stand, among which the words of a spoken line are. */
  heard(messages: SaidMessage[]): void {
    this.said = messages;
    this.withdraw(messages.flatMap((one) => (one.messageId !== null && one.deletedAt != null ? [one.messageId] : [])));
    this.showSpoken();
  }

  /** The voice engine stopped these briefings: those not heard yet are not played. */
  stopped(briefingIds: readonly number[]): void {
    for (const id of briefingIds) this.told.add(id);

    this.discard((line) => !line.sounded && briefingIds.includes(line.id));
  }

  /** Words of this room's were not said aloud (`speech-unsaid`): a line of that message not heard yet is let go. */
  unsaid(messageId: ExactMessageId | null, code: string): void {
    if (this.on === null) return;

    this.deps.failed("voice", code, code);

    if (messageId === null) return;

    this.silent.add(messageId);
    this.discard((line) => !line.sounded && this.named.get(line.id) === messageId);
  }

  /** What the voice engine told of one of this room's briefings. */
  speech(phase: SpeechPhase, voice: VoiceBriefing): void {
    const on = this.on;

    if (on === null || voice.kind !== "speech" || !voice.plays) return;

    if (voice.messageId !== null) {
      this.named.set(voice.id, voice.messageId);
      this.report(voice.id);
      this.discard(this.taken);
      this.showSpoken();
    }

    if (voice.state === "stopped") return this.stopped([voice.id]);

    const stands = phase === "sounding" || (phase === "ended" && voice.state === "done" && (voice.soundAt ?? 0) >= on.since - SINCE_MARGIN_MS);

    if (!stands || this.told.has(voice.id)) return;

    this.told.add(voice.id);
    this.queued.push({ id: voice.id, at: this.deps.now(), sounded: false, answers: this.part });
    this.discard(this.taken);
    this.next();
  }

  private withdraw(messageIds: readonly ExactMessageId[]): void {
    for (const messageId of messageIds) this.gone.add(messageId);

    this.discard(this.taken);
  }

  private readonly taken = (line: Line): boolean => {
    const messageId = this.named.get(line.id);

    return messageId !== undefined && this.gone.has(messageId);
  };

  // Lets the lines go, the one sounding or held among them.
  private discard(goes: (line: Line) => boolean): void {
    const on = this.on;

    if (on === null) return;

    this.queued = this.queued.filter((line) => !goes(line));

    if (this.line === null || !goes(this.line)) return;

    on.speaker.stop();
    this.line = null;
    this.hushed = false;
    this.move("listening");
    this.next();
  }

  private started(): void {
    const on = this.on;

    if (on === null) return;

    on.feed.pass();
    this.holding = true;

    if (!this.hearing) this.awaitHearing();
    if (this.line === null || this.hushed) return;

    this.hushed = true;
    on.speaker.hush();
    this.over(on);
    this.move("listening");
  }

  // A voice the engine does not hear in time was no speech.
  private awaitHearing(): void {
    this.unheard?.();
    this.unheard = this.deps.after(LIVE_PART_MS, () => {
      this.unheard = null;
      this.settle();
    });
  }

  // A new socket hears from the start, and tells nothing of the parts the broken one heard.
  private deafened(): void {
    this.hearing = false;

    if (this.holding) this.awaitHearing();
  }

  // Tells the server what of the agent's voice is being spoken over.
  private over({ link, speaker }: Open): void {
    if (this.line === null || !this.line.sounded) return;

    const messageId = this.named.get(this.line.id);

    this.overTold = true;
    link.word({ type: "over" });

    if (messageId !== undefined) link.word({ type: "cut", messageId, seconds: Math.round(speaker.heardSeconds() * 10) / 10 });
  }

  private event(link: LiveLink, event: LiveSocketEvent): void {
    const on = this.on;

    if (on === null || on.link !== link) return this.closingEvent(link, event);

    if (event.type === "speaking") {
      this.hearing = event.on;

      if (event.on) {
        this.holding = true;
        this.unheard?.();
        this.unheard = null;
      } else if (this.unheard === null) {
        // A voice still awaited, or sounding now, is not the one whose end this tells.
        if (this.sounding()) this.awaitHearing();
        else this.settle();
      }
    } else if (event.type === "partial") {
      this.meet(event.voice);

      if (event.text !== "") this.caption({ agent: this.captions.agent, person: event.text, voice: event.voice?.number });
    } else if (event.type === "part") {
      this.meetPart(event.voice, event.messageId);
      this.withdraw(event.withdrawn);
      this.answered(on, event);
    } else if (event.type === "stages") {
      const answers = this.awaiting.get(event.messageId);

      if (answers !== undefined) this.deps.timed({ ...event.stages, messageId: answers });
    } else if (event.type === "failed") {
      // A talk whose pauses cannot be judged still cuts its parts at the patience.
      if (event.code === "turn-unjudged") return;

      // A socket about to close says why once it is given up.
      if (event.to !== undefined || event.reason !== undefined) this.deps.failed("turn", event.code, event.reason);
    }
  }

  private closingEvent(link: LiveLink, event: LiveSocketEvent): void {
    const closing = this.closing;

    if (closing?.link !== link || event.type !== "speaking") return;

    if (event.on) closing.heard = true;
    else if (closing.heard) this.closed(link);
  }

  // A voice the browser hears now, or heard within the pause the engine judges a part by.
  private sounding(): boolean {
    return this.deps.now() - this.voicedAt < (this.deps.waits() ?? LIVE_WAITS).silenceMs;
  }

  // What a part tells of its voice. Parts come in order, unlike the guesses made of the words so far.
  private meetPart(voice: LiveVoice | null, messageId: ExactMessageId | null): void {
    if (voice === null) return;

    // Nothing a part settled comes undone, so this number was given again: the engine started over.
    if (!voice.settled && this.settledVoices.delete(voice.number)) {
      this.voices.delete(voice.number);

      for (const [line, number] of this.lines) if (number === voice.number) this.lines.delete(line);
    }

    if (voice.settled) this.settledVoices.add(voice.number);
    if (messageId !== null) this.lines.set(messageId, voice.number);

    this.meet(voice);
  }

  // What is now told of a voice; a name once told stays.
  private meet(voice: LiveVoice | null): void {
    if (voice === null) return;

    const before = this.voices.get(voice.number);
    const speaker = voice.speaker ?? before?.speaker ?? null;

    this.voices.set(voice.number, { number: voice.number, speaker, unknown: speaker === null ? (voice.unknown ?? before?.unknown ?? null) : null, settled: voice.settled });
    this.tellVoices();
  }

  private tellVoices(): void {
    this.deps.voiced?.({ voices: new Map(this.voices), lines: new Map(this.lines) });
  }

  // A part was told. The engine tells that nothing more is being said only after it.
  private answered(on: Open, event: Extract<LiveSocketEvent, { type: "part" }>): void {
    const kept = event.messageId !== null;

    if (event.messageId !== null) {
      this.kept = { person: event.text, voice: event.voice?.number, messageId: event.messageId };
      this.part = event.messageId;
    }

    this.caption({ agent: this.captions.agent, ...this.kept });
    this.overTold = false;

    // A line not heard yet is not one that was spoken over: it waits for the quiet.
    if (kept && this.hushed && this.line?.sounded === true) {
      // Spoken over in words: the rest of that line is let go.
      this.hushed = false;
      this.line = null;
      on.speaker.stop();
    } else if (this.hushed && this.holding) {
      // The part took what was said of the line, which the words still being said are over too.
      this.over(on);
    }

    this.goOn(on);
  }

  // Nothing more is being said.
  private settle(): void {
    const on = this.on;

    if (on === null) return;

    this.holding = false;

    // Words told as over the line that no part took would mark a later one.
    if (this.overTold) on.link.word({ type: "uncut" });

    this.overTold = false;
    this.caption({ agent: this.captions.agent, ...this.kept });
    this.goOn(on);
  }

  private goOn(on: Open): void {
    if (this.holding) return;

    if (!this.hushed) return this.next();

    this.hushed = false;
    on.speaker.resume();

    if (this.line?.sounded === true) this.move("speaking");
  }

  private next(): void {
    const on = this.on;

    if (on === null || this.holding || this.line !== null) return;

    const line = this.queued.shift();

    if (line === undefined) return;

    const run = this.run;
    const done = (): void => {
      if (run !== this.run || this.line !== line) return;

      this.line = null;
      this.move("listening");
      this.next();
    };

    this.line = line;
    on.speaker.play(this.deps.soundUrl(line.id), {
      sounding: () => {
        if (run !== this.run || this.line !== line || this.hushed) return;

        if (!line.sounded) {
          line.sounded = true;
          this.showSpoken();
          const now = this.deps.now();

          this.unreported.set(line.id, { at: now, playMs: now - line.at, answers: line.answers });
          this.report(line.id);
        }

        this.move("speaking");
      },
      ended: done,
      failed: (error) => {
        const messageId = this.named.get(line.id);

        if (run === this.run && this.line === line && (messageId === undefined || !this.silent.has(messageId))) this.deps.failed("voice", error);

        done();
      }
    });
  }

  // Told once the line's message is named, however long after it began to sound.
  private report(briefingId: number): void {
    const sounding = this.unreported.get(briefingId);
    const messageId = this.named.get(briefingId);

    if (this.on === null || sounding === undefined || messageId === undefined) return;

    this.unreported.delete(briefingId);
    this.awaiting.set(messageId, sounding.answers);
    this.on.link.word({ type: "sounded", messageId, agoMs: this.deps.now() - sounding.at, playMs: sounding.playMs });
  }

  private showSpoken(): void {
    if (this.line === null || !this.line.sounded) return;

    const messageId = this.named.get(this.line.id);
    const said = messageId === undefined ? undefined : this.said.find((one) => one.messageId === messageId);
    const words = said === undefined ? "" : withoutMark(said).words;

    if (words !== this.captions.agent) this.caption({ ...this.captions, agent: words });
  }

  private closed(link: LiveLink | undefined): void {
    const closing = this.closing;

    if (closing === null || closing.link !== link) return;

    this.closing = null;
    closing.calledOff();
    closing.link.close();
  }

  private caption(captions: Captions): void {
    this.captions = captions;
    this.deps.caption(captions);
  }

  private move(state: LiveState): void {
    if (this.state === state) return;

    this.state = state;
    if (state === "speaking") this.on?.feed.hold();
    else this.on?.feed.quiet();

    this.on?.ears.speaking(state === "speaking");
    this.deps.changed(state);
  }
}

export function bytesOf(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));
}
