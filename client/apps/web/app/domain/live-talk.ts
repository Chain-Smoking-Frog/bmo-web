import type { LiveTalkLine } from "#shared/live-talk";
import type { Translate } from "#shared/wording";
import type { ExactMessageId } from "#shared/types";

// A live talk in the browser (docs/web.md, 「Live talk」): what is heard, said and cut, with the ends of a turn, the
// road to the console's server and the sound's player handed in.

export type LiveState = "off" | "listening" | "thinking" | "speaking";

/** How long a pause stands before the judge is asked whether what was said is whole. */
export const LIVE_ASK_MS = 300;
/** The least a pause stands before what was said is taken as whole where no judgement came. */
export const LIVE_SILENCE_MS = 600;
/** How long a pause stands, by default, where the judge finds what was said unfinished. */
export const LIVE_PATIENCE_MS = 2_000;
// The judge hears the last eight seconds, at the detector's 16 kHz.
export const LIVE_JUDGE_SAMPLES = 8 * 16_000;
// A voice over the agent's sound shorter than this is let pass.
const LIVE_PASSING_MS = 500;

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

// The receiver reads the lines of a talk from the moment it began by its own clock, which the browser's may run ahead of.
export const SINCE_MARGIN_MS = 60_000;

/** What tells when a turn is spoken: the microphone and the voice detector on it. */
export interface TurnEars {
  // While the agent's sound is heard, what counts as a voice beginning asks for more, so that sound does not cut itself.
  speaking: (on: boolean) => void;
  close: () => void;
}

/** What a finished turn held: the pause behind it, the speech in it, and what judging its end took. */
export interface SpokenTurn {
  silentMs: number;
  speechMs: number;
  judgeMs: number | null;
}

export interface EarHandlers {
  // A voice that is surely speech has begun.
  started: () => void;
  // The turn is over.
  ended: (recording: Blob, spoken: SpokenTurn) => void;
  // What sounded like a voice was none, and nothing said before it is held.
  dropped: () => void;
  failed: (error: unknown) => void;
}

export interface TalkRoad {
  // `over` where it was said while the agent was thinking or its answer sounded.
  turn: (recording: Blob, since: number, over: boolean, signal: AbortSignal) => Promise<AsyncIterable<LiveTalkLine>>;
  // A message of the room said aloud; null where it is another agent's.
  speech: (messageId: ExactMessageId, signal: AbortSignal) => Promise<AsyncIterable<LiveTalkLine> | null>;
  cut: (messageId: ExactMessageId, text: string) => Promise<ExactMessageId | null>;
}

export interface TalkPlayer {
  // A piece of a sentence's sound, played after what stands before it; answers how long until it is heard.
  play: (sentence: number, text: string, sound: Uint8Array) => number;
  drained: () => Promise<void>;
  // Holds all sound where it stands, and lets it go on from there.
  hush: () => void;
  resume: () => void;
  // Stops all sound; answers the sentences that had begun to be heard, a half-heard one among them.
  stop: () => string[];
  close: () => void;
}

/** A room's message an agent wrote, as far as a talk needs it. */
export interface SaidMessage {
  messageId: ExactMessageId;
  sentAt: number;
  agent?: boolean;
  // An agent's progress or notice line, which is not read aloud unprompted.
  thinking?: boolean;
  notice?: boolean;
}

/** The last words of each side of a talk, as a screen shows them. */
export interface Captions {
  person: string;
  agent: string;
}

export type TalkFailure = "open" | "turn" | "answer" | "voice" | "mic";

export interface TalkDeps {
  // Called as the button is pressed, so that the microphone and the sound are asked for in that press.
  open: (handlers: EarHandlers) => Promise<{ ears: TurnEars; player: TalkPlayer }>;
  road: TalkRoad;
  now: () => number;
  changed: (state: LiveState) => void;
  timed: (times: LiveTimes) => void;
  caption: (captions: Captions) => void;
  // `reason` is the voice engine's code where a chosen speech service failed.
  failed: (what: TalkFailure, error: unknown, reason?: string) => void;
}

