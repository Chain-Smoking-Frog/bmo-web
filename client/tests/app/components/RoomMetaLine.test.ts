import { describe, expect, test } from "bun:test";

// The meta line at a bubble's foot, read from the file that ships: only the time and its marks stand on it, at the
// line's trailing end; it is laid over the bubble's content at its trailing foot, over a picture's foot, or beside
// a sticker's, and it always tells the row how wide it stands there so the bubble keeps room for it.

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomMetaLine.vue", import.meta.url)).text();
const template = source.slice(0, source.indexOf("<script"));
const script = source.slice(source.indexOf("<script"));

// The line itself, and its trailing end.
const line = /<div[^>]*data-meta[^>]*>/.exec(template)?.[0] ?? "";
const trail = template.slice(template.indexOf("data-meta-trail"));

describe("the line and its clock", () => {
  test("stands only where the row has a clock, and carries nothing but the clock slot", () => {
    expect(template).toContain('<div v-if="props.clock"');
    expect(template).toContain('<slot name="clock" />');
    expect(template).not.toContain('<slot name="lead"');
    expect(template).not.toContain('<slot name="took"');
    // Nothing of the chips, their spreads or the round's record stands here any more.
    expect(template).not.toContain("data-spread");
    expect(template).not.toContain("LineChip");
    expect(template).not.toContain("TokenChip");
    expect(script).not.toContain("$fetch");
    expect(script).not.toContain("useBotEvents");
  });

  test("is one size, one line height and one colour on one middle line, its figures tabular", () => {
    expect(line).toContain("flex min-w-0 flex-wrap items-end");
    expect(line).toContain("text-sm leading-(--chat-meta-line) whitespace-nowrap tabular-nums");
  });

  test("stands its clock at the trailing end, at the bubble's trailing edge", () => {
    const trailTag = trail.slice(0, trail.indexOf(">"));

    expect(trailTag).toContain("ms-auto");
    expect(trailTag).toContain("shrink-0");
    expect(trail).toContain('<slot name="clock" />');
  });
});

describe("where the line stands", () => {
  test("inside the bubble, over its content at the trailing foot, muted", () => {
    expect(script).toContain('return "pointer-events-none absolute end-(--chat-pad-x) bottom-(--chat-pad-y) z-10 text-muted";');
    expect(script).not.toContain("afterWords");
    expect(template).not.toContain("data-meta-inline");
    expect(script).not.toContain("basis-full");
  });

  test("marks itself as over its ground only on a picture's foot or beside a sticker, so the words keep a blank for it otherwise", () => {
    expect(line).toContain(':data-meta-over="over ? \'\' : undefined"');
    expect(script).toContain("const over = computed<boolean>(() => props.overPicture || props.besidePicture);");
    expect(script).toContain("watch(\n  trailWidth,\n  (width) => emit(\"room\", width),");
  });

  test("over a picture's foot, or beside a sticker's, on the overlay chip's own ground", () => {
    expect(script).toContain("const over = computed<boolean>(() => props.overPicture || props.besidePicture);");
    expect(script).toContain("absolute end-1 bottom-1 bg-black/50");
    expect(script).toContain("bg-black/60");
    expect(script).toContain("select-none [-webkit-user-drag:none]");
  });
});

describe("the width the bubble keeps for it", () => {
  test("is read off the page the moment the line is put in, before the observer is asked", () => {
    expect(script).toContain("const observer = new ResizeObserver(measure);");
    expect(script.indexOf("    measure();")).toBeGreaterThan(script.indexOf("new ResizeObserver(measure)"));
    expect(script.indexOf("    measure();")).toBeLessThan(script.indexOf("observer.observe(element)"));
  });

  test("travels to the row as the room the line asks for, whatever its placement", () => {
    expect(script).toContain("watch(\n  trailWidth,\n  (width) => emit(\"room\", width),");
    expect(script).not.toContain("inline");
  });
});
