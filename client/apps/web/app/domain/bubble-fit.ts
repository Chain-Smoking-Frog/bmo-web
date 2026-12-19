// A bubble is as wide as the longest line it actually stands on (docs/web.md, 「A bubble is as wide as
// its widest line」), and the meta line at its trailing foot stands over a blank kept beside the last
// line rather than over the words. The browser sizes a box that fits its contents to the room those
// contents could take, so words that wrap leave the bubble as wide as the whole room with a blank at
// its trailing side: no CSS width shrinks a box to the lines it wrapped into. So the lines are read
// off the page as they were laid, and the bubble is held to the widest, never narrower than the meta
// line standing at its foot. Where the last line would reach the meta line, the bubble is widened so
// the last line keeps its break beside a reserved blank; when the bubble is already as wide as it may
// be, a float standing under a strut of no width reserves that blank beside the last line alone and the
// words wrap around it; where a box of its own stands at the foot, the blank stands in a row under it
// instead. Each line still fits at that width, so every line wraps where it did and only the blank
// goes.

// Two --spacing steps, the one gap the meta line keeps from what it stands beside (a last line's end)
// and from what it stands under (the foot of a box).
const RESERVE_GAP = 8;

const RESERVED_TARGETS = "[data-words]:not([data-name]), [data-transcript], [data-voice-failed]";

interface Reservation {
  target: HTMLElement;
  width: number;
  top: number;
  height: number;
  // The meta line's height where the blank stands in a row of its own under a box, else null.
  row: number | null;
}

interface BubblePlan {
  bubble: HTMLElement;
  // Whether the bubble is held to its widest line.
  fitted: boolean;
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

// Letting a fitted bubble go takes its blank away and the conversation grows shorter for a moment, and
// the browser then pulls a scroll standing at the foot up with it. The rows of the bubbles fitted before
// keep the height they had until the fit is laid again.
function holdRows(items: readonly { bubble: HTMLElement }[]): HTMLElement[] {
  const rows = new Set<HTMLElement>();

  for (const { bubble } of items) {
    if (bubble.style.width === "" && bubble.querySelector("[data-meta-reserve]") === null) {
      continue;
    }

    const row = bubble.closest<HTMLElement>("[data-row]");

    if (row !== null) {
      rows.add(row);
    }
  }

  const held = [...rows];
  const heights = held.map((row) => row.getBoundingClientRect().height);

  held.forEach((row, index) => {
    row.style.minHeight = `${heights[index]}px`;
  });

  return held;
}

function fit(items: readonly { bubble: HTMLElement; fitted: boolean }[]): void {
  const held = holdRows(items);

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

  for (const row of held) {
    row.style.minHeight = "";
  }
}

function planBubble(bubble: HTMLElement, fitted: boolean): BubblePlan {
  const plan: BubblePlan = { bubble, fitted, reservations: [], width: null, limit: Number.POSITIVE_INFINITY, remeasure: null };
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
          // Lines a box scrolls sideways count past what the bubble may take.
          const width = Math.min(Math.ceil(bare), maxWidthOf(bubble));
          const delta = (Math.abs(width - current) < 1 ? current : width) - current;

          standing = new DOMRect(metaBox.left + delta, metaBox.top, metaBox.width, metaBox.height);
        }

        if (!crowded(target, standing)) {
          continue;
        }

        const apart = apartBoxes(target);

        const reservation: Reservation = {
          target,
          width: metaBox.width + RESERVE_GAP,
          top: metaBox.top - targetBox.top,
          height: 0,
          row: null,
        };

        // A box of its own reaching down beside the meta line would narrow beside the blank.
        if (footOf(apart, targetBox) > reservation.top + 0.5) {
          reservation.row = metaBox.height;
        }

        measure(reservation);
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

  // A blank in a row of its own takes no width beside any line.
  const reserve = wordsReservation === null || wordsReservation.row !== null ? null : { width: wordsReservation.width, top: wordsReservation.top };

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
    const blank = reservation.target.ownerDocument.createElement("i");

    blank.setAttribute("data-meta-float", "");
    blank.setAttribute("aria-hidden", "true");
    reservation.target.prepend(blank);
    reservation.target.setAttribute("data-meta-reserve", "");
    reservation.target.style.setProperty("--chat-meta-reserve-width", `${reservation.width}px`);
    place(reservation);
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