/** What one turn took, from the end of speech to the first sound, part by part. */
export interface LiveTimes {
  silenceMs: number;
  // The part of the silence taken to judge the turn over; none where nothing judged it.
  judgeMs: number | null;
  hearMs: number;
  sentenceMs: number;
  voiceMs: number;
  playMs: number;
  totalMs: number;
  // The words the turn was kept as.
  messageId: ExactMessageId | null;
}

interface Turn {
  abort: AbortController;
  messageId: ExactMessageId | null;
  // Broken into: nothing more of it sounds, and it is let go once its words are kept.
  superseded: boolean;
  // A message read off the room, which has no live turn of its own to cut.
  readAloud: boolean;
  handed: boolean;
  // The sentence whose sound is arriving.
  sentence: string;
  // Settles once the receiver has said it kept the words, or never will.
  kept: PromiseWithResolvers<void>;
}

const newTurn = (readAloud: boolean): Turn => ({
  abort: new AbortController(),
  messageId: null,
  superseded: false,
  readAloud,
  handed: false,
  sentence: "",
  kept: Promise.withResolvers<void>()
});

// The lines by which a turn's own answer starts.
const ANSWERING: ReadonlySet<LiveTalkLine["type"]> = new Set(["words", "sentence", "sound", "handed"]);

// The answers turns handed to the agent's own round, still to come.
interface Awaited {
  // The words handed on and not yet answered, oldest first: no answer stands before the first of them in time.
  turns: ExactMessageId[];
  tried: Set<ExactMessageId>;
  // The times so far of the newest turn that sounded nothing, which its answer's first sound completes.
  unsounded: Unsounded | null;
}

interface Unsounded {
  messageId: ExactMessageId;
  silenceMs: number;
  judgeMs: number | null;
  sentAt: number;
  heardAt: number;
}

export class LiveTalk {
  state: LiveState = "off";
  private ears: TurnEars | null = null;
  private player: TalkPlayer | null = null;
  private opening = false;
  private since = 0;
  private turn: Turn | null = null;
  private awaited: Awaited | null = null;
  // The person is speaking, over which nothing is read aloud.
  private voicing = false;
  // The voice now heard began while the agent was thinking or its answer sounded.
  private over = false;
  // The voice now heard began while the agent's answer sounded.
  private overSound = false;
  // The player's sound is held for a voice.
  private held = false;
  // Turns said over the agent and not yet answered, oldest first, which leave what stands until they are.
  private readonly aside = new Set<Turn>();
  private said: SaidMessage[] = [];
  private readonly answered = new Set<ExactMessageId>();
  // The messages standing as the talk started, and those read aloud with no turn handed on.
  private readonly known = new Set<ExactMessageId>();
  private readonly unprompted = new Set<ExactMessageId>();
  private cutting: Promise<unknown> = Promise.resolve();
  private captions: Captions = { person: "", agent: "" };
  // Moves as the talk is turned off, so that what was under way for it is dropped.
  private run = 0;

  constructor(private readonly deps: TalkDeps) {}

  async start(): Promise<void> {
    if (this.state !== "off" || this.opening) return;

    const run = ++this.run;

    this.opening = true;
    this.since = this.deps.now() - SINCE_MARGIN_MS;
    this.known.clear();
    this.unprompted.clear();
    for (const one of this.said) this.known.add(one.messageId);

    try {
      const opened = await this.deps.open({
        started: () => {
          if (run !== this.run) return;

          this.voicing = true;

          // An answer being fetched to be read stands while the talk still listens.
          if (this.state === "listening" && this.turn === null) return;

          this.over = true;

          if (this.state === "speaking") {
            this.overSound = true;
            this.held = true;
            this.player?.hush();
            this.tune();
          }
        },
        ended: (recording, spoken) => {
          if (run !== this.run) return;

          const over = this.over;
          const passing = this.overSound && spoken.speechMs < LIVE_PASSING_MS;

          this.voicing = false;
          this.over = false;
          this.overSound = false;

          if (passing) this.letOn();
          else void this.take(recording, spoken, over);
        },
        dropped: () => {
          if (run !== this.run) return;

          this.voicing = false;
          this.over = false;
          this.overSound = false;
          this.letOn();
        },
        failed: (error) => {
          if (run !== this.run) return;

          this.stop();
          this.deps.failed("mic", error);
        }
      });

      if (run !== this.run) {
        opened.ears.close();
        opened.player.close();

        return;
      }

      this.ears = opened.ears;
      this.player = opened.player;
      this.move("listening");
    } catch (error) {
      if (run === this.run) this.deps.failed("open", error);
    } finally {
      if (run === this.run) this.opening = false;
    }
  }

