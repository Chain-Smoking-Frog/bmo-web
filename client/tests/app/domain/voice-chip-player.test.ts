import { describe, expect, test } from "bun:test";

import { VoiceChipPlayer } from "../../../apps/web/app/domain/voice-chip-player";

import type { ChipDevice } from "../../../apps/web/app/domain/voice-chip-player";
import type { FeedItem } from "../../../apps/web/app/domain/room";
import type { LiveTalkLine } from "../../../apps/web/shared/live-talk";

// One line's voice played from its chip, with the sound and the voice standing in.

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

const recorded = (id: string): FeedItem => ({ key: `m${id}`, messageId: id, voiceNote: { id: 7 } }) as FeedItem;
const written = (id: string): FeedItem => ({ key: `m${id}`, messageId: id }) as FeedItem;

const spoken: LiveTalkLine[] = [
  { type: "sentence", index: 0, text: "An answer." },
  { type: "sound", index: 0, data: btoa("\u0001\u0000") },
  { type: "ended", answerId: null, handed: false }
];

function chip(unsaid: Record<string, null> = {}) {
  const log: string[] = [];
  let failures = 0;
  let endRecording: (() => void) | null = null;
  let endSaid: (() => void) | null = null;

  const open = (): ChipDevice => {
    log.push("open");

    return {
      recording: (url, signal, started) => {
        log.push(`recording ${url}`);
        started();

        return new Promise<void>((done) => {
          endRecording = done;
          signal.addEventListener("abort", () => done());
        });
      },
      player: {
        play: () => (log.push("said"), 0),
        drained: () => new Promise<void>((done) => (endSaid = done)),
        hush: () => {},
        resume: () => {},
        stop: () => (endSaid?.(), []),
        close: () => {}
      },
      close: () => log.push("close")
    };
  };
  const player = new VoiceChipPlayer({
    open,
    speech: async (id) =>
      unsaid[id] === null
        ? null
        : (async function* () {
            yield* spoken;
          })(),
    recordingUrl: (messageId, attachmentId) => `${messageId}/${attachmentId}`,
    changed: () => {},
    failed: () => failures++
  });

  return { player, log, failures: () => failures, endRecording: () => endRecording!(), endSaid: () => endSaid!() };
}

describe("a voice chip's player", () => {
  test("plays a line's recording to its end", async () => {
    const { player, log, endRecording } = chip();

    player.toggle(recorded("1"));
    await settle();
    expect([player.current, player.state]).toEqual(["m1", "playing"]);
    endRecording();
    await settle();

    expect(log).toEqual(["open", "recording 1/7", "close"]);
    expect([player.current, player.state]).toEqual([null, null]);
  });

  test("says again a line without a recording", async () => {
    const { player, log, endSaid } = chip();

    player.toggle(written("2"));
    await settle();
    expect([player.current, player.state]).toEqual(["m2", "playing"]);
    endSaid();
    await settle();

    expect(log).toEqual(["open", "said", "close"]);
    expect(player.current).toBeNull();
  });

  test("stops at a second press of the line", async () => {
    const { player, log, failures } = chip();

    player.toggle(recorded("1"));
    player.toggle(recorded("1"));
    await settle();

    expect(log).toEqual(["open", "recording 1/7", "close"]);
    expect(player.current).toBeNull();
    expect(failures()).toBe(0);
  });

  test("lets another line take over", async () => {
    const { player, log } = chip();

    player.toggle(recorded("1"));
    player.toggle(recorded("3"));
    await settle();

    expect(log).toEqual(["open", "recording 1/7", "close", "open", "recording 3/7"]);
    expect(player.current).toBe("m3");
  });

  test("tells of a line that cannot be said, and stands at none", async () => {
    const { player, failures } = chip({ "2": null });

    player.toggle(written("2"));
    await settle();

    expect(player.current).toBeNull();
    expect(failures()).toBe(1);
  });
});
