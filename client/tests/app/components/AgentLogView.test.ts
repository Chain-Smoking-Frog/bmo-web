import { describe, expect, test } from "bun:test";

// What keeps a reader at the end of an agent's log. Lines arrive while it is being read, and the
// window the log is read through changes size under it too: the box the owner types work into
// stands at the foot of an agent's screen and appears once the catalogue has answered whether
// this agent is one that can be launched into. Either way the end of the log moves, and a reader
// who was standing on it and is then left a box's height above it has had the screen taken out
// from under them for no reason they can see.
//
// The rule is the one the room's own feed is held to: watch the two heights rather than a list of
// the things that change them, because a list is the shape that leaves out whatever is put at the
// foot of the screen next. It is read off the file that ships — a rule about when a line runs is
// something a rendered screen would name as neither.

const source = await Bun.file(new URL("../../../apps/web/app/components/AgentLogView.vue", import.meta.url)).text();

describe("what keeps a reader at the end of a log", () => {
  test("there is source to read, so nothing below passes on an empty string", () => {
    expect(source.length).toBeGreaterThan(500);
    expect(source).toContain("function onContentGrew()");
  });

  test("watches the two heights themselves rather than a list of what changes them", () => {
    expect(source).toContain("new ResizeObserver(() => onContentGrew())");
    // The lines and the window the lines are read through.
    expect(source).toContain("for (const box of [feedRef.value?.$el, element])");
    expect(source).toContain("grewWatch.observe(box)");
  });

  // A work view's head — its prompt and its stages — is read after the lines and stands above them in the same box,
  // so a log opened at its end would be pushed off it as the head arrives.
  test("watches every block of the box it scrolls in, so a head standing late above the log keeps the end in view", () => {
    expect(source).toContain("for (const block of element?.children ?? [])");
    expect(source).toContain("grewWatch.observe(block)");
  });

  test("carries only a reader who was standing at the end", () => {
    const at = source.indexOf("function onContentGrew()");
    const body = source.slice(at, source.indexOf("}", source.indexOf("{", at) + 1));

    expect(body).toContain("if (stick.value)");
    expect(body).toContain("scrollToBottom()");
  });

  // A worker's box arrives after the log has been read to its end, and on a phone it is taller than
  // the distance still counted as the end: the scroll the browser makes as the window shrinks under
  // it would otherwise be read as the reader leaving, and the next line would arrive out of sight.
  test("a scroll that comes with the window or the lines changing size keeps a reader at the end", () => {
    const at = source.indexOf("function onScroll()");
    const body = source.slice(at, source.indexOf("\n}\n", at));

    expect(body).toContain("element.clientHeight !== measured.window || element.scrollHeight !== measured.content");
    expect(body).toContain("if (resized && stick.value)");
    expect(body).toContain("scrollToBottom()");
  });

  test("and stops watching with the view that asked", () => {
    expect(source).toContain("grewWatch?.disconnect()");
  });
});

describe("reading on past either end of a log", () => {
  test("reads the lines above as its head comes into view and those past what is held as its tail does, with no button", () => {
    expect(source).not.toContain("agents.action.older_lines");
    expect(source).not.toContain("agents.action.newer_lines");
    expect(source).toContain('<div ref="head" class="min-h-1 self-center">');
    expect(source).toContain('<div ref="tail" class="min-h-1" />');
    expect(source).toContain('const atHead = useFootInView(head, headBusy, { rootMargin: "200px" });');
    expect(source).toContain('const atTail = useFootInView(tail, tailBusy, { rootMargin: "200px" });');
    expect(source).toContain("more: () => log.older.value && !log.failure.value,");
    expect(source).toContain("more: () => log.newer.value && !log.failure.value,");
  });

  test("keeps the reader's place as lines land above, and says where the log starts", () => {
    expect(source).toContain("next: async () => (await loadOlder()) > 0");
    expect(source).toContain("element.scrollTop += element.scrollHeight - height;");
    expect(source).toContain('<p v-if="!log.older.value && shownRows.length > 0" class="text-sm text-dimmed">');
  });
});

