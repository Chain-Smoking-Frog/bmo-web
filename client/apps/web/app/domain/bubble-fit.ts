// A bubble is as wide as the longest line it actually stands on (docs/web.md, 「A bubble is as wide as
// its widest line」), and the meta line at its trailing foot stands over a blank kept beside the last
// line rather than over the words. The browser sizes a box that fits its contents to the room those
// contents could take, so words that wrap leave the bubble as wide as the whole room with a blank at
// its trailing side: no CSS width shrinks a box to the lines it wrapped into. So the lines are read
// off the page as they were laid, and the bubble is held to the widest, never narrower than the meta
// line standing at its foot. Where the last line would reach the meta line, the bubble is widened so
// the last line keeps its break beside a reserved blank; when the bubble is already as wide as it may
// be, a float with a shaped exclusion reserves that blank in the last line alone and the words wrap
// around it. Each line still fits at that width, so every line wraps where it did and only the blank
// goes.

// Two --spacing steps, the gap the last line keeps before the meta line standing beside it.
const RESERVE_GAP = 8;

const RESERVED_TARGETS = "[data-words]:not([data-name]), [data-transcript], [data-voice-failed]";

interface Reservation {
  target: HTMLElement;
  width: number;
  top: number;
  height: number;
}

interface BubblePlan {
  bubble: HTMLElement;
  reservations: Reservation[];
  // The border-box width to stand at before the reservation is settled, or null to leave the width
  // as it is.
  width: number | null;
  // The room a bubble may take, where its reservation had to stay inside it.
  limit: number;
  // The words and the reservation to measure again once the reservation has laid the words out.
  remeasure: { words: HTMLElement; reserve: { width: number; top: number } } | null;
}

// Holds each bubble to its widest line, or lets it take its own width where what it holds is not
// lines alone. Every bubble is let go first and every one read before any is held, so the page is
// laid out once for all of them rather than once for each.
export function fitBubbles(bubbles: readonly HTMLElement[]): void {
  fit(bubbles.map((bubble) => ({ bubble, fitted: true })));
}

// The bubbles waiting to be fitted, each with what it does once fitted. A room opening puts in all
// of its rows in one update, so they are fitted together in the microtask after it: still before the
// page is painted, and before a flight that waited for that update reads the bubble it flies into.
const waiting = new Map<HTMLElement, { fitted: boolean; done: () => void }>();

function fitWaiting(): void {
  const all = [...waiting];

  waiting.clear();
  fit(all.map(([bubble, { fitted }]) => ({ bubble, fitted })));

  for (const [, { done }] of all) {
    done();
  }
}

function fit(items: readonly { bubble: HTMLElement; fitted: boolean }[]): void {
  for (const { bubble } of items) {
    bubble.style.width = "";
  }

  for (const { bubble } of items) {
    clearReservations(bubble);
  }

  const plans = items.map(({ bubble, fitted }) => planBubble(bubble, fitted));

  for (const plan of plans) {
    applyReservation(plan);
  }

  for (const plan of plans) {
    settle(plan);
  }
}

function planBubble(bubble: HTMLElement, fitted: boolean): BubblePlan {
  const plan: BubblePlan = { bubble, reservations: [], width: null, limit: Number.POSITIVE_INFINITY, remeasure: null };
  let wordsReservation: Reservation | null = null;
  const meta = bubble.querySelector<HTMLElement>("[data-meta]");
  const words = bubble.querySelector<HTMLElement>("[data-words]:not([data-name])");
  const bare = fitted && words !== null ? widestLine(bubble) : null;

  if (meta !== null && !meta.hasAttribute("data-meta-over")) {
    const metaBox = meta.getBoundingClientRect();

    if (metaBox.width > 0 && metaBox.height > 0) {
      for (const target of bubble.querySelectorAll<HTMLElement>(RESERVED_TARGETS)) {
        const targetBox = target.getBoundingClientRect();
        let standing = metaBox;

        // A fitted bubble is about to stand at its bare width, which narrows it and moves the meta line
        // with its trailing edge, so the overlap is read at the width it will take.
        if (bare !== null && target === words) {
          const current = bubble.getBoundingClientRect().width;
          const width = Math.ceil(bare);
          const delta = (Math.abs(width - current) < 1 ? current : width) - current;

          standing = new DOMRect(metaBox.left + delta, metaBox.top, metaBox.width, metaBox.height);
        }

        if (!letterBoxes(target).some((line) => overlaps(line, standing))) {
          continue;
        }

        const reservation: Reservation = {
          target,
          width: metaBox.width + RESERVE_GAP,
          top: metaBox.top - targetBox.top,
          height: contentHeight(target, targetBox),
        };

        plan.reservations.push(reservation);

        if (target === words) {
          wordsReservation = reservation;
        }
      }
    }
  }

  if (!fitted) {
    return plan;
  }

  if (words === null) {
    return plan;
  }

  const reserve = wordsReservation === null ? null : { width: wordsReservation.width, top: wordsReservation.top };

  if (reserve === null) {
    if (bare === null) {
      return plan;
    }

    const width = Math.ceil(bare);

    plan.width = Math.abs(width - bubble.getBoundingClientRect().width) < 1 ? null : width;

    return plan;
  }

  const needed = wordsWidth(bubble, words, reserve);

  if (needed === null) {
    return plan;
  }

  const width = Math.ceil(needed);
  const limit = maxWidthOf(bubble);

  plan.limit = limit;

  if (width <= limit + 0.5) {
    plan.width = width;

    return plan;
  }

  // The room cannot take the last line beside the meta line: stand at the widest the room allows,
  // let the float reserve the blank, then fit the reflowed lines.
  plan.width = Math.floor(limit * 100) / 100;
  plan.remeasure = { words, reserve };

  return plan;
}

