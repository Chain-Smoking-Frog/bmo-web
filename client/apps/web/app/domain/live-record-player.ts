import { bytesOf } from "./live-talk";
import { soundOutput, talkPlayer, talkRoad } from "./live-talk-device";
import { mediaUrl, playAlone } from "./player";

import type { TalkPlayer, TalkRoad } from "./live-talk";
import type { FeedItem } from "./room";
import type { ExactMessageId } from "#shared/types";

// A live talk's record heard again from a line on (docs/web.md, 「Live talk」): a line that kept its recording plays
// it, any other is said again by the voice, and a line with neither is passed over.

/** What the replay sounds through. */
export interface ReplayDevice {
  // Plays a recording to its end, or until the signal aborts; rejects where it cannot be played.
  recording: (url: string, signal: AbortSignal) => Promise<void>;
  // The said-again lines' player.
  player: TalkPlayer;
  hush: () => void;
  resume: () => void;
  close: () => void;
}

export interface ReplayDeps {
  // Called in the press that starts the replay, which is when a phone allows sound.
  open: () => ReplayDevice;
  speech: TalkRoad["speech"];
  recordingUrl: (messageId: ExactMessageId, attachmentId: number) => string;
  changed: (current: string | null, playing: boolean) => void;
}

export class LiveRecordPlayer {
  // The key of the line the replay stands at; null where none is on.
  current: string | null = null;
  playing = false;
  private device: ReplayDevice | null = null;
  private step: AbortController | null = null;

  constructor(private readonly deps: ReplayDeps) {}

  play(rows: readonly FeedItem[], from: number): void {
    this.halt();
    this.device ??= this.deps.open();
    this.device.resume();
    this.step = new AbortController();
    this.playing = true;
    void this.walk(rows, from, this.device, this.step.signal);
  }

  pause(): void {
    if (!this.playing) return;

    this.playing = false;
    this.device?.hush();
    this.deps.changed(this.current, false);
  }

  resume(): void {
    if (this.playing || this.current === null) return;

    this.playing = true;
    this.device?.resume();
    this.deps.changed(this.current, true);
  }

  stop(): void {
    if (this.device === null) return;

    this.halt();
    this.device.close();
    this.device = null;
    this.current = null;
    this.playing = false;
    this.deps.changed(null, false);
  }

  private halt(): void {
    this.step?.abort();
    this.step = null;
    this.device?.player.stop();
  }

  private async walk(rows: readonly FeedItem[], from: number, device: ReplayDevice, signal: AbortSignal): Promise<void> {
    for (const row of rows.slice(from)) {
      this.current = row.key;
      this.deps.changed(row.key, this.playing);

      try {
        await this.sound(row, device, signal);
      } catch (error) {
        if (!signal.aborted) console.warn("live record:", error);
      }

      if (signal.aborted) return;
    }

    this.stop();
  }

  private async sound(row: FeedItem, device: ReplayDevice, signal: AbortSignal): Promise<void> {
    const messageId = row.messageId;

    if (messageId === null || row.deleted) return;

    const kept = row.attachments?.find((one) => one.kind === "audio" && one.available);

    if (kept !== undefined) {
      await device.recording(this.deps.recordingUrl(messageId, kept.id), signal);

      return;
    }

    const lines = await this.deps.speech(messageId, signal);

    if (lines === null) return;

    let sentence = "";

    for await (const line of lines) {
      if (signal.aborted) return;

      if (line.type === "sentence") {
        sentence = line.text;
      } else if (line.type === "sound") {
        device.player.play(line.index, sentence, bytesOf(line.data));
      } else if (line.type === "failed") {
        break;
      }
    }

    if (!signal.aborted) await device.player.drained();
  }
}

// The browser's sound for a replay. Its element stands on the page as one of the page's players, so it and they take
// the sound from each other and a briefing waits behind it.
function replayDevice(): ReplayDevice {
  const element = new Audio();
  const context = new AudioContext();
  let held = false;
  let start: (() => void) | null = null;

  element.dataset.player = "";
  element.dataset.replay = "";
  element.hidden = true;
  document.body.append(element);
  // Touched in the press, so a phone lets it play a later line by itself.
  element.load();
  void context.resume();

  const player = talkPlayer(soundOutput(context));

  return {
    player,
    recording: (url, signal) =>
      new Promise((done, fail) => {
        const settle = (): void => {
          element.onended = element.onerror = null;
          start = null;
          signal.removeEventListener("abort", abort);
        };
        const abort = (): void => {
          element.pause();
          settle();
          done();
        };
        const broken = (error: unknown): void => {
          settle();
          fail(error);
        };

        start = () =>
          void element.play().catch((error: unknown) => {
            // A pause that overtook the start is no fault of the recording's.
            if (!signal.aborted && (error as Error).name !== "AbortError") broken(error);
          });
        element.onended = () => {
          settle();
          done();
        };
        element.onerror = () => broken(new Error("the recording cannot be played"));
        signal.addEventListener("abort", abort);
        element.src = url;

        if (!held) start();
      }),
    hush() {
      held = true;
      element.pause();
      player.hush();
    },
    resume() {
      held = false;
      playAlone(element, document.querySelectorAll<HTMLMediaElement>("[data-player]"));
      player.resume();
      start?.();
    },
    close() {
      element.pause();
      element.remove();
      player.close();
      void context.close();
    }
  };
}

// The replay of one room's records, stopped as the screen goes.
export function useLiveRecordPlayer(chatId: number) {
  const current = ref<string | null>(null);
  const playing = ref(false);
  const replay = new LiveRecordPlayer({
    open: replayDevice,
    speech: talkRoad(chatId).speech,
    recordingUrl: (messageId, attachmentId) => `${mediaUrl("audio", chatId, messageId)}?item=${attachmentId}`,
    changed: (row, on) => {
      current.value = row;
      playing.value = on;
    }
  });

  // Another player of the page starting takes the sound, and the replay waits where it stands.
  const yielded = (event: Event): void => {
    const other = event.target;

    if (other instanceof HTMLMediaElement && other.matches("[data-player]:not([data-replay])") && !other.muted) replay.pause();
  };

  onMounted(() => document.addEventListener("play", yielded, true));
  onScopeDispose(() => {
    document.removeEventListener("play", yielded, true);
    replay.stop();
  });

  return {
    current,
    playing,
    play: (rows: readonly FeedItem[], from: number) => replay.play(rows, from),
    pause: () => replay.pause(),
    resume: () => replay.resume(),
    stop: () => replay.stop()
  };
}
