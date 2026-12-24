import { describe, expect, test } from "bun:test";

import { elementSound } from "../../../apps/web/app/domain/briefing";
import { useDocument } from "../component-mount";

useDocument();

const unheard = { playing: () => undefined, paused: () => undefined, waits: () => undefined, gaveWay: () => undefined, ended: () => undefined, failed: () => undefined };

// The page's element with its place and its length in the test's hand; loading it forgets its place, as a browser does.
function soundAt(place: number, length: number) {
  const sound = elementSound("/sound", unheard);
  const element = document.body.querySelector<HTMLAudioElement>("audio:last-of-type")!;
  const seen = { at: place, loads: 0 };

  Object.defineProperties(element, {
    currentTime: { get: () => seen.at, set: (to: number) => (seen.at = to) },
    duration: { get: () => length },
    load: {
      value: () => {
        seen.at = 0;
        seen.loads += 1;
      }
    }
  });

  return { sound, seen };
}

const thaw = () => document.dispatchEvent(new Event("resume"));
const comeBack = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

describe("a briefing's sound in a page the browser froze", () => {
  test.each([
    ["thaws", thaw],
    ["comes back by the back button", () => comeBack(true)]
  ])("is loaded again at its place where its length was not known, once the page %s", (_, back) => {
    const { sound, seen } = soundAt(3.99, Infinity);

    back();

    expect(seen).toEqual({ at: 3.99, loads: 1 });
    sound.release();
  });

  test.each([
    ["its length is known", 3.99, 27, thaw],
    ["it had not begun", 0, Infinity, thaw],
    ["the page is only shown for the first time", 3.99, Infinity, () => comeBack(false)]
  ])("is left alone where %s", (_, place, length, back) => {
    const { sound, seen } = soundAt(place, length);

    back();

    expect(seen).toEqual({ at: place, loads: 0 });
    sound.release();
  });

  test("is not loaded again once it was let go", () => {
    const { sound, seen } = soundAt(3.99, Infinity);

    sound.release();
    const { loads } = seen;
    thaw();

    expect(seen.loads).toBe(loads);
  });
});