function applyReservation(plan: BubblePlan): void {
  for (const reservation of plan.reservations) {
    reservation.target.setAttribute("data-meta-reserve", "");
    reservation.target.style.setProperty("--chat-meta-reserve-width", `${reservation.width}px`);
    reservation.target.style.setProperty("--chat-meta-reserve-top", `${reservation.top}px`);
    reservation.target.style.setProperty("--chat-meta-reserve-height", `${reservation.height}px`);
  }

  if (plan.width !== null) {
    plan.bubble.style.width = `${plan.width}px`;
  }
}

function settle(plan: BubblePlan): void {
  if (plan.reservations.length === 0) {
    return;
  }

  convergeHeights(plan.reservations);

  if (plan.remeasure === null) {
    return;
  }

  const { words, reserve } = plan.remeasure;
  const needed = wordsWidth(plan.bubble, words, reserve);

  if (needed === null) {
    return;
  }

  const width = Math.min(plan.limit, Math.ceil(needed));

  plan.bubble.style.width = `${width}px`;
  convergeHeights(plan.reservations);
}

// The reservation's float is as tall as the text it stands beside, so it never adds a line or height
// to the bubble. Once its width has flowed the words again a line may have joined them, so its height
// is measured again until it settles; the top stays where the meta line first stood so the exclusion
// does not jump up and down as the words grow.
function convergeHeights(reservations: readonly Reservation[]): void {
  for (const reservation of reservations) {
    let height = reservation.height;

    for (let pass = 0; pass < 3; pass += 1) {
      const next = contentHeight(reservation.target);

      if (Math.abs(next - height) <= 0.5) {
        break;
      }

      height = Math.round(next * 100) / 100;
      reservation.height = height;
      reservation.target.style.setProperty("--chat-meta-reserve-height", `${height}px`);
    }
  }
}

function clearReservations(bubble: HTMLElement): void {
  for (const target of bubble.querySelectorAll<HTMLElement>(`${RESERVED_TARGETS}, [data-meta-reserve]`)) {
    target.removeAttribute("data-meta-reserve");
    target.style.removeProperty("--chat-meta-reserve-width");
    target.style.removeProperty("--chat-meta-reserve-top");
    target.style.removeProperty("--chat-meta-reserve-height");
  }
}

function overlaps(line: DOMRect, meta: DOMRect): boolean {
  return line.width > 0 && line.height > 0 && line.right > meta.left && line.left < meta.right && line.bottom > meta.top && line.top < meta.bottom;
}

// The height of what the target holds, measured from the foot of its lines and blocks so a float of
// the same height never stands past the content and adds a line or height of its own.
function contentHeight(target: HTMLElement, box: DOMRect = target.getBoundingClientRect()): number {
  const boxes = wordBoxes(target);

  if (boxes.length === 0) {
    return Math.round(box.height * 100) / 100;
  }

  const bottom = Math.max(...boxes.map((line) => line.bottom));

  return Math.round(Math.max(0, bottom - box.top) * 100) / 100;
}

