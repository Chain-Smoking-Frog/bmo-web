import { describe, expect, test } from "bun:test";

// The meta line at a bubble's foot, read from the file that ships: only the time and its marks stand on it, at the
// line's trailing end; it goes inline at the end of the words' last line, over a picture's foot, or beside a
// sticker's, and it tells the row how wide it stands there so the words keep a blank for it.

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
    // Nothing of the chips, their spreads or the turn's record stands here any more.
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
  test("at the end of the words' last line only where it follows them straight and its width is known", () => {
    expect(script).toContain("const inline = computed<boolean>(() => props.afterWords && !over.value && trailWidth.value !== null);");
    expect(template).toContain(':data-meta-inline="inline ? \'\' : undefined"');
  });

  test("over a picture's foot, or beside a sticker's, on the overlay chip's own ground", () => {
    expect(script).toContain("const over = computed<boolean>(() => props.overPicture || props.besidePicture);");
    expect(script).toContain("absolute end-1 bottom-1 bg-black/50");
    expect(script).toContain("bg-black/60");
    expect(script).toContain("select-none [-webkit-user-drag:none]");
  });

  test("else on a line of its own under the words, muted", () => {
    expect(script).toContain('return "basis-full text-muted";');
  });
});

describe("the width the words keep blank for it", () => {
  test("is read off the page the moment the line is put in, before the observer is asked", () => {
    expect(script).toContain("const observer = new ResizeObserver(measure);");
    expect(script.indexOf("    measure();")).toBeGreaterThan(script.indexOf("new ResizeObserver(measure)"));
    expect(script.indexOf("    measure();")).toBeLessThan(script.indexOf("observer.observe(element)"));
  });

  test("travels to the row as the room the words keep, and is nothing while the line stands on its own line", () => {
    expect(script).toContain('(width) => emit("room", width)');
    expect(script).toContain("() => (inline.value ? trailWidth.value : null)");
  });
});