  stop(): void {
    this.overtake();
    this.breakIn();
    this.run++;
    this.opening = false;
    this.awaited = null;
    this.voicing = false;
    this.over = false;
    this.overSound = false;
    this.held = false;
    this.answered.clear();
    this.known.clear();
    this.unprompted.clear();
    this.ears?.close();
    this.player?.close();
    this.ears = null;
    this.player = null;
    this.caption({ person: "", agent: "" });
    this.move("off");
  }

  /** The room's messages as they stand, among which a handed turn's answer comes. */
  heard(messages: SaidMessage[]): void {
    this.said = messages;
    void this.readAwaited();
  }

  private caption(captions: Captions): void {
    this.captions = captions;
    this.deps.caption(captions);
  }

  // A sentence about to sound: the first of a turn's takes the agent's line, the rest follow it.
  private voiced(turn: Turn, text: string): void {
    this.caption({ ...this.captions, agent: turn.sentence === "" ? text : `${this.captions.agent} ${text}` });
    turn.sentence = text;
  }

  private move(state: LiveState): void {
    if (this.state === state) return;

    this.state = state;
    this.tune();
    this.deps.changed(state);
  }

  // An answer sounding under a voice said over the agent is held for it.
  private aloud(): void {
    if (this.over) {
      this.held = true;
      this.player?.hush();
    }

    this.move("speaking");
  }

  // A voice need be surer only while sound is heard, and never partway through one.
  private tune(): void {
    this.ears?.speaking(this.state === "speaking" && !this.held && !this.voicing);
  }

  // The answer held for a voice goes on, unless a voice or words not yet answered still stand over it.
  private letOn(): void {
    if (this.voicing || this.aside.size > 0) return;

    this.held = false;
    this.player?.resume();

    if (this.state === "thinking" && this.turn === null) this.move("listening");

    this.tune();
    void this.readAwaited();
  }

  // Words not yet answered that were said before `newer`, or all of them, are let go, now or once they are kept.
  private overtake(newer?: Turn): void {
    for (const turn of this.aside) {
      if (turn === newer) break;

      this.aside.delete(turn);
      turn.superseded = true;

      if (turn.messageId !== null) this.letGo(turn, []);
    }
  }

  // Words said over the agent are answered: they take the place of what stands.
  private takeOver(turn: Turn): void {
    this.overtake(turn);
    this.aside.delete(turn);
    this.breakIn();
    this.turn = turn;
    this.move("thinking");
  }

  // The person speaks over the agent: the sound stops, and the answer under way keeps what was heard of it.
  private breakIn(): void {
    const turn = this.turn;

    if (turn === null) return;

    this.turn = null;
    this.held = false;
    turn.superseded = true;

    const heard = this.player?.stop() ?? [];

    if (turn.handed) this.expect(turn);

    if (turn.readAloud) {
      turn.abort.abort();
    } else if (turn.messageId !== null) {
      this.letGo(turn, heard);
    } else {
      // Its words are not kept yet: it is let go once they are, and the next turn waits for that.
      this.cutting = Promise.all([this.cutting, turn.kept.promise]);
    }
  }

  private expect(turn: Turn): void {
    if (turn.messageId === null) return;

    this.awaited ??= { turns: [], tried: new Set(), unsounded: null };
    this.awaited.turns.push(turn.messageId);
  }

  // One answer answers every turn handed on before it was written.
  private settled(answer: SaidMessage): void {
    const awaited = this.awaited;

    if (awaited === null) return;

    awaited.turns = awaited.turns.filter((id) => {
      const words = this.said.find((one) => one.messageId === id);

      return words === undefined || words.sentAt > answer.sentAt;
    });

    if (awaited.turns.length === 0) this.awaited = null;
  }