// Keeps a bubble fitted while it stands: `fit` fits it with the others put in by the same update, and
// the row it stands in changing size — the room around it widening or narrowing, or what the bubble
// holds growing or shrinking — fits it again a frame later. Fitting changes the bubble's width alone,
// never its row's size, so a fit never asks for another one.
export function keepFitted(bubble: HTMLElement, fitted: () => boolean): { fit: () => void; stop: () => void } {
  const row = bubble.closest<HTMLElement>("[data-row]") ?? bubble;
  let laid = "";
  let frame = 0;

  const sizeOf = (): string => `${row.offsetWidth}x${row.offsetHeight}`;

  function fit(): void {
    if (waiting.size === 0) {
      queueMicrotask(fitWaiting);
    }

    waiting.set(bubble, { fitted: fitted(), done: () => (laid = sizeOf()) });
  }

  if (typeof ResizeObserver === "undefined") {
    return { fit, stop: () => waiting.delete(bubble) };
  }

  const observer = new ResizeObserver(() => {
    if (sizeOf() === laid) {
      return;
    }

    // A width set inside the observer's own delivery would be a size change it cannot deliver until
    // the next frame, which the browser reports as an error; so the fit waits for that frame.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });

  observer.observe(row);

  return {
    fit,
    stop: () => {
      waiting.delete(bubble);
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}

// The border-box width the bubble's widest line asks for, or null where the bubble holds something
// other than its head, its words and its meta line. A sticker over the words is part of the head.
function widestLine(bubble: HTMLElement): number | null {
  const words = bubble.querySelector<HTMLElement>("[data-words]:not([data-name])");

  if (words === null) {
    return null;
  }

  return wordsWidth(bubble, words, null);
}

// The border-box width the words ask for, with the room the meta line keeps beside the last line
// added to every line standing in the reservation's vertical range.
function wordsWidth(bubble: HTMLElement, words: HTMLElement, reserve: { width: number; top: number } | null): number | null {
  const body = words.parentElement;

  if (body === null) {
    return null;
  }

  const frame = body.getBoundingClientRect();
  const look = getComputedStyle(body);
  const start = frame.left + Number.parseFloat(look.paddingLeft);
  const sides = Number.parseFloat(look.paddingLeft) + Number.parseFloat(look.paddingRight) + bubble.getBoundingClientRect().width - frame.width;
  const wordsBox = words.getBoundingClientRect();
  const floor = reserve === null ? Number.POSITIVE_INFINITY : wordsBox.top + reserve.top + 0.01;
  let widest = 0;

  for (const line of wordBoxes(words)) {
    const reach = line.right - start + (reserve !== null && line.bottom > floor ? reserve.width : 0);

    widest = Math.max(widest, reach);
  }

  const meta = body.querySelector<HTMLElement>("[data-meta]");

  if (meta !== null) {
    widest = Math.max(widest, meta.getBoundingClientRect().width);
  }

  for (const part of bubble.querySelectorAll<HTMLElement>("[data-name], [data-quote]")) {
    widest = Math.max(widest, headReach(part, start));
  }

  return widest + sides;
}

function maxWidthOf(bubble: HTMLElement): number {
  const look = getComputedStyle(bubble);
  const max = look.maxWidth;

  if (max === "" || max === "none") {
    return Number.POSITIVE_INFINITY;
  }

  if (max.endsWith("px")) {
    return Number.parseFloat(max);
  }

  if (max.endsWith("%")) {
    const parent = bubble.parentElement;

    if (parent === null) {
      return Number.POSITIVE_INFINITY;
    }

    const parentLook = getComputedStyle(parent);
    const room = parent.clientWidth - Number.parseFloat(parentLook.paddingLeft) - Number.parseFloat(parentLook.paddingRight);

    return (room * Number.parseFloat(max)) / 100;
  }

  return Number.POSITIVE_INFINITY;
}

// The boxes the words stand in: every line of their letters and every inline box among them, and the
// whole box of anything laid out as a box rather than as lines — a code block, a table, a picture —
// which keeps its own width.
function wordBoxes(words: HTMLElement): DOMRect[] {
  const blocks = [...words.querySelectorAll<HTMLElement>("*")].filter((element) => {
    const look = getComputedStyle(element);

    return !look.display.startsWith("inline") && (look.overflowX !== "visible" || element.matches("table, img, svg, video, canvas, iframe, hr"));
  });

  return [...letterBoxes(words), ...blocks.map((element) => element.getBoundingClientRect())];
}

// Every line of a part's letters, laid out whole even where only their start is shown, and every
// inline box among them: inline code keeps room round its letters, and a picture inline is a box of
// its own.
function letterBoxes(part: HTMLElement): DOMRect[] {
  const boxes: DOMRect[] = [];
  const range = part.ownerDocument.createRange();
  const walker = part.ownerDocument.createTreeWalker(part, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    range.selectNodeContents(node);
    boxes.push(...[...range.getClientRects()].filter((box) => box.width > 0));
  }

  for (const element of part.querySelectorAll<HTMLElement>("*")) {
    if (getComputedStyle(element).display.startsWith("inline")) {
      boxes.push(...element.getClientRects());
    }
  }

  return boxes;
}

// How far a part of the head would reach on one line of its own, where it may be cut short to the
// bubble — the name, and the line of the message answered: its letters and pictures, and the room the
// part keeps after them.
function headReach(part: HTMLElement, start: number): number {
  const look = getComputedStyle(part);
  const after = Number.parseFloat(look.paddingRight) + Number.parseFloat(look.borderRightWidth);
  const boxes = [...letterBoxes(part), ...[...part.querySelectorAll("img, video")].map((element) => element.getBoundingClientRect())];

  return Math.max(0, ...boxes.map((box) => box.right - start)) + after;
}
