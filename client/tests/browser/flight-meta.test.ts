import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";

import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, CDPSession, Page } from "playwright-core";
import KO from "../fixtures/browser/flight-meta.test.ko.json";

// A sent message rises out of the input bar as one block: its ground, its words and its meta line,
// laid out from the first frame as the bubble stands on arrival and only moved (docs/web.md, 「What
// arrives comes in at the end」). The bubble below is laid as the room lays a short message — the
// meta line standing on the blank kept beside its last line — and flown by the flight the console
// ships; the browser says where the line stood on every frame, that it covered no letter, and how
// often the page was laid out while it flew.

const ready = touchReady();
const built = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/flight.ts", import.meta.url).pathname], target: "browser" }) : null;
const script = built === null ? "" : (await Promise.all(built.outputs.map((output) => output.text()))).join("\n");
const fitBuilt = ready ? await Bun.build({ entrypoints: [new URL("../../apps/web/app/domain/bubble-fit.ts", import.meta.url).pathname], target: "browser" }) : null;
const fitScript = fitBuilt === null ? "" : (await Promise.all(fitBuilt.outputs.map((output) => output.text()))).join("\n");

const ROOM = 52;
const fixture = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    :root { --spacing: 0.25rem; --chat-meta-gap: 4px; --chat-meta-line: 20px; }
    body { margin: 0; font: 16px/24px monospace; }
    [data-bubble] { display: inline-block; width: fit-content; max-width: 240px; background: #d1f4e6; border-radius: 16px; --chat-tail: 1; }
    .bubble-tail { position: absolute; bottom: 0; width: 12px; height: 16px; }
    .body { position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; padding: 8px 12px; }
    [data-words] { min-width: 0; max-width: 100%; flex-grow: 1; }
    p { margin: 0; white-space: pre-wrap; }
    [data-meta] { position: absolute; right: 12px; bottom: 8px; width: ${ROOM}px; height: 20px; background: #888; }
    [data-meta-reserve]::before { content: ""; float: inline-end; width: 0; height: var(--chat-meta-reserve-top); }
    [data-meta-float] { float: inline-end; clear: inline-end; width: var(--chat-meta-reserve-width); height: calc(var(--chat-meta-reserve-height) - var(--chat-meta-reserve-top)); }
    ${KO.line_32}${KO.line_39}`;

interface Flown {
  // Where the meta line stood inside the flying copy, frame by frame, and inside the bubble on arrival.
  flying: { x: number; y: number }[];
  landed: { x: number; y: number };
  // How far the landed meta line's trailing and foot edges stand in from the bubble's.
  corner: { right: number; bottom: number };
  // Whether the copy stood exactly on the ground, frame by frame.
  together: boolean[];
  // The flying tail's share, frame by frame.
  tails: number[];
  // Whether any letter line box overlapped the meta line, frame by frame and on arrival.
  flyingClear: boolean[];
  landedOverlap: number;
  // Whether the words carry the reservation hook on arrival.
  reserved: boolean;
  // Where the flight was put.
  host: boolean;
}

let browser: Browser | null = null;
let page: Page;
let cdp: CDPSession;

beforeAll(async () => {
  if (!ready) {
    return;
  }

  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.setContent(fixture);
  await page.addScriptTag({ type: "module", content: `${script}\nwindow.flight = { riseOutOf };` });
  await page.addScriptTag({ type: "module", content: `${fitScript}\nwindow.fit = { fitBubbles };` });
  await page.waitForFunction(() => "flight" in window && "fit" in window);
  // The bubble is fitted before the flight's own layouts are counted, as the room lays it before a send.
  await page.evaluate(() => {
    const scope: Window & { fit?: { fitBubbles: (bubbles: HTMLElement[]) => void } } = window;

    scope.fit!.fitBubbles([document.querySelector<HTMLElement>("[data-bubble]")!]);
  });
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

async function layouts(): Promise<number> {
  const { metrics } = await cdp.send("Performance.getMetrics");

  return metrics.find((metric) => metric.name === "LayoutCount")?.value ?? 0;
}

// The bubble risen from the input box, a quarter of a second long, its meta line read every frame.
async function fly(): Promise<Flown> {
  return page.evaluate(async () => {
    const scope: Window & { flight?: { riseOutOf: (...args: unknown[]) => Promise<void> } } = window;
    const flight = scope.flight!;
    const bubble = document.querySelector<HTMLElement>("[data-bubble]")!;
    const words = document.querySelector("textarea")!.getBoundingClientRect();
    const at = (meta: Element, box: Element) => ({
      x: Math.round(meta.getBoundingClientRect().left - box.getBoundingClientRect().left),
      y: Math.round(meta.getBoundingClientRect().top - box.getBoundingClientRect().top)
    });
    const overlaps = (root: Element): number => {
      const body = root.querySelector("[data-words]")!;
      const meta = root.querySelector("[data-meta]")!.getBoundingClientRect();
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let count = 0;

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const range = document.createRange();

        range.selectNodeContents(node);

        for (const line of range.getClientRects()) {
          if (
            line.width > 0 &&
            line.right > meta.left + 0.5 &&
            line.left < meta.right - 0.5 &&
            line.bottom > meta.top + 0.5 &&
            line.top < meta.bottom - 0.5
          ) {
            count += 1;
          }
        }
      }

      return count;
    };
    const flown: Omit<Flown, "landed" | "corner" | "landedOverlap" | "reserved"> = { flying: [], together: [], tails: [], flyingClear: [], host: false };
    let watching = true;

    const watch = (): void => {
      const contents = document.querySelector("[data-rise-contents]");
      const ground = document.querySelector("[data-rise-ground]");

      if (contents !== null && ground !== null) {
        const one = contents.getBoundingClientRect();
        const other = ground.getBoundingClientRect();

        flown.tails.push(Number((ground as HTMLElement).style.getPropertyValue("--chat-tail")));
        flown.flying.push(at(contents.querySelector("[data-meta]")!, contents));
        flown.together.push(one.left === other.left && one.top === other.top && one.width === other.width && one.height === other.height);
        flown.flyingClear.push(overlaps(contents) === 0);
        flown.host ||= contents.parentElement?.hasAttribute("data-flight-host") === true;
      }

      if (watching) {
        requestAnimationFrame(watch);
      }
    };

    requestAnimationFrame(watch);
    await flight.riseOutOf(bubble, { x: words.left + 8, y: words.top + 4 }, { duration: 0.25, ease: [0.2, 0, 0, 1] }, () => null);
    watching = false;

    const landedBox = bubble.getBoundingClientRect();
    const landedMeta = bubble.querySelector("[data-meta]")!.getBoundingClientRect();

    return {
      ...flown,
      landed: at(bubble.querySelector("[data-meta]")!, bubble),
      corner: { right: Math.round(landedBox.right - landedMeta.right), bottom: Math.round(landedBox.bottom - landedMeta.bottom) },
      landedOverlap: overlaps(bubble),
      reserved: bubble.querySelector("[data-words]")!.hasAttribute("data-meta-reserve")
    };
  });
}

// Each test drives a live Chromium over CDP, so it is given the minute a browser body needs rather than
// the default five seconds, which a machine busy with other work cannot always grant a single frame read.
describe.skipIf(!ready)("a sent message's flight in Chromium", () => {
  test("carries the meta line where it stands on arrival, on the ground, on every frame, and lays nothing out as it moves", async () => {
    const before = await layouts();
    const flown = await fly();
    const laidOut = (await layouts()) - before;

    expect(flown.flying.length).toBeGreaterThan(5);
    // On arrival the line stands over the bubble's trailing foot, bottom right inside it.
    expect(flown.corner).toEqual({ right: 12, bottom: 8 });
    expect(flown.landed.x).toBeGreaterThan(0);
    expect(flown.landed.y).toBeGreaterThan(0);

    for (const place of flown.flying) {
      expect(place).toEqual(flown.landed);
    }

    expect(flown.together.every(Boolean)).toBe(true);
    // The tail comes out with the flight, never drawing back.
    expect(flown.tails).toEqual([...flown.tails].sort((a, b) => a - b));
    expect(flown.tails.some((share) => share > 0 && share < 1)).toBe(true);
    expect(flown.reserved).toBe(true);
    expect(flown.flyingClear.every(Boolean)).toBe(true);
    expect(flown.landedOverlap).toBe(0);
    // The flight is laid out as it is put down and as it is taken away, and moved by transform alone in
    // between, however many frames it runs.
    expect(laidOut).toBeLessThanOrEqual(3);
  }, 60000);

  test("is put in the place the layer keeps for it, beside no row", async () => {
    expect((await fly()).host).toBe(true);
  }, 60000);
});