  if (plan.remeasure !== null) {
    const { words, reserve } = plan.remeasure;
    const needed = wordsWidth(plan.bubble, words, reserve);

    if (needed !== null) {
      plan.bubble.style.width = `${Math.min(plan.limit, Math.ceil(needed))}px`;
      convergeHeights(plan.reservations);
    }
  }

  guard(plan);
}

// A last run that cannot break is pushed down by the blank and the blank then follows it, so the
// reservation beside the last line can end with letters still under the meta line. Such a line has no
// room beside the meta line: the blank goes to a row of its own under the words instead.
function guard(plan: BubblePlan): void {
  const meta = plan.bubble.querySelector<HTMLElement>("[data-meta]");

  if (meta === null) {
    return;
  }

  const standing = meta.getBoundingClientRect();
  const crowdedOnes = plan.reservations.filter((reservation) => reservation.row === null && crowded(reservation.target, standing));

  if (crowdedOnes.length === 0) {
    return;
  }

  for (const reservation of crowdedOnes) {
    reservation.row = standing.height;
    measure(reservation);
    place(reservation);
  }

  const words = plan.bubble.querySelector<HTMLElement>("[data-words]:not([data-name])");

  if (plan.fitted && words !== null && crowdedOnes.some((reservation) => reservation.target === words)) {
    const bare = wordsWidth(plan.bubble, words, null);

    if (bare !== null) {
      plan.bubble.style.width = `${Math.min(maxWidthOf(plan.bubble), Math.ceil(bare))}px`;
    }
  }

  convergeHeights(plan.reservations);
}

function place(reservation: Reservation): void {
  reservation.target.style.setProperty("--chat-meta-reserve-top", `${reservation.top}px`);
  reservation.target.style.setProperty("--chat-meta-reserve-height", `${reservation.height}px`);
}

// Beside the last line the blank ends at the content's foot; in a row of its own it starts there, with
// the same gap under the box that stands beside a last line.
function measure(reservation: Reservation): void {
  const foot = contentHeight(reservation.target);

  if (reservation.row === null) {
    reservation.height = foot;

    return;
  }

  const apartFoot = footOf(apartBoxes(reservation.target), reservation.target.getBoundingClientRect());

  // Rounded up: a float starting a fraction of a pixel inside a box narrows it.
  if (foot <= apartFoot + 0.5) {
    reservation.top = Math.ceil(apartFoot);
    reservation.height = reservation.top + RESERVE_GAP + reservation.row;

    return;
  }

  // Where letters end the content, the float stands under their line box, which reaches past the
  // letters; the line spacing is the gap there.
  reservation.top = Math.ceil(Math.max(foot, linesHeight(reservation.target)));
  reservation.height = reservation.top + reservation.row;
}

// The height of the target's lines and boxes alone, with the reservation taken out.
function linesHeight(target: HTMLElement): number {
  const float = target.querySelector<HTMLElement>(":scope > [data-meta-float]");

  if (float === null) {
    return 0;
  }

  const look = getComputedStyle(target);

  target.removeAttribute("data-meta-reserve");
  float.style.display = "none";

  const height = target.getBoundingClientRect().height - Number.parseFloat(look.paddingBottom) - Number.parseFloat(look.borderBottomWidth);

  float.style.display = "";
  target.setAttribute("data-meta-reserve", "");

  return height;
}

// The foot of the lowest of the boxes, from the head of the box they stand in.
function footOf(boxes: readonly DOMRect[], within: DOMRect): number {
  return Math.max(0, ...boxes.map((box) => box.bottom - within.top));
}

// The boxes under the target that stand beside no float: each lays out its own content, and narrows where
// a float stands next to it, and a box marked `data-meta-apart` holds a mark of its own at its corner.
function apartBoxes(target: HTMLElement): DOMRect[] {
  const boxes: DOMRect[] = [];

  for (const element of target.querySelectorAll<HTMLElement>("*")) {
    const look = getComputedStyle(element);

    if (look.display.startsWith("inline") || look.position === "absolute" || look.position === "fixed") {
      continue;
    }

    // A fold's chevron stands in the box's own corner, where no float can reach it.
    if (element.matches("[data-meta-apart], pre") || /flex|grid|table|flow-root|-webkit-box/.test(look.display) || !["visible", "clip"].includes(look.overflowX) || element.matches("table, img, svg, video, canvas, iframe, hr")) {
      boxes.push(element.getBoundingClientRect());
    }
  }

  return boxes;
}