  private letGo(turn: Turn, heard: string[]): void {
    turn.abort.abort();

    const messageId = turn.messageId;

    if (messageId === null) return;

    this.cutting = this.cutting
      .then(() => this.deps.road.cut(messageId, heard.join(" ")))
      .then((answerId) => {
        if (answerId !== null) this.answered.add(answerId);
      })
      .catch((error: unknown) => this.deps.failed("answer", error));
  }

  private async take(recording: Blob, { silentMs, judgeMs }: SpokenTurn, over: boolean): Promise<void> {
    // An answer read after newer words no longer times the older ones.
    if (this.awaited !== null) this.awaited.unsounded = null;

    const turn = newTurn(false);
    const run = this.run;
    const sentAt = this.deps.now();
    let heardAt: number | null = null;
    let server: { sentenceMs: number; voiceMs: number } = { sentenceMs: 0, voiceMs: 0 };
    let sounded = false;
    let ended = false;
    let said = "";
    const show = (): void => {
      if (said !== "") this.caption({ person: said, agent: "" });
    };

    // What goes before this turn: the cuts and the words still to be kept, those of the turn that stands among them.
    const standing = this.turn;
    const before = standing === null || standing.readAloud ? this.cutting : Promise.all([this.cutting, standing.kept.promise]);

    if (over) {
      // It breaks into nothing until its own answer starts, and whatever comes after it waits for its words to be kept.
      this.aside.add(turn);
      this.cutting = Promise.all([before, turn.kept.promise]);
      this.tune();

      if (standing === null) this.move("thinking");
    } else {
      this.turn = turn;
      this.move("thinking");
    }

    try {
      await before;

      const lines = await this.deps.road.turn(recording, this.since, over, turn.abort.signal);

      for await (const line of lines) {
        if (line.type === "heard") {
          heardAt = this.deps.now();
          turn.messageId = line.messageId;

          if (turn.superseded || run !== this.run) {
            this.letGo(turn, []);
            turn.kept.resolve();

            return;
          }

          if (line.messageId === null && this.aside.delete(turn)) {
            turn.kept.resolve();
            this.letOn();

            return;
          }
        }

        turn.kept.resolve();

        if (turn.superseded || run !== this.run) continue;

        if (this.aside.has(turn) && ANSWERING.has(line.type)) {
          this.takeOver(turn);
          show();
        }

        if (line.type === "heard") {
          said = line.messageId === null ? "" : line.text;

          // Words still waiting on their answer take the person's line alone.
          if (!this.aside.has(turn)) show();
          else this.caption({ ...this.captions, person: said });
        } else if (line.type === "handed") {
          turn.handed = true;
        } else if (line.type === "timing") {
          server = { sentenceMs: line.sentenceMs ?? 0, voiceMs: line.voiceMs };
        } else if (line.type === "sentence") {
          this.voiced(turn, line.text);
        } else if (line.type === "sound") {
          const untilMs = this.player!.play(line.index, turn.sentence, bytesOf(line.data));

          if (!sounded) {
            const hearMs = (heardAt ?? sentAt) - sentAt;
            const totalMs = silentMs + (this.deps.now() - sentAt) + untilMs;

            sounded = true;
            this.aloud();
            this.deps.timed({
              silenceMs: silentMs,
              judgeMs,
              hearMs,
              ...server,
              playMs: Math.max(0, totalMs - silentMs - hearMs - server.sentenceMs - server.voiceMs),
              totalMs,
              messageId: turn.messageId
            });
          }
        } else if (line.type === "ended") {
          ended = true;
          turn.handed = line.handed;

          if (line.answerId !== null) this.answered.add(line.answerId);
        } else if (line.type === "failed") {
          ended = true;
          turn.handed = line.handed;

          if (line.answerId !== null) this.answered.add(line.answerId);

          // A chosen service's failure is said even where the turn was handed on.
          if (!line.handed || line.reason !== undefined) this.deps.failed(line.code === "voice" ? "voice" : "answer", line.code, line.reason);
        }
      }

      if (!ended && !turn.superseded && run === this.run) this.deps.failed("answer", "cut");
    } catch (error) {
      if (!turn.abort.signal.aborted && run === this.run) this.deps.failed("turn", error);
    }

    turn.kept.resolve();

    // Never answered: what it was said over goes on.
    if (this.aside.delete(turn)) {
      this.letOn();

      return;
    }

    if (turn.superseded || run !== this.run) return;

    if (turn.handed) {
      this.expect(turn);

      if (!sounded && turn.messageId !== null && this.awaited !== null) {
        this.awaited.unsounded = { messageId: turn.messageId, silenceMs: silentMs, judgeMs, sentAt, heardAt: heardAt ?? sentAt };
      }
    }

    await this.finish(turn);
  }

