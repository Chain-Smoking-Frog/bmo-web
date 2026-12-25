import { bytesOf } from "./live-talk";
import { soundOutput, talkPlayer, talkRoad } from "./live-talk-device";
import { mediaUrl, playAlone } from "./player";

import type { TalkPlayer, TalkRoad } from "./live-talk";
import type { FeedItem } from "./room";
import type { ExactMessageId } from "#shared/types";

// One line's voice played from its chip (docs/web.md, the room screen's sound messages): a line that kept its
// recording plays it, any other is said again by the voice.

/** What a chip's line sounds through. */
export interface ChipDevice {
  // Plays a recording to its end, or until the signal aborts; rejects where it cannot be played.
  recording: (url: string, signal: AbortSignal, started: () => void) => Promise<void>;
  // The said-again line's player.
  player: TalkPlayer;
  close: () => void;
}

export type ChipState = "starting" | "playing";

export interface ChipDeps {
  // Called in the press that starts a line, which is when a phone allows sound.
  open: () => ChipDevice;
  speech: TalkRoad["speech"];
  recordingUrl: (messageId: ExactMessageId, attachmentId: number) => string;
  changed: (current: string | null, state: ChipState | null) => void;
  // `reason` is why the voice did not say the line, where it was told.
  failed: (reason?: string) => void;
}

export class VoiceChipPlayer {
  // The key of the line that sounds or is about to; null where none does.
  current: string | null = null;
  state: ChipState | null = null;
  private sounding: { device: ChipDevice; step: AbortController } | null = null;

  constructor(private readonly deps: ChipDeps) {}

  // The line pressed again stops, and another takes over.
  toggle(row: FeedItem): void {
    const again = row.key === this.current;

    this.stop();

    if (again || row.messageId === null) return;

    const sounding = { device: this.deps.open(), step: new AbortController() };

    this.sounding = sounding;
    this.set(row.key, "starting");
    void this.run(row, row.messageId, sounding.device, sounding.step.signal);
  }

  stop(): void {
    if (this.sounding === null) return;

    const { device, step } = this.sounding;

    this.sounding = null;
    step.abort();
    device.close();
    this.set(null, null);
  }

  private set(current: string | null, state: ChipState | null): void {
    this.current = current;
    this.state = state;
    this.deps.changed(current, state);
  }

  private async run(row: FeedItem, messageId: ExactMessageId, device: ChipDevice, signal: AbortSignal): Promise<void> {
    const started = (): void => {
      if (!signal.aborted && this.state !== "playing") this.set(row.key, "playing");
    };
    let failed: { reason?: string } | null = null;

    try {
      if (row.voiceNote !== undefined) {
        await device.recording(this.deps.recordingUrl(messageId, row.voiceNote.id), signal, started);
      } else {
        failed = await this.say(messageId, device, signal, started);
      }
    } catch (error) {
      failed = {};

      if (!signal.aborted) console.warn("voice chip:", error);
    }

    if (signal.aborted) return;

    this.stop();

    if (failed !== null) this.deps.failed(failed.reason);
  }

  // Null once the line was said, or why it was not.
  private async say(messageId: ExactMessageId, device: ChipDevice, signal: AbortSignal, started: () => void): Promise<{ reason?: string } | null> {
    const lines = await this.deps.speech(messageId, signal);

    if (lines === null) return {};

    for await (const line of lines) {
      if (signal.aborted) return null;

      if (line.type === "sound") {
        device.player.play(bytesOf(line.data));
        started();
      } else if (line.type === "failed") {
        return { reason: line.reason };
      }
    }

    if (!signal.aborted) await device.player.drained();

    return null;
  }
}

// The browser's sound for one line. Its element stands on the page as one of the page's players, so it and they take
// the sound from each other and a briefing waits behind it.
function chipDevice(): ChipDevice {
  const element = new Audio();
  const context = new AudioContext();

  element.dataset.player = "";
  element.dataset.voiceChip = "";
  element.hidden = true;
  document.body.append(element);
  // Touched in the press, so a phone lets it play once its address is set.
  element.load();
  void context.resume();
  playAlone(element, document.querySelectorAll<HTMLMediaElement>("[data-player]"));

  const player = talkPlayer(soundOutput(context));

  return {
    player,
    recording: (url, signal, started) =>
      new Promise((done, fail) => {
        const settle = (): void => {
          element.onplaying = element.onended = element.onerror = null;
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

        element.onplaying = started;
        element.onended = () => {
          settle();
          done();
        };
        element.onerror = () => broken(new Error("the recording cannot be played"));
        signal.addEventListener("abort", abort);
        element.src = url;
        void element.play().catch((error: unknown) => {
          // A pause that overtook the start is no fault of the recording's.
          if (!signal.aborted && (error as Error).name !== "AbortError") broken(error);
        });
      }),
    close() {
      element.pause();
      element.remove();
      player.close();
      void context.close();
    }
  };
}

// The chip player of one room, stopped as the screen goes.
export function useVoiceChipPlayer(chatId: number, failed: (reason?: string) => void) {
  const current = ref<string | null>(null);
  const state = ref<ChipState | null>(null);
  const chip = new VoiceChipPlayer({
    open: chipDevice,
    speech: talkRoad(chatId).speech,
    recordingUrl: (messageId, attachmentId) => `${mediaUrl("audio", chatId, messageId)}?item=${attachmentId}`,
    changed: (row, on) => {
      current.value = row;
      state.value = on;
    },
    failed
  });

  // Another player of the page starting takes the sound.
  const yielded = (event: Event): void => {
    const other = event.target;

    if (other instanceof HTMLMediaElement && other.matches("[data-player]:not([data-voice-chip])") && !other.muted) chip.stop();
  };

  onMounted(() => document.addEventListener("play", yielded, true));
  onScopeDispose(() => {
    document.removeEventListener("play", yielded, true);
    chip.stop();
  });

  return { current, state, toggle: (row: FeedItem) => chip.toggle(row), stop: () => chip.stop() };
}