// The reservation's float is as tall as the text it stands beside, so it never adds a line or height
// to the bubble. Once its width has flowed the words again a line may have joined them, so its height
// is measured again until it settles. Beside the last line the top stays where the meta line first stood
// so the blank does not jump up and down as the words grow.
function convergeHeights(reservations: readonly Reservation[]): void {
  for (const reservation of reservations) {
    for (let pass = 0; pass < 3; pass += 1) {
      const { height } = reservation;

      measure(reservation);

      if (Math.abs(reservation.height - height) <= 0.5) {
        reservation.height = height;
        break;
      }

      place(reservation);
    }
  }
}

function clearReservations(bubble: HTMLElement): void {
  for (const target of bubble.querySelectorAll<HTMLElement>(`${RESERVED_TARGETS}, [data-meta-reserve]`)) {
    target.querySelector(":scope > [data-meta-float]")?.remove();
    target.removeAttribute("data-meta-reserve");
    target.style.removeProperty("--chat-meta-reserve-width");
    target.style.removeProperty("--chat-meta-reserve-top");
    target.style.removeProperty("--chat-meta-reserve-height");
  }
}

// Whether any letter in sight of the target, or any box of its own standing in it, is under the meta line.
function crowded(target: HTMLElement, meta: DOMRect): boolean {
  return [...letterBoxes(target, true), ...apartBoxes(target)].some((box) => overlaps(box, meta));
}

function overlaps(line: DOMRect, meta: DOMRect): boolean {
  return line.width > 0 && line.height > 0 && line.right > meta.left && line.left < meta.right && line.bottom > meta.top && line.top < meta.bottom;
}

// The height of what the target holds, measured from the foot of its lines and blocks so a float of
// the same height never stands past the content and adds a line or height of its own.
function contentHeight(target: HTMLElement, box: DOMRect = target.getBoundingClientRect()): number {
  const boxes = wordBoxes(target, true);

  if (boxes.length === 0) {
    return Math.round(box.height * 100) / 100;
  }

  const bottom = Math.max(...boxes.map((line) => line.bottom));

  return Math.round(Math.max(0, bottom - box.top) * 100) / 100;
}

