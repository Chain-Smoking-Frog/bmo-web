import type { Locator, Page } from "playwright-core";

import type { TouchPoint } from "./touch";

// Carrying an item of the layer's sortable list by its handle (docs/web.md, 「Changing an order」; bmo-ui's
// docs/components.md, 「Sortable lists」): a mouse press on the handle, a travel in steps past the few pixels a carry
// starts at, and a let-go over the item it lands on. What the list shows of a carry is read while the press is still
// held, which is the only moment it stands: the carried item marked as carried, and every item shifted from its own
// place by the CSS translate, the carried one under the pointer and the ones it passed slid to make room.

// Where an element's centre stands on the screen.
export async function centre(locator: Locator): Promise<TouchPoint> {
  const box = await locator.boundingBox();

  if (box === null) throw new Error("the element is not on the screen");

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Waits a bounded while until nothing on the page is moving, a spinner turning without end aside: a dialog or a sheet
// sliding in moves the rows a carry aims at, and a finger landing on a list that scrolled a moment ago is stopping it
// rather than holding a row (bmo-ui's long press), so the last scroll has to lie a little behind too. The time of the
// last scroll is kept on the document's root, where both page functions read it.
export async function standingStill(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.documentElement;

    if (root.dataset.lastScroll !== undefined) return;

    root.dataset.lastScroll = "0";
    document.addEventListener("scroll", () => (root.dataset.lastScroll = String(performance.now())), { capture: true, passive: true });
  });
  await page.waitForFunction(
    () =>
      performance.now() - Number(document.documentElement.dataset.lastScroll ?? 0) > 200 &&
      document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 10_000 }
  );
}

// A point a quarter of an element's height past its centre, up (-1) or down (1): a carried item lands on a place once
// its own middle has passed that place's middle, so a carry aimed here lands there and one aimed at the centre may not.
export async function past(locator: Locator, way: -1 | 1): Promise<TouchPoint> {
  const box = await locator.boundingBox();

  if (box === null) throw new Error("the element is not on the screen");

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + (way * box.height) / 4 };
}

// The mouse pressed at `from`, carried in steps to `to`, and what `held` reads there taken before it lets go.
export async function carryByMouse<T>(page: Page, from: TouchPoint, to: TouchPoint, held: () => Promise<T>): Promise<T> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });

  const read = await held();

  await page.mouse.up();

  return read;
}

// A carry as a list shows it: the places of the items standing carried, and which way each item, by its place,
// stands shifted from its own place (-1 up, 1 down, 0 not at all).
export interface CarryMarks {
  carried: number[];
  shifts: number[];
}

// What `list` shows of a carry now. Given `want`, it is read again every frame until it shows that or ten seconds
// pass, since an item slides to its shift rather than standing there at once.
export async function carryMarks(list: Locator, want?: CarryMarks): Promise<CarryMarks> {
  return await list.evaluate(async (root, wanted) => {
    const read = (): { carried: number[]; shifts: number[] } => {
      const items = [...root.querySelectorAll<HTMLElement>("[data-sortable-item]")].sort((one, other) => Number(one.dataset.sortableIndex) - Number(other.dataset.sortableIndex));

      return {
        carried: items.filter((item) => item.dataset.sortableCarried !== undefined).map((item) => Number(item.dataset.sortableIndex)),
        shifts: items.map((item) => {
          const [, y] = getComputedStyle(item).translate.split(" ");

          return Math.sign(Math.round(Number.parseFloat(y ?? "0"))) || 0;
        })
      };
    };
    const end = performance.now() + 10_000;
    let now = read();

    while (wanted !== null && JSON.stringify(now) !== JSON.stringify(wanted) && performance.now() < end) {
      await new Promise((next) => requestAnimationFrame(next));
      now = read();
    }

    return now;
  }, want ?? null);
}

// Space on an item's handle picks the item up once the list takes a carry again: while a save a set-down started is
// still pending the list takes none, so the key is pressed again, a bounded while, until the handle stands pressed.
export async function pickUp(handle: Locator): Promise<void> {
  const end = Date.now() + 10_000;

  while ((await handle.getAttribute("aria-pressed")) !== "true") {
    if (Date.now() >= end) throw new Error("the list took no carry");

    await handle.press("Space");
    await new Promise((next) => setTimeout(next, 100));
  }
}

// Takes the keyboard's focus off whatever holds it. A handle the keys carried keeps the focus, and the shared tooltip
// naming it stands while it does: Escape closes that tooltip first, so a test closing the dialog around the list lets
// go of the handle before it presses Escape.
export async function leaveFocus(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}
