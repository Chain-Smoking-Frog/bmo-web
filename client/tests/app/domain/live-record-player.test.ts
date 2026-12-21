import { describe, expect, test } from "bun:test";

import { LiveRecordPlayer } from "../../../apps/web/app/domain/live-record-player";

import type { ReplayDevice } from "../../../apps/web/app/domain/live-record-player";
import type { FeedItem } from "../../../apps/web/app/domain/room";
import type { LiveTalkLine } from "../../../apps/web/shared/live-talk";

// The replay of a live talk's record, with the sound and the voice standing in.

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

const recorded = (id: string): FeedItem =>
  ({ key: `m${id}`, messageId: id, attachments: [{ id: 7, kind: "audio", name: "a.wav", bytes: 1, type: "audio/wav", available: true }] }) as FeedItem;
const written = (id: string): FeedItem => ({ key: `m${id}`, messageId: id }) as FeedItem;

const spoken: LiveTalkLine[] = [
  { type: "sentence", index: 0, text: "An answer." },
  { type: "sound", index: 0, data: btoa("\u0001\u0000") },
  { type: "ended", answerId: null, handed: false }
];

function replay(unsaid: Record<string, number | null> = {}) {
  const log: string[] = [];
  const changes: [string | null, boolean][] = [];
  const asked: { id: string; signal: AbortSignal; answer: () => void }[] = [];
  let endRecording: (() => void) | null = null;
  let endSaid: (() => void) | null = null;

  const open = (): ReplayDevice => {
    log.push("open");

    return {
      recording: (url, signal) => {
        log.push(`recording ${url}`);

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
      hush: () => log.push("hush"),
      resume: () => log.push("resume"),
      close: () => log.push("close")
    };
  };
  const player = new LiveRecordPlayer({
    open,
    speech: async (id, signal) => {
      const status = unsaid[id];

      if (status === null) return null;
      if (status !== undefined) throw Object.assign(new Error("refused"), { statusCode: status });

      const gate = Promise.withResolvers<void>();

      asked.push({ id, signal, answer: gate.resolve });

      return (async function* () {
        await gate.promise;
        yield* spoken;
      })();
    },
    recordingUrl: (messageId, attachmentId) => `${messageId}/${attachmentId}`,
    changed: (current, playing) => changes.push([current, playing])
  });

  return { player, log, changes, asked, endRecording: () => endRecording!(), endSaid: () => endSaid!() };
}

describe("the replay of a live talk's record", () => {
  test("plays each line in order, a recording as it is and any other said again, then closes its sound", async () => {
    const { player, log, changes, asked, endRecording, endSaid } = replay();

    player.play([recorded("1"), written("2"), recorded("3")], 0);
    await settle();
    expect(player.current).toBe("m1");
    endRecording();
    await settle();
    asked[0]!.answer();
    await settle();
    expect(player.current).toBe("m2");
    endSaid();
    await settle();
    endRecording();
    await settle();

    expect(log).toEqual(["open", "resume", "recording 1/7", "said", "recording 3/7", "close"]);
    expect(changes).toEqual([["m1", true], ["m2", true], ["m3", true], [null, false]]);
  });

  test("passes over the lines that cannot be said again", async () => {
    const { player, log } = replay({ "1": null, "2": 409 });

    player.play([written("1"), written("2"), recorded("3")], 0);
    await settle();

    expect(player.current).toBe("m3");
    expect(log).toEqual(["open", "resume", "recording 3/7"]);
  });

  test("goes to another line, letting go of the one being said", async () => {
    const { player, log, asked } = replay();
    const rows = [written("1"), recorded("2")];

    player.play(rows, 0);
    await settle();
    player.play(rows, 1);
    asked[0]!.answer();
    await settle();

    expect(asked[0]!.signal.aborted).toBe(true);
    expect(player.current).toBe("m2");
    expect(log).toEqual(["open", "resume", "resume", "recording 2/7"]);
  });

  test("pauses and goes on where it stands, and stops for good", async () => {
    const { player, log, changes } = replay();

    player.play([recorded("1")], 0);
    await settle();
    player.pause();
    player.resume();
    player.stop();
    await settle();

    expect(log).toEqual(["open", "resume", "recording 1/7", "hush", "resume", "close"]);
    expect(changes).toEqual([["m1", true], ["m1", false], ["m1", true], [null, false]]);
    expect(player.current).toBeNull();
  });
});