  // The turn's sound has all been played, or was broken into: listen again, a handed answer still to come or not.
  private async finish(turn: Turn): Promise<void> {
    await this.player?.drained();

    if (this.turn !== turn) return;

    this.turn = null;
    this.move(this.aside.size === 0 ? "listening" : "thinking");
    await this.readAwaited();
  }

  // Whether something stands that nothing is read over.
  private busy(): boolean {
    return this.turn !== null || this.voicing || this.aside.size > 0 || this.state === "off";
  }

  private async readAwaited(): Promise<void> {
    if (this.busy()) return;

    const awaited = this.awaited;
    let message: SaidMessage | undefined;

    if (awaited !== null) {
      const handed = this.said.find((one) => one.messageId === awaited.turns[0]);

      if (handed === undefined) return;

      message = this.said.find(
        (one) => one.agent === true && one.sentAt >= handed.sentAt && !this.answered.has(one.messageId) && !awaited.tried.has(one.messageId)
      );
    }

    if (message === undefined) {
      const run = this.run;

      // A cut turn's answer lands among the answered before anything is chosen.
      await this.cutting;

      if (run !== this.run || this.busy()) return;

      message = this.said.find(
        (one) =>
          one.agent === true &&
          one.thinking !== true &&
          one.notice !== true &&
          !this.known.has(one.messageId) &&
          !this.answered.has(one.messageId) &&
          !this.unprompted.has(one.messageId) &&
          !(awaited?.tried.has(one.messageId) ?? false)
      );

      if (message === undefined) return;
    }

    awaited?.tried.add(message.messageId);
    this.unprompted.add(message.messageId);

    const turn = newTurn(true);
    const run = this.run;

    this.turn = turn;

    let settled = false;
    const settle = (): void => {
      if (!settled) this.settled(message);

      settled = true;
    };

    const askedAt = this.deps.now();

    try {
      const lines = await this.deps.road.speech(message.messageId, turn.abort.signal);

      if (lines !== null) {
        for await (const line of lines) {
          if (turn.superseded || run !== this.run) break;

          if (line.type === "sentence") {
            this.voiced(turn, line.text);
          } else if (line.type === "sound") {
            settle();
            const untilMs = this.player!.play(line.index, turn.sentence, bytesOf(line.data));

            this.aloud();
            if (awaited !== null) this.timeAnswer(awaited, message, askedAt, untilMs);
          } else if (line.type === "ended") {
            settle();
          } else if (line.type === "failed") {
            settle();
            this.deps.failed("voice", line.code, line.reason);
          }
        }
      }
    } catch (error) {
      if (!turn.abort.signal.aborted && run === this.run) this.deps.failed("voice", error);
    }

    if (turn.superseded) {
      // Broken into while it was still being fetched, it is read no more.
      settle();

      return;
    }

    if (run === this.run) await this.finish(turn);
  }

  // The first sound of the answer to a turn that sounded nothing is that turn's first sound.
  private timeAnswer(awaited: Awaited, answer: SaidMessage, askedAt: number, untilMs: number): void {
    const turn = awaited.unsounded;

    if (turn === null) return;

    const words = this.said.find((one) => one.messageId === turn.messageId);

    // An answer standing before the turn's words answers an earlier turn.
    if (words === undefined || answer.sentAt < words.sentAt) return;

    awaited.unsounded = null;
    this.deps.timed({
      silenceMs: turn.silenceMs,
      judgeMs: turn.judgeMs,
      hearMs: turn.heardAt - turn.sentAt,
      sentenceMs: askedAt - turn.heardAt,
      voiceMs: this.deps.now() - askedAt,
      playMs: untilMs,
      totalMs: turn.silenceMs + (this.deps.now() - turn.sentAt) + untilMs,
      messageId: turn.messageId
    });
  }
}

export function bytesOf(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));
}