// Opened at its end, the log was drawn and then scrolled down where the reader could watch it travel, and the head
// in view on the way read older pages that pushed the end further off. It is laid out unseen and stood at its end
// first, nothing above it read until then, and only then shown.
describe("opening a log at its end", () => {
  test("lays its lines out unseen and shows them once they stand at the end", () => {
    expect(source).toContain(':class="{ invisible: !opened }"');
    expect(source).toContain("await settleAtEnd();");
    expect(source).toContain("opened.value = true;");
  });

  test("reads nothing above or past its lines before it stands at its opening place", () => {
    expect(source).toContain("const headBusy = computed(() => !opened.value ||");
    expect(source).toContain("const tailBusy = computed(() => !opened.value ||");
  });

  // A job's own lines are read from their newest wherever a screen stands at one — a job's whole log, one stage's
  // stretch of them, the cell of an agent working on it — and the lines above come only as the reader asks for them
  // (docs/web.md, 「The work view」 and 「The co-work step dialog」).
  test("opens at its end for the whole log, for a job's own lines, and for any place its holder says so", () => {
    const at = source.indexOf("async function open()");
    const body = source.slice(at, source.indexOf("\n}\n", at));
    const end = body.slice(0, body.indexOf("return;"));

    expect(body).toContain('if (asked === null || props.end || "job" in asked) {');
    expect(end).toContain("await log.load()");
    expect(end).toContain("await settleAtEnd()");
    // One read of the opening size, and no older read before it stands: the place's own reading, and the page above it
    // read while unseen, belong to the other branch alone.
    expect(end).not.toContain("loadOlder");
    expect(end).not.toContain("loadAt");
  });

  // A place naming one run of the agent's log, or a moment of it, is where the reader asked to be stood: the screen
  // came for that run or that second, not for the log's newest.
  test("stands the reader at a place naming one run or a moment", () => {
    const at = source.indexOf("async function open()");
    const body = source.slice(at, source.indexOf("\n}\n", at));
    const place = body.slice(body.indexOf("return;"));

    // Nothing carries the view to the end while that place is read.
    expect(place).toContain("stick.value = false;");
    expect(place).toContain("const first = await log.loadAt(asked);");
    // The place's own line is the top of the view when the lines are shown, and holds there while the rest arrives.
    expect(place).toContain("anchor.value = first;");
    expect(place).toContain("holdAnchor();");
  });

  // The rest of the page starting holds the frames back, so a wait for a row's height to hold would keep the newest
  // lines unseen for as long as that takes (docs/web.md, 「The work view」).
  test("stands at the end and shows its lines at the first frame they stand there in, waiting for nothing else", () => {
    const at = source.indexOf("async function settleAtEnd()");
    const body = source.slice(at, source.indexOf("\n}\n", at));

    expect(body.match(/element\.scrollTop = element\.scrollHeight;/g)?.length).toBe(2);
    expect(body.match(/requestAnimationFrame/g)?.length).toBe(1);
    expect(body).not.toContain("for (");
    expect(body).toContain("stick.value = true;");
  });

  // A stage still writing its lines is followed at its end — and only while the reader stands there. Once they have
  // scrolled up to read, the next line arriving moves nothing of what they read; the way back is the button over the
  // log's foot, which reads what lies past what is held before it stands at the end.
  test("follows a stage's new lines only while the reader stands at the end of them", () => {
    const at = source.indexOf("async function follow()");
    const body = source.slice(at, source.indexOf("\n}\n", at));

    expect(body).toContain("const added = await log.follow();");
    expect(body).toContain("if (added > 0 && stick.value)");
    expect(body).toContain("await scrollToBottom()");
    // Whether the reader stands at the end is what is kept, not the scroll position: lines arrive while they read.
    expect(source).toContain("stick.value = atBottom();");
    // The view stands at its end from the first frame, so a running stage is followed from there.
    expect(source).toContain("const stick = ref(true);");
    // And back to it stands over the log's foot only once they have left it.
    expect(source).toContain('v-if="opened && !stick && shownRows.length > 0"');
    expect(source).toContain("data-log-to-end");
  });

  // A reader who has left the end reads from a line, and the page brought in above it leaves it where it stands: what
  // is held is the line itself and how far it stood below the top of the view, not a height measured once, so a line
  // settling its height after the read moves the page and not the reader (docs/web.md, 「The work view」). The line is
  // taken up where they come to stand and let go at the end, so a reader scrolling of their own accord is never pulled
  // back to where a read found them.
  test("holds the line a reader who left the end reads from, where they had it", () => {
    const at = source.indexOf("async function loadOlder()");
    const body = source.slice(at, source.indexOf("\n}\n", at));

    // The line is taken up before the page goes in, stood back where it was after it came and kept over the frames and
    // the growths that follow.
    expect(body).toContain("const taken = element === null || stick.value ? null : heldLine(element);");
    expect(body).toContain("readFrom = keep;");
    expect(body).toContain("holdLine(element, keep);");
    expect(body.match(/holdLine\(element, keep\)/g)?.length).toBe(2);
    // A reader still moving while the page was read is held where they came to stand, not where the read started.
    expect(body).toContain("const keep = readFrom === standing ? taken : readFrom;");
    expect(body).toContain("requestAnimationFrame");
    // What grew above the reader is still nudged for, the held line standing on top of it.
    expect(body).toContain("element.scrollTop += element.scrollHeight - height;");

    // Anything that changes the log's shape holds the line, not only the read that brought a page: a line settling its
    // height after the read, or a spend arriving under the run it ended, is the same drift.
    const grew = source.slice(source.indexOf("function onContentGrew()"), source.indexOf("\n}\n", source.indexOf("function onContentGrew()")));

    expect(grew).toContain("holdLine(element, readFrom);");
    // And the line is let go where the reader comes back to the end.
    const bottom = source.slice(source.indexOf("async function scrollToBottom()"), source.indexOf("\n}\n", source.indexOf("async function scrollToBottom()")));

    expect(bottom).toContain("readFrom = null;");

    // What is held is where that row stood for them, which need not be the top of the view, and a result folded under
    // the call it answers is read by that call.
    const take = source.slice(source.indexOf("function heldLine"), source.indexOf("\n}\n", source.indexOf("function heldLine")));

    expect(take).toContain("box.getBoundingClientRect().bottom > top + 1");
    expect(take).toContain("offset: box.getBoundingClientRect().top - top");

    const keep = source.slice(source.indexOf("function holdLine"), source.indexOf("\n}\n", source.indexOf("function holdLine")));

    expect(keep).toContain("element.scrollTop += row.getBoundingClientRect().top - viewTop(element) - held.offset;");

    // A scroll of the reader's own only says where they came to stand: nothing is moved for them, so a reader going up
    // of their own accord is never pulled back.
    const scroll = source.slice(source.indexOf("function onScroll()"), source.indexOf("\n}\n", source.indexOf("function onScroll()")));

    expect(scroll).not.toContain("holdLine");
    expect(scroll).toContain("readFrom = stick.value ? null : heldLine(element);");
    expect(scroll).toContain("stick.value = atBottom();");
    expect(source).toContain("anchor.value = null;");
  });
});