// Keeps a bubble fitted while it stands: `fit` fits it with the others put in by the same update, and
// the row it stands in changing size — the room around it widening or narrowing, or what the bubble
// holds growing or shrinking — fits it again a frame later. What stands in a reserved part is watched
// as well: the blank under a box holds the height the box had, so a box folding shut leaves the row as
// tall as it was and only the box's own size says it changed. Fitting changes the bubble's width, and
// the row and those boxes with it, so what it lays is recorded as the size to compare against.
export function keepFitted(bubble: HTMLElement, fitted: () => boolean): { fit: () => void; stop: () => void } {
  const row = bubble.closest<HTMLElement>("[data-row]") ?? bubble;
  const watched = new Set<Element>();
  let laid = "";
  let frame = 0;
  let observer: ResizeObserver | null = null;

  const boxes = (): Element[] =>
    [...bubble.querySelectorAll<HTMLElement>(RESERVED_TARGETS)].flatMap((target) => [...target.querySelectorAll(":scope > :not([data-meta-float])")]);

  // The boxes standing in the reserved parts now: those gone are let go and those new are watched.
  function sync(): void {
    const now = new Set(boxes());

    for (const box of watched) {
      if (!now.has(box)) {
        observer?.unobserve(box);
        watched.delete(box);
      }
    }

    for (const box of now) {
      if (!watched.has(box)) {
        observer?.observe(box);
        watched.add(box);
      }
    }
  }

  const sizeOf = (): string => `${row.offsetWidth}x${row.offsetHeight}:${[...watched].map((box) => (box as HTMLElement).offsetHeight).join(",")}`;

  function fit(): void {
    if (waiting.size === 0) {
      queueMicrotask(fitWaiting);
    }

    waiting.set(bubble, {
      fitted: fitted(),
      done: () => {
        sync();
        laid = sizeOf();
      },
    });
  }

  if (typeof ResizeObserver === "undefined") {
    return { fit, stop: () => waiting.delete(bubble) };
  }

  observer = new ResizeObserver(() => {
    sync();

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
      observer?.disconnect();
      watched.clear();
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

  // Lines cut from sight count for the width, so opening and closing them never moves it, but keep no blank.
  for (const line of wordBoxes(words)) {
    widest = Math.max(widest, line.right - start);
  }

  if (reserve !== null) {
    for (const line of wordBoxes(words, true)) {
      if (line.bottom > floor) {
        widest = Math.max(widest, line.right - start + reserve.width);
      }
    }
  }

  // A quote, a pre block and a passage's card keep room after their lines.
  for (const block of words.querySelectorAll<HTMLElement>("blockquote, pre, [data-quote] > button")) {
    widest = Math.max(widest, partReach(block, start));
  }

  const meta = body.querySelector<HTMLElement>("[data-meta]");

  if (meta !== null) {
    widest = Math.max(widest, meta.getBoundingClientRect().width);
  }

  for (const part of bubble.querySelectorAll<HTMLElement>("[data-name], [data-quote]")) {
    widest = Math.max(widest, partReach(part, start));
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
// which keeps its own width. `shownOnly` leaves out the lines a box above them cuts from sight.
function wordBoxes(words: HTMLElement, shownOnly = false): DOMRect[] {
  const blocks = [...words.querySelectorAll<HTMLElement>("*")].filter((element) => {
    const look = getComputedStyle(element);

    // A box that only clips what it holds, as a closed quote does, keeps no width of its own.
    return !look.display.startsWith("inline") && (!["visible", "clip"].includes(look.overflowX) || element.matches("table, img, svg, video, canvas, iframe, hr"));
  });

  return [...letterBoxes(words, shownOnly), ...blocks.map((element) => element.getBoundingClientRect())];
}

// Every line of a part's letters, laid out whole even where only their start is shown, and every
// inline box among them: inline code keeps room round its letters, and a picture inline is a box of
// its own.
function letterBoxes(part: HTMLElement, shownOnly = false): DOMRect[] {
  const boxes: DOMRect[] = [];
  const range = part.ownerDocument.createRange();
  const walker = part.ownerDocument.createTreeWalker(part, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    range.selectNodeContents(node);

    const foot = shownOnly ? shownFoot(node.parentElement, part) : Number.POSITIVE_INFINITY;

    boxes.push(...[...range.getClientRects()].filter((box) => box.width > 0 && box.top < foot));
  }

  for (const element of part.querySelectorAll<HTMLElement>("*")) {
    if (getComputedStyle(element).display.startsWith("inline")) {
      const foot = shownOnly ? shownFoot(element.parentElement, part) : Number.POSITIVE_INFINITY;

      boxes.push(...[...element.getClientRects()].filter((box) => box.top < foot));
    }
  }

  return boxes;
}

// The foot of what is shown inside the nearest box under `part` that cuts its content, from `from` up.
function shownFoot(from: Element | null, part: HTMLElement): number {
  for (let element = from; element !== null && element !== part; element = element.parentElement) {
    const look = getComputedStyle(element);

    if (look.overflowY !== "visible") {
      return element.getBoundingClientRect().bottom - Number.parseFloat(look.paddingBottom) - Number.parseFloat(look.borderBottomWidth);
    }
  }

  return Number.POSITIVE_INFINITY;
}

// How far a part would reach: its letters and pictures, and the room the part keeps after them. A part of
// the head — the name, and the line of the message answered — reaches so on one line of its own, where it
// may be cut short to the bubble.
function partReach(part: HTMLElement, start: number): number {
  const look = getComputedStyle(part);
  const after = Number.parseFloat(look.paddingRight) + Number.parseFloat(look.borderRightWidth);
  const boxes = [...letterBoxes(part), ...[...part.querySelectorAll("img, video")].map((element) => element.getBoundingClientRect())];

  return Math.max(0, ...boxes.map((box) => box.right - start)) + after;
}
