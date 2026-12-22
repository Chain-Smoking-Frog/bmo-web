import { expect, test } from "bun:test";

import { DeviceTurns, faultOf, MicrophoneWatch, SilentMicrophone, SILENT_MS, SoundShut, SupersededOpen, WATCH_EVERY_MS } from "../../../apps/web/app/domain/live-microphone";

import type { MicrophoneFault, Silence } from "../../../apps/web/app/domain/live-microphone";

// Lets every settled promise run its continuations.
const settled = () => new Promise<void>((done) => setImmediate(done));

function turns() {
  const waits: (() => void)[] = [];

  return { turns: new DeviceTurns(() => new Promise<void>((done) => waits.push(done))), waits };
}

test("the next device is asked for only once the one before is let go and the pause has passed", async () => {
  const { turns: one, waits } = turns();
  const first = one.take();

  expect(first.ready).toBeNull();

  const second = one.take();
  const closed = Promise.withResolvers<void>();
  let asked = false;

  void second.ready!.then(() => (asked = true));
  first.free([closed.promise]);
  await settled();
  expect(asked).toBe(false);

  closed.resolve();
  await settled();
  expect(asked).toBe(false);

  // The last wait asked for is the pause after the close.
  waits.at(-1)!();
  await settled();
  expect(asked).toBe(true);
});

test("an open replaced while it waited asks for nothing, and the newest still waits for the first device", async () => {
  const { turns: one, waits } = turns();
  const first = one.take();
  const second = one.take();
  const third = one.take();
  let second_failed: unknown = null;
  let third_asked = false;

  void second.ready!.catch((error: unknown) => {
    second_failed = error;
    second.free(null);
  });
  void third.ready!.then(() => (third_asked = true));
  await settled();
  expect(third_asked).toBe(false);

  first.free([Promise.resolve()]);
  await settled();
  waits.at(-1)!();
  await settled();

  expect(second_failed).toBeInstanceOf(SupersededOpen);
  expect(third_asked).toBe(true);
});

test("an open that failed holds up nothing after it", async () => {
  const { turns: one } = turns();

  one.take().free(null);
  await settled();

  expect(one.take().ready).toBeNull();
});

// Steps a watch as its timer does, and answers what it found and when.
function watched(feed: (watch: MicrophoneWatch, step: number) => void): { silence: Silence | null; at: number } {
  let now = 0;
  const watch = new MicrophoneWatch(() => now);

  watch.start();

  for (let step = 1; step <= 30; step++) {
    now += WATCH_EVERY_MS;
    feed(watch, step);

    const silence = watch.silence();

    if (silence !== null) return { silence, at: now };
  }

  return { silence: null, at: now };
}

const quiet = new Float32Array(512);
const loud = new Float32Array(512).fill(0.1);

test("zeros, no frames and a muted track are each found after eight seconds", () => {
  expect(watched((watch) => watch.frame(0, quiet))).toEqual({ silence: "zeros", at: SILENT_MS });
  expect(watched(() => {})).toEqual({ silence: "no-frames", at: SILENT_MS });
  expect(
    watched((watch) => {
      watch.muted = true;
      watch.frame(0, loud);
    })
  ).toEqual({ silence: "muted", at: SILENT_MS });
});

test("silence after any sound is no fault", () => {
  expect(watched((watch, step) => watch.frame(0, step === 1 ? loud : quiet)).silence).toBeNull();
});

test("a page that slept is not taken for a microphone that stopped", () => {
  let now = 0;
  const watch = new MicrophoneWatch(() => now);

  watch.start();
  watch.frame(0, loud);
  watch.silence();
  now += 600_000;

  expect(watch.silence()).toBeNull();
});

test("why a talk could not listen is told from the error", () => {
  const cases: [unknown, MicrophoneFault][] = [
    [new DOMException("", "NotAllowedError"), "denied"],
    [new DOMException("", "NotFoundError"), "absent"],
    [new DOMException("", "NotReadableError"), "busy"],
    [new DOMException("", "AbortError"), "busy"],
    [new SoundShut(), "shut"],
    [new SilentMicrophone("zeros"), "silent"],
    [new Error("the microphone ended"), "failed"],
    [null, "failed"]
  ];

  for (const [error, fault] of cases) expect(faultOf(error)).toBe(fault);
});
