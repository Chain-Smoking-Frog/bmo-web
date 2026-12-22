import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { parse } from "vue/compiler-sfc";

import { CONSOLE_CSS } from "./library-tokens";
import { BROWSER_HOOK_MS, touchReady } from "./touch";

import type { Browser, Page } from "playwright-core";

// A bubble's tail merges into its body and comes out of it as one shape (docs/web.md, 「The run's last
// bubble carries the tail」). The page carries the console's stylesheet and the tail component's own, the
// bubble's utilities stated by hand, and draws each state beside the shape it has to match.
const source = await Bun.file(new URL("../../apps/web/app/components/BubbleTail.vue", import.meta.url)).text();
const TAIL_CSS = parse(source).descriptor.styles.map((style) => style.content).join("\n");
const SIDES = ["left", "right"] as const;

type Side = (typeof SIDES)[number];

const BOX = { width: 160, height: 80 };

// The tail at rest, stated on its own: an arc cut out of a strip reaching a pixel into a square corner.
const REST_CSS = `.rest-tail { position: absolute; bottom: 0; width: calc(var(--chat-face-gap) + 1px); height: calc(var(--chat-face) / 2);
  background-color: var(--bubble); mask-image: radial-gradient(circle calc(var(--chat-face) / 2 + var(--chat-face-gap)) at calc(var(--chat-face) / -2) 0,
  transparent calc(100% - 0.5px), #000 calc(100% + 0.5px)); }
  .rest-tail[data-side="left"] { inset-inline-start: calc(var(--chat-face-gap) * -1); }
  .rest-tail[data-side="right"] { inset-inline-end: calc(var(--chat-face-gap) * -1); transform: scaleX(-1); }`;

function bubble(id: string, side: Side, classes: string, tail: "moving" | "rest" | "none"): string {
  const flip = side === "right" ? "transform: scaleX(-1);" : "";
  const drawn = tail === "none" ? "" : tail === "rest"
    ? `<span class="rest-tail" data-side="${side}"></span>`
    : `<span class="bubble-tail" data-side="${side}" style="position: absolute; bottom: 0; ${flip}"></span>`;

  return `<div id="${id}" class="shot"><div class="chat-bubble chat-theirs ${side} ${classes}">${drawn}</div></div>`;
}

const fixture = (content: string): string => `<style>:root { --ui-radius: 4px; --bmo-motion-unfold: 320ms; --bmo-ease-move: cubic-bezier(0.4, 0, 0.2, 1); }</style>
  <style>${CONSOLE_CSS}</style><style>${TAIL_CSS}${REST_CSS}
  body { margin: 0; background: #fff; }
  .shot { display: inline-block; padding: 4px 16px; }
  .chat-bubble { position: relative; width: ${BOX.width}px; height: ${BOX.height}px; --bubble: #246; background: var(--bubble); border-radius: var(--chat-radius); }
  .chat-bubble.left { border-bottom-left-radius: var(--chat-tail-corner); }
  .chat-bubble.right { border-bottom-right-radius: var(--chat-tail-corner); }
  .chat-bubble.square.left { border-bottom-left-radius: 0; }
  .chat-bubble.square.right { border-bottom-right-radius: 0; }</style>${content}`;

const ready = touchReady();
let browser: Browser | null = null;
let page: Page;

beforeAll(async () => {
  if (!ready) {
    return;
  }

  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 800, height: 600 } });
}, BROWSER_HOOK_MS);

afterAll(async () => {
  await browser?.close();
}, BROWSER_HOOK_MS);

const shot = async (id: string): Promise<string> => (await page.locator(`#${id}`).screenshot()).toString("base64");

// The RGBA bytes of a screenshot, read by the browser's own decoder.
async function pixels(id: string): Promise<{ width: number; data: number[] }> {
  return page.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    canvas.drawImage(image, 0, 0);

    return { width: image.width, data: [...canvas.getImageData(0, 0, image.width, image.height).data] };
  }, await shot(id));
}

async function difference(one: string, other: string): Promise<number> {
  const a = await pixels(one);
  const b = await pixels(other);

  expect(a.data.length).toBe(b.data.length);

  return a.data.reduce((worst, value, at) => Math.max(worst, Math.abs(value - b.data[at]!)), 0);
}

describe.skipIf(!ready)("a bubble's tail in Chromium", () => {
  test.each(SIDES)("on the %s, merged it is the bubble with no tail, and at rest the tail on a square corner", async (side) => {
    await page.setContent(fixture([
      bubble("merged", side, "", "moving"),
      bubble("bare", side, "", "none"),
      bubble("out", side, "chat-tailed", "moving"),
      bubble("rest", side, "chat-tailed square", "rest")
    ].join("")));

    expect(await difference("merged", "bare")).toBeLessThanOrEqual(16);
    expect(await difference("out", "rest")).toBeLessThanOrEqual(16);
  }, 60000);

  // A gap between body and tail would show the page's white where the two meet: in every row beside the
  // foot, read from outside the tail into the body, nothing paler follows the first pixel of the bubble's colour.
  test.each(SIDES)("on the %s, shows no ground between body and tail on the way", async (side) => {
    for (const share of [0.2, 0.5, 0.8]) {
      await page.setContent(fixture(bubble("way", side, "", "moving")));
      await page.addStyleTag({ content: `.chat-bubble { transition: none; --chat-tail: ${share}; }` });

      const drawn = await pixels("way");
      const gaps: string[] = [];
      const solidRows: number[] = [];

      // The body's edge stands 16px in from the shot's, its foot 4px down plus its height.
      for (let y = 4 + BOX.height - 16; y < 4 + BOX.height; y += 1) {
        let met = false;

        for (let into = -10; into < 12; into += 1) {
          const x = side === "left" ? 16 + into : 16 + BOX.width - 1 - into;
          const solid = drawn.data[(y * drawn.width + x) * 4]! <= 0x22 + 16;

          if (met && !solid) {
            gaps.push(`${x},${y}`);
          }

          met ||= solid;
        }

        if (met) {
          solidRows.push(y);
        }
      }

      expect({ share, gaps, rows: solidRows.length }).toEqual({ share, gaps: [], rows: 16 });
    }
  }, 60000);

  test("stands still when first drawn, and draws back in through the values between", async () => {
    await page.setContent(fixture(bubble("moving", "left", "chat-tailed", "moving")));

    const read = await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>(".chat-bubble")!;
      const tail = body.querySelector(".bubble-tail")!;
      const share = (element: Element) => Number(getComputedStyle(element).getPropertyValue("--chat-tail"));
      const first = { value: share(body), running: document.getAnimations().length };

      body.classList.remove("chat-tailed");
      share(body);
      const [drawing] = body.getAnimations();
      drawing!.pause();
      drawing!.currentTime = 160;
      const between = { body: share(body), tail: share(tail) };
      drawing!.finish();

      return { first, between, last: { body: share(body), tail: share(tail) } };
    });

    expect(read.first).toEqual({ value: 1, running: 0 });
    expect(read.between.body).toBeGreaterThan(0);
    expect(read.between.body).toBeLessThan(1);
    expect(read.between.tail).toBe(read.between.body);
    expect(read.last).toEqual({ body: 0, tail: 0 });
  }, 60000);
});
