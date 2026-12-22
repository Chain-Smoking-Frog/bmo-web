import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { computed, createRenderer, defineComponent, nextTick, onMounted, onScopeDispose, readonly, ref, shallowRef, watch } from "vue";

import { ANSWER_WAIT_MS, otherAnswererOf, retryDelay, runKey, shouldRefresh, ROUND_ENDED, useBotEvents, useLiveRefresh, useRoomRun } from "../../../apps/web/app/domain/events";
import { holdCatalogue } from "../../../apps/web/app/domain/agents";
import { TAB_OPENED } from "../../../apps/web/app/domain/room-removal";

import type { BotEvent, BotEventType, ChatRound, LiveSnapshot, RunProgress, RoundSpeaker } from "../../../apps/web/shared/types";
import type { BotStream, RefreshCause, RefreshQuestion, RoomOutcome, RoomRun, RunState } from "../../../apps/web/app/domain/events";
import KO from "../../fixtures/app/domain/events.test.ko.json";

const watched: readonly BotEventType[] = ["sent", "todo"];
const eventsSource = await Bun.file(new URL("../../../apps/web/app/domain/events.ts", import.meta.url)).text();

function question(cause: RefreshCause, over: Partial<RefreshQuestion> = {}): RefreshQuestion {
  return { cause, type: null, on: watched, connected: true, busy: false, ...over };
}

describe("what the news makes a screen do", () => {
  test("an event the screen reads back on is read back on", () => {
    expect(shouldRefresh(question("event", { type: "sent" }))).toBe(true);
    expect(shouldRefresh(question("event", { type: "todo" }))).toBe(true);
  });

  test("news about something else is not this screen's", () => {
    expect(shouldRefresh(question("event", { type: "run-progress" }))).toBe(false);
    expect(shouldRefresh(question("event", { type: "judgement" }))).toBe(false);
  });

  test("a screen that reads back on nothing reads on no event", () => {
    expect(shouldRefresh(question("event", { type: "sent", on: [] }))).toBe(false);
  });
});

describe("the stream coming back", () => {
  test("everything is read back once, since the gap announced nothing", () => {
    expect(shouldRefresh(question("reopen", { connected: true }))).toBe(true);
  });

  test("it is read back whether or not the open has been counted yet", () => {
    expect(shouldRefresh(question("reopen", { connected: false }))).toBe(true);
  });
});

describe("the screen's own clock", () => {
  test("it reads while the stream is down", () => {
    expect(shouldRefresh(question("clock", { connected: false }))).toBe(true);
  });

  test("it reads nothing while the stream is carrying the news", () => {
    expect(shouldRefresh(question("clock", { connected: true }))).toBe(false);
  });

  test("is not installed for an SSE-only screen", () => {
    expect(eventsSource).toContain("options.everyMs === undefined");
    expect(eventsSource).toContain("? null");
  });
});

describe("a screen with something in hand", () => {
  test("nothing is written over it, whatever asks", () => {
    for (const cause of ["event", "reopen", "clock"] as const) {
      expect(shouldRefresh(question(cause, { type: "sent", connected: false, busy: true }))).toBe(false);
    }
  });
});

describe("what ends a round", () => {
  test("the endings are the whole of it, a stop among them", () => {
    expect([...ROUND_ENDED].sort()).toEqual(["run-cut", "run-failed", "run-stopped", "sent", "skipped", "waited"]);
  });

  test("a downgraded model is not an ending: the run goes on to answer", () => {
    expect(ROUND_ENDED).not.toContain("downgraded");
  });
});

describe("news that belongs to another screen", () => {
  test("a room speaking moves that room's archive and no screen watching rounds", () => {
    expect(ROUND_ENDED).not.toContain("message");
    expect(shouldRefresh(question("event", { type: "message", on: ROUND_ENDED }))).toBe(false);
  });

  test("a room's own screen takes it, since nothing else tells that room a message landed", () => {
    expect(shouldRefresh(question("event", { type: "message", on: ["message"] }))).toBe(true);
  });
});

// What one room's screen shows while the chat agent is answering it. The composable that holds it is Nuxt's
// code — it makes refs, it hangs itself on a component's mount, and it opens the bot's stream —
// and none of those three is here: no Nuxt to auto-import from, no browser to mount into, no bot
// to stream from. So each is stood up: Vue's own reactivity under the names Nuxt would have
// given it, a renderer that draws to nothing, and a stream whose frames this file writes.
Object.assign(globalThis, {
  computed,
  onMounted,
  onScopeDispose,
  readonly,
  ref,
  shallowRef,
  watch,
  useRuntimeConfig: () => ({ app: { baseURL: "" } })
});

// The bot's stream as the control API writes it: the numbered events under one name, and the
// picture the stream opens with under another.
class FakeStream {
  static opened: FakeStream | null = null;

  private readonly handlers = new Map<string, (message: { data: string }) => void>();

  constructor(public readonly url: string) {
    FakeStream.opened = this;
  }

  addEventListener(name: string, handler: (message: { data: string }) => void): void {
    this.handlers.set(name, handler);
  }

  close(): void {
    // Nothing is held open, so there is nothing to let go of.
  }

  write(name: string, data: unknown): void {
    this.handlers.get(name)?.({ data: JSON.stringify(data) });
  }
}

Object.assign(globalThis, { EventSource: FakeStream });

// The browser's frames, run when a test reads a screen, as a browser would have drawn them by then: the record hands a
// round's progress to the screens on the next frame.
const frames = new Map<number, () => void>();
let frameCount = 0;

Object.assign(globalThis, {
  requestAnimationFrame: (run: () => void) => {
    frameCount += 1;
    frames.set(frameCount, run);

    return frameCount;
  },
  cancelAnimationFrame: (frame: number) => frames.delete(frame)
});

function drawFrames(): void {
  const due = [...frames.values()];

  frames.clear();
  due.forEach((run) => run());
}

const nothing = {} as never;
const { createApp } = createRenderer<object, object>({
  insert: () => undefined,
  remove: () => undefined,
  patchProp: () => undefined,
  createElement: () => nothing,
  createText: () => nothing,
  createComment: () => nothing,
  setText: () => undefined,
  setElementText: () => undefined,
  parentNode: () => null,
  nextSibling: () => null
});

// The bot's ids count one run of it and only ever go up; the screen throws away anything it has
// already seen, so a test's events carry on from where the last test's left off.
let lastEventId = 0;
// The time the stream's live events stand at, after the tab opened: anything before that is ring replay.
const BASE_AT = TAB_OPENED + 60;

function botEvent(over: Partial<BotEvent> & { type: BotEventType }): BotEvent {
  lastEventId += 1;

  if (over.type === "todo-talk") {
    throw new Error("Room event fixtures do not construct an item's events");
  }

  return { id: lastEventId, at: BASE_AT, chatId: -1003, messageId: null, ...over } as BotEvent;
}

function chatRound(over: Partial<ChatRound> = {}): ChatRound {
  return { chatId: -1003, since: BASE_AT - 100, messages: 2, instructions: 0, ...over };
}

function picture(rounds: ChatRound[]): LiveSnapshot {
  return { at: BASE_AT, runs: [], compacting: [], rounds };
}

interface Screen {
  // The one block of a room only the chat agent answers in these tests.
  run: () => RunState | null;
  runs: () => RunState[];
  // The rounds at work, without those standing their block through their ending.
  running: () => RunState[];
  // The rounds as the screen holds them before the browser draws its next frame.
  undrawn: () => RunState[];
  // Whether the record stands what the bot last said.
  current: () => boolean;
  outcome: () => RoomOutcome | null;
  settled: () => number;
  // One frame of the stream, by the name the control API wrote it under.
  write: (name: string, data: unknown) => void;
  // The read a screen answers an ending with, which stands out until this is called. It is the
  // room's own read of the archive, and what the screen shows while it is out is the whole of
  // what an ending has to get right.
  finishRead: () => Promise<void>;
}

// A screen watching one room, mounted and taken down again the way a page is. It is taken down
// however the body ends: the stream is opened for the first screen that asks and closed when the
// last of them goes, so a screen left standing would take the next test's stream away.
function watching(chatId: number, body: (screen: Screen) => void | Promise<void>, answered?: (run: RunState) => boolean): void | Promise<void> {
  let held: RoomRun | null = null;
  let settled = 0;
  let finish: (() => void) | null = null;
  const app = createApp(
    defineComponent({
      setup() {
        held = useRoomRun(chatId, {
          onJudgement: () => undefined,
          onSettled: () => {
            settled += 1;

            return new Promise<void>((resolve) => {
              finish = resolve;
            });
          },
          ...(answered === undefined ? {} : { answered })
        });

        return () => null;
      }
    })
  );

  app.mount({});

  const stream = FakeStream.opened;

  if (held === null || stream === null) {
    throw new Error("the screen opened no stream");
  }

  const view = held as RoomRun;

  const screen: Screen = {
    run: () => {
      drawFrames();

      return view.runs.value.at(-1) ?? null;
    },
    runs: () => {
      drawFrames();

      return view.runs.value;
    },
    running: () => {
      drawFrames();

      return view.running.value;
    },
    undrawn: () => view.runs.value,
    current: () => view.current.value,
    outcome: () => view.outcome.value,
    settled: () => settled,
    write: (name, data) => stream.write(name, data),
    finishRead: async () => {
      finish?.();
      finish = null;

      // Two turns of the microtask queue: one for the read itself, one for what was waiting on it.
      await Promise.resolve();
      await Promise.resolve();
    }
  };

  let done: void | Promise<void>;

  try {
    done = body(screen);
  } catch (error) {
    app.unmount();

    throw error;
  }

  if (done instanceof Promise) {
    return done.finally(() => app.unmount());
  }

  app.unmount();
}

describe("the block a room shows while the chat agent is answering it", () => {
  test("a screen arriving in the middle of a round reads it off the picture alone", () => {
    watching(-1003, (screen) => {
      expect(screen.run()).toBeNull();

      screen.write("live", picture([chatRound({ messages: 2, instructions: 1 })]));

      const run = screen.run();

      // No event began this round as far as this screen is concerned: it was not there for it, so
      // the block stands from where the round itself began.
      expect(run?.startedAt).toBe(BASE_AT - 100);
      expect(run?.received).toEqual({ messages: 2, instructions: 1 });
      expect(run?.progress).toBeNull();
    });
  });

  test("the picture reaches the screen the same whether it opened the stream or the bot sent it", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "live", chatId: 0, live: picture([chatRound({ messages: 3 })]) }));

      expect(screen.run()?.received).toEqual({ messages: 3, instructions: 0 });
    });
  });

  test("another room's round is not this room's block", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([chatRound({ chatId: -1009 })]));

      expect(screen.run()).toBeNull();
    });
  });

  test("the event that follows the picture fills that same block rather than opening a second", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([chatRound({ messages: 2, instructions: 1 })]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));

      const run = screen.run();

      // One block: the event fills the block the picture opened, and what the picture said the
      // round was handed is still there, the event having said nothing of it.
      expect(run?.messageId).toBe("41");
      expect(run?.received).toEqual({ messages: 2, instructions: 1 });
    });
  });

  // A screen that missed the round's start has the message the round reads last from the picture, and a message pushed
  // into the round moves it on with no event of its own; a picture from a bot that names none leaves it as it was.
  test("the message the round reads last is the picture's, and a push moves it on", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([chatRound({ messageId: "41" })]));

      expect(screen.run()?.messageId).toBe("41");

      screen.write("live", picture([chatRound({ messages: 3, messageId: "42" })]));

      expect(screen.run()?.messageId).toBe("42");

      screen.write("live", picture([chatRound({ messages: 3 })]));

      expect(screen.run()?.messageId).toBe("42");
    });
  });

  // Another supervisor's round names who answers (the agency's docs/supervisors.md), and its block wears that name rather
  // than the chat agent's; the chat agent's own round names nobody. In a room both answer, each round is a block of its own.
  test("another supervisor's round and the chat agent's stand as two blocks, and each ending closes its own", async () => {
    const other = { id: 1_000_000_007, name: KO.line_316 };

    await watching(-1003, async (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: other }));
      screen.write("bot", botEvent({ type: "run-started", messageId: "42" }));

      expect(screen.runs().map((run) => [run.messageId, run.speaker])).toEqual([["41", other], ["42", undefined]]);

      screen.write("bot", botEvent({ type: "sent", messageId: "43", speaker: other }));
      await screen.finishRead();

      expect(screen.runs().map((run) => run.messageId)).toEqual(["42"]);
    });
  });

  test("a screen arriving in the middle of another supervisor's round reads it off the picture beside the chat agent's", () => {
    const other = { id: 1_000_000_007, name: KO.line_332 };

    watching(-1003, (screen) => {
      screen.write("live", picture([chatRound({ messages: 1 }), chatRound({ messages: 3, speaker: other })]));

      expect(screen.runs().map((run) => [run.received?.messages, run.speaker])).toEqual([[1, undefined], [3, other]]);

      // The picture lets the chat agent's round go and keeps that supervisor's: only the agent's block comes down.
      screen.write("live", picture([chatRound({ messages: 3, speaker: other })]));

      expect(screen.runs().map((run) => run.speaker)).toEqual([other]);
    });
  });

  // Another supervisor's round waiting for its engine stands in the picture with the Job it waits on, so a
  // screen opened in the middle of the wait reads it as waiting, and as waiting no longer once the
  // picture lets the wait go (the agency's docs/supervisors.md, 「The engine it shares」).
  test("a screen arriving while another supervisor's round waits for its engine reads the wait off the picture", () => {
    const other = { id: 1_000_000_007, name: KO.line_350 };

    watching(-1003, (screen) => {
      screen.write("live", picture([chatRound({ messages: 1, speaker: other, waiting: { jobId: 5, todoId: 1099 } })]));

      expect(screen.runs().map((run) => [run.progress?.phase, run.progress?.waitingFor])).toEqual([["waiting", { jobId: 5, todoId: 1099 }]]);

      screen.write("live", picture([chatRound({ messages: 2, speaker: other, waiting: null })]));

      expect(screen.runs().map((run) => [run.progress, run.received?.messages])).toEqual([[null, 2]]);
    });
  });

  test("what the round has done arrives with the picture and replaces the one before it", () => {
    watching(-1003, (screen) => {
      const progress = (actions: { kind: "context" | "tool"; name: string; text: string }[], dropped = 0) => ({
        phase: "tool" as const,
        tool: "Bash",
        thinkingTokens: null,
        contextTokens: null,
        cacheReadTokens: null,
        requestId: null,
        spent: null,
        writtenTokens: null,
        actions: actions.map((action) => ({ ...action, state: null })),
        droppedActions: dropped,
        droppedContext: 0
      });

      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));
      screen.write("bot", botEvent({ type: "run-progress", progress: progress([{ kind: "context", name: "room", text: "chat -1003" }]) }));

      expect(screen.run()?.progress?.actions.map((action) => action.text)).toEqual(["chat -1003"]);

      // The next picture carries the whole list again, so the block is what the last event said
      // and never a screen's own running total.
      screen.write("bot", botEvent({
        type: "run-progress",
        progress: progress([{ kind: "tool", name: "Bash", text: '{"command":"ls"}' }], 3)
      }));

      expect(screen.run()?.progress?.actions.map((action) => action.name)).toEqual(["Bash"]);
      expect(screen.run()?.progress?.droppedActions).toBe(3);

      // A picture that brings no line leaves none standing: what the round said of a stage it has left is not
      // what it is doing now, and the next line it writes replaces what came before it whole.
      screen.write("bot", botEvent({ type: "run-progress", progress: { ...progress([]), said: [{ text: "looking it up", before: 0 }] } }));
      screen.write("bot", botEvent({ type: "run-progress", progress: { ...progress([]), said: [] } }));

      expect(screen.run()?.progress?.said).toEqual([]);

      screen.write("bot", botEvent({ type: "run-progress", progress: { ...progress([]), said: [{ text: "writing it down", before: 0 }] } }));

      expect(screen.run()?.progress?.said?.map((line) => line.text)).toEqual(["writing it down"]);
    });
  });

  // A stream that was down over a round's ending missed the word that took its block down, and the record still
  // holds that round's line of itself. The bot's next picture naming a round that began after the one held is the
  // speaker's next round, so the line goes with the round it was written for and never stands under this one; a
  // picture of the round still held keeps what its events last said of it.
  test("the picture of a later round lets the round whose ending was missed go, and one of the same round keeps its word", () => {
    const said: RunProgress = {
      phase: "thinking",
      tool: null,
      thinkingTokens: null,
      contextTokens: null,
      cacheReadTokens: null,
      requestId: null,
      spent: null,
      writtenTokens: null,
      actions: [],
      droppedActions: 0,
      droppedContext: 0,
      said: [{ text: "looking it up", before: 0 }]
    };

    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));
      screen.write("bot", botEvent({ type: "run-progress", progress: said }));

      expect(screen.run()?.progress?.said?.map((line) => line.text)).toEqual(["looking it up"]);

      // The same round read again by the picture — its `since` is where the round began: what its events last
      // said of it stands, line and all.
      screen.write("live", picture([chatRound({ since: BASE_AT, messageId: "41" })]));

      expect(screen.run()?.progress?.said?.map((line) => line.text)).toEqual(["looking it up"]);

      // A round begun after the one held is a later send of the speaker's: the ending missed while the stream
      // was down, and nothing of that round stands under this one.
      screen.write("live", picture([chatRound({ since: BASE_AT + 30, messageId: "42" })]));

      expect(screen.run()?.progress).toBeNull();
    });
  });

  // Every event of another supervisor's round names its speaker (the receiver's live picture, 「What a running round
  // says of itself」), so its progress moves its own block and its ending settles that block alone.
  test("another supervisor's round shows what it did and spent while it runs, and stands with it through its ending", async () => {
    const other = { id: 11, name: "Agent B" };
    const progress: RunProgress = {
      phase: "tool",
      tool: "Bash",
      thinkingTokens: 120,
      contextTokens: 4_000,
      cacheReadTokens: 3_000,
      requestId: "req-1",
      spent: { inputTokens: 1_000, cacheReadTokens: 3_000, cacheWriteTokens: 0 },
      writtenTokens: 40,
      actions: [
        { kind: "context", name: "knowledge", text: "knowledge/sample.md", state: "attached" },
        { kind: "tool", name: "Bash", text: '{"command":"ls"}', state: null }
      ],
      droppedActions: 0,
      droppedContext: 0
    };

    await watching(-1003, async (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: other }));
      screen.write("bot", botEvent({ type: "run-started", messageId: "42" }));
      screen.write("bot", botEvent({ type: "run-progress", messageId: "41", speaker: other, progress }));

      const shown = (): unknown[] => screen.runs().map((run) => [run.speaker?.name, run.progress?.tool, run.progress?.writtenTokens, run.progress?.actions.map((action) => action.name)]);

      expect(shown()).toEqual([["Agent B", "Bash", 40, ["knowledge", "Bash"]], [undefined, undefined, undefined, undefined]]);

      screen.write("bot", botEvent({ type: "sent", messageId: "43", speaker: other }));

      expect(shown()[0]).toEqual(["Agent B", "Bash", 40, ["knowledge", "Bash"]]);

      await screen.finishRead();

      expect(screen.runs().map((run) => run.messageId)).toEqual(["42"]);
    });
  });

  // A screen that shows only what a round is at reads its rounds off `running`: the round going stands there, and a
  // round that has ended and stands its block while the room reads its answer stands in `runs` alone, gone from both
  // once the read is in.
  test("running holds the rounds at work, and an ended round stands in runs alone until its read is in", async () => {
    await watching(-1003, async (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));

      expect(screen.running().map((run) => run.messageId)).toEqual(["41"]);

      screen.write("bot", botEvent({ type: "sent", messageId: "42" }));

      expect(screen.runs().map((run) => [run.messageId, run.answer])).toEqual([["41", "42"]]);
      expect(screen.running()).toEqual([]);

      await screen.finishRead();

      expect(screen.runs()).toEqual([]);
      expect(screen.running()).toEqual([]);
    });
  });

  test("the picture that opens the stream carries no id, so the events after it are not thrown away", () => {
    watching(-1003, (screen) => {
      // The picture's own clock is a unix time, far past any id this run of the bot will reach.
      // Were it taken for one, every event after it would read as already seen and the screen
      // would sit there connected and deaf.
      screen.write("live", picture([chatRound()]));
      screen.write("bot", botEvent({ type: "run-progress", progress: { phase: "writing", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: null, actions: [], droppedActions: 0, droppedContext: 0 } }));

      expect(screen.run()?.progress?.phase).toBe("writing");
    });
  });

  test("a picture that no longer holds the round takes the block down with it", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));

      expect(screen.run()).not.toBeNull();

      screen.write("live", picture([]));

      expect(screen.run()).toBeNull();
    });
  });

  test("each of the four endings tells the screen to read the room again, and the block stands until that read is in", async () => {
    for (const ending of ROUND_ENDED) {
      await watching(-1003, async (screen) => {
        screen.write("live", picture([chatRound()]));

        expect(screen.run()).not.toBeNull();

        // An ending typed only as an event type is past the members a literal's union is checked across, so
        // it is named as the room event it is.
        screen.write("bot", botEvent({ type: ending, messageId: "41" } as BotEvent));

        // The block does not come down at the ending. Were it to, the conversation would be short
        // by its own height for as long as the read took and then grow again when the answer
        // landed — the row taken away and another one built, which is exactly what it is not.
        expect(screen.settled()).toBe(1);
        expect(screen.run()).not.toBeNull();

        await screen.finishRead();

        expect(screen.run()).toBeNull();
      });
    }
  });

  test("a picture that lets the round go while the read is out does not take the block with it", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([chatRound()]));
      screen.write("bot", botEvent({ type: "sent", messageId: "41" }));

      // The bot drops the round from its picture the moment it ends, which is the same ending the
      // block is already standing through rather than a second one.
      screen.write("live", picture([]));

      expect(screen.run()).not.toBeNull();

      await screen.finishRead();

      expect(screen.run()).toBeNull();
    });
  });

  test("a round that starts while the last one's read is out owns the block from that moment", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([chatRound()]));
      screen.write("bot", botEvent({ type: "sent", messageId: "41" }));
      screen.write("bot", botEvent({ type: "run-started", messageId: "42" }));

      expect(screen.run()?.messageId).toBe("42");

      // The read that was out belongs to the round before it and has no block left to clear.
      await screen.finishRead();

      expect(screen.run()?.messageId).toBe("42");
    });
  });

  test("a round that ended in a wait says so, and one that answered says nothing", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "waited", messageId: "41" }));

      expect(screen.outcome()).toEqual({ key: "room.status.outcome_waited" });

      screen.write("bot", botEvent({ type: "sent", messageId: "42" }));

      // The answer is its own word for how the round went; nothing is written over the room.
      expect(screen.outcome()).toBeNull();
    });
  });

  test("a skip says nothing, whether or not it names a message", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "skipped", messageId: "41" }));

      expect(screen.outcome()).toBeNull();

      screen.write("bot", botEvent({ type: "skipped", messageId: null }));

      expect(screen.outcome()).toBeNull();
    });
  });

  test("a round the agency's restart cut is said as cut, never as failed", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-cut", messageId: "41", speaker: { id: 11, name: KO.line_545 } }));

      expect(screen.outcome()).toEqual({ key: "room.status.outcome_run_cut", speaker: { id: 11, name: KO.line_547 } });
    });
  });

  test("another supervisor's round that failed says whose round it was", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-failed", messageId: "41", speaker: { id: 11, name: KO.line_545 } }));

      expect(screen.outcome()).toEqual({ key: "room.status.outcome_run_failed", speaker: { id: 11, name: KO.line_547 } });
    });
  });

  // The tab keeps one stream open across rooms, so a room's screen built afresh on coming back hears
  // no picture of its own; the round that began while another room was on screen is still its block.
  test("a screen opened onto a room after its round began, on a stream already open, stands the round as it stood", () => {
    watching(-1009, (elsewhere) => {
      elsewhere.write("bot", botEvent({ type: "run-started", messageId: "41", received: { messages: 2, instructions: 0 } }));
      elsewhere.write("bot", botEvent({ type: "run-progress", progress: { phase: "writing", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: null, actions: [], droppedActions: 0, droppedContext: 0 } }));

      expect(elsewhere.run()).toBeNull();

      watching(-1003, (screen) => {
        expect(screen.run()?.messageId).toBe("41");
        expect(screen.run()?.progress?.phase).toBe("writing");
      });
    });
  });

  // An administrator's stream carries every room's pictures, several a second while rounds work (docs/web.md, 「What
  // the stream costs a tab」): a room's screen is handed its own room's rounds alone, a round's progress once a frame, and
  // a picture repeating the last one not at all.
  test("progress reaches a room's screen once a frame, and nothing of another room's or a repeat moves it", () => {
    const writing: RunProgress = { phase: "writing", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: 1, actions: [], droppedActions: 0, droppedContext: 0 };

    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));
      screen.write("bot", botEvent({ type: "run-started", chatId: -1009, messageId: "51" }));

      const standing = screen.runs();

      screen.write("bot", botEvent({ type: "run-progress", progress: writing }));
      screen.write("bot", botEvent({ type: "run-progress", progress: { ...writing, writtenTokens: 2 } }));

      expect(screen.undrawn()).toBe(standing);
      expect(screen.run()?.progress?.writtenTokens).toBe(2);

      const drawn = screen.runs();

      screen.write("bot", botEvent({ type: "run-progress", chatId: -1009, progress: writing }));
      screen.write("bot", botEvent({ type: "run-progress", progress: { ...writing, writtenTokens: 2 } }));

      expect(screen.runs()).toBe(drawn);
    });
  });

  test("a bot that says nothing about its rounds leaves the block to the events alone", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-started", messageId: "41" }));
      // A picture from a bot that does not yet carry its rounds. What it does not say about them
      // is not the same as saying there are none.
      screen.write("live", { at: BASE_AT, runs: [], compacting: [] });

      expect(screen.run()).not.toBeNull();
    });
  });
});

// Whether what the record holds is the bot's current word: the screen that shows only what a round is at right now
// stands nothing until the stream has carried the bot's picture, and nothing again while the stream is gone — so a
// line from before a break, or from before the tab was opened, never stands as what the bot is doing now.
describe("whether the record stands the bot's last word", () => {
  test("the run's name is not yet the bot's word, and its picture is", () => {
    watching(-1003, (screen) => {
      expect(screen.current()).toBe(false);

      // The stream opened and the bot named its run: what it last said of its rounds has not come yet.
      screen.write("run", { run: "run-now" });
      expect(screen.current()).toBe(false);

      screen.write("live", picture([chatRound()]));
      expect(screen.current()).toBe(true);
    });
  });

  test("a break takes the bot's word back", () => {
    watching(-1003, (screen) => {
      screen.write("run", { run: "run-back" });
      screen.write("live", picture([chatRound()]));

      expect(screen.current()).toBe(true);

      // The stream is gone: whatever the record still holds, nothing says the bot is still saying it.
      screen.write("error", {});
      expect(screen.current()).toBe(false);
    });
  });
});

// The stream's first open is handed what the bot's ring still holds, events dated before the tab opened. They are no
// news to a screen: they start and end no round, show no reason and settle nothing; only the ending they hold keeps
// the picture that follows the replay from standing the round again (docs/web.md, 「Room screen」).
describe("events the stream replays from before the tab opened", () => {
  test("a replayed start stands no round", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-started", at: TAB_OPENED - 60, messageId: "41" }));

      expect(screen.runs()).toEqual([]);
    });
  });

  test("a replayed ending shows no reason and settles nothing", () => {
    watching(-1003, (screen) => {
      screen.write("bot", botEvent({ type: "run-failed", at: TAB_OPENED - 60, messageId: "41" }));
      screen.write("bot", botEvent({ type: "waited", at: TAB_OPENED - 59, messageId: "41" }));

      expect(screen.outcome()).toBeNull();
      expect(screen.settled()).toBe(0);
      expect(screen.runs()).toEqual([]);
    });
  });

  test("the picture after a replayed ending does not stand its round again", () => {
    watching(-1003, (screen) => {
      const past = TAB_OPENED - 60;

      screen.write("bot", botEvent({ type: "run-started", at: past, messageId: "41" }));
      screen.write("bot", botEvent({ type: "sent", at: past + 1, messageId: "42" }));
      screen.write("live", picture([chatRound({ since: past, messageId: "41" })]));

      expect(screen.runs()).toEqual([]);
      expect(screen.settled()).toBe(0);
    });
  });

  test("a new run forgets what the stream replayed, so its picture stands its own round", () => {
    watching(-1003, (screen) => {
      const past = TAB_OPENED - 60;

      screen.write("bot", botEvent({ type: "run-started", at: past, messageId: "41" }));
      screen.write("bot", botEvent({ type: "sent", at: past + 1, messageId: "42" }));
      screen.write("run", { run: "run-after-restart" });
      screen.write("live", picture([chatRound({ since: past, messageId: "41" })]));

      expect(screen.runs()).toHaveLength(1);
    });
  });
});

// The receiver names the speaker on every event of a round by the answering agent's registration name: the default
// answerer's is the chat agent's round and any other name another supervisor's, and a round's sending and draft rows reach the
// row of the speaker they name (docs/web.md, 「The name is the one answering on that row」). The row standing for the
// chat agent's round is its own, and it stands until the answer it sent
// is in the feed rather than until the picture lets the round go (docs/web.md, the room screen's section on what is
// being done now).
describe("the chat agent's round as the receiver names it", () => {
  const tagged: RoundSpeaker = { id: 8_000_000_001, name: "agent-a" };
  const other: RoundSpeaker = { id: 11, name: "agent-b" };

  afterAll(() => holdCatalogue([]));

  test("the default answerer's name is the chat agent's, any other name another supervisor's, and the number tells nothing", () => {
    expect(otherAnswererOf(tagged)).toBeUndefined();
    expect(otherAnswererOf(undefined)).toBeUndefined();
    expect(runKey(tagged)).toBe(runKey({ id: null, name: "agent-a" }));
    expect(otherAnswererOf(other)).toEqual(other);
    expect(runKey(other)).not.toBe(runKey(undefined));
    // Two supervisors holding no number apart stand apart by their names, and one number held by both tells nothing.
    expect(runKey({ id: null, name: "agent-c" })).not.toBe(runKey({ id: null, name: "agent-d" }));
    expect(runKey({ id: 11, name: "agent-c" })).not.toBe(runKey(other));
  });

  test("an event whose speaker is null, a verdict's among them, is the chat agent's and moves no other round", async () => {
    expect(otherAnswererOf(null)).toBeUndefined();
    expect(runKey(null)).toBe(runKey(undefined));

    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: other }));
      screen.write("bot", botEvent({ type: "judgement", messageId: "41", stage: "chat", verdict: "REPLY", speaker: null }));

      expect(screen.runs().map((run) => run.speaker)).toEqual([other]);

      screen.write("live", picture([]));
    }, () => true);
  });

  test("the receiver's default answerer the list carries is the chat agent once the list has arrived", () => {
    holdCatalogue([], [], "agent-b");

    try {
      expect(otherAnswererOf(other)).toBeUndefined();
      expect(otherAnswererOf(tagged)).toEqual(tagged);
    } finally {
      holdCatalogue([]);
    }
  });

  test("a round begun before the default answerer's name arrived moves to the chat agent's row once it does", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: other }));

      expect(screen.runs().map((run) => otherAnswererOf(run.speaker))).toEqual([other]);

      holdCatalogue([], [], "agent-b");

      try {
        expect(screen.runs().map((run) => otherAnswererOf(run.speaker))).toEqual([undefined]);
        // Its events still reach it by its speaker's name.
        screen.write("bot", botEvent({ type: "run-progress", messageId: "41", speaker: other, progress: { phase: "writing", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: 3, actions: [], droppedActions: 0, droppedContext: 0 } }));

        expect(screen.run()?.progress?.writtenTokens).toBe(3);
      } finally {
        holdCatalogue([]);
        screen.write("live", picture([]));
      }
    });
  });

  test("another supervisor's sending and draft rows reach that supervisor's row, and the chat agent's its own", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "run-started", messageId: "42", speaker: other }));

      expect(screen.runs().map((run) => [run.messageId, otherAnswererOf(run.speaker)])).toEqual([["41", undefined], ["42", other]]);

      screen.write("bot", botEvent({ type: "draft", number: 1, count: 2, kind: "start", question: "review", input: "system", speaker: other }));

      expect(screen.runs().map((run) => run.step?.question)).toEqual([undefined, "review"]);

      screen.write("bot", botEvent({ type: "sent", messageId: "43", speaker: other }));
      screen.write("live", picture([chatRound({ speaker: tagged })]));
      await screen.finishRead();

      expect(screen.runs().map((run) => [run.messageId, otherAnswererOf(run.speaker)])).toEqual([["41", undefined]]);

      screen.write("live", picture([]));
    }, () => true);
  });

  test("its round stands as the chat agent's own row", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([]));

      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));

      expect(screen.runs().map((run) => otherAnswererOf(run.speaker))).toEqual([undefined]);

      // A screen arriving mid-round reads the same round off the picture, named the same way.
      screen.write("live", picture([chatRound({ speaker: tagged })]));

      expect(screen.runs().map((run) => otherAnswererOf(run.speaker))).toEqual([undefined]);

      screen.write("live", picture([]));
    });
  });

  test("its pipeline reaches it: a round's start puts it on that round and the end takes it off", () => {
    watching(-1003, (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "draft", number: 1, count: 1, kind: "start", question: "message", input: "message", speaker: tagged }));

      expect(screen.run()?.step).toEqual({ number: 1, count: 1, question: "message", input: "message" });

      screen.write("bot", botEvent({ type: "draft", number: 1, kind: "round", question: "message", outcome: "answered", speaker: tagged }));

      expect(screen.run()?.step?.number).toBe(1);

      screen.write("bot", botEvent({ type: "draft", number: 2, kind: "end", outcome: "message", speaker: tagged }));

      expect(screen.run()?.step).toBeUndefined();

      screen.write("live", picture([]));
    });
  });

  test("a round that sent stands past the ending's read until its answer is in the feed", async () => {
    const answer = ref(false);

    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", round: "round:a", speaker: tagged }));
      // The picture lets the round go once it sent, well before the answer is read into the room.
      screen.write("live", picture([]));

      expect(screen.runs()).toHaveLength(1);

      await screen.finishRead();

      expect(screen.runs()).toHaveLength(1);

      answer.value = true;

      // The update the answer arrives in still holds the block, which the answer takes the place of there; it goes
      // in the next.
      expect(screen.runs()).toHaveLength(1);

      await nextTick();

      expect(screen.runs()).toEqual([]);
    }, () => answer.value);
  });

  test("a round whose answer the feed holds already gives its place up without waiting on the read", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", speaker: tagged }));
      screen.write("live", picture([]));

      await nextTick();

      expect(screen.runs()).toEqual([]);

      await screen.finishRead();

      expect(screen.runs()).toEqual([]);
    }, () => true);
  });

  test("a round that failed gives its place up at the ending's read, waiting on no answer", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "run-failed", speaker: tagged }));
      screen.write("live", picture([]));

      expect(screen.runs()).toHaveLength(1);

      await screen.finishRead();

      expect(screen.runs()).toEqual([]);
    }, () => false);
  });

  test("a round whose answer never reaches the feed gives its place up a while after the read", async () => {
    const clocks = spyOn(globalThis, "setTimeout");

    try {
      await watching(-1003, async (screen) => {
        screen.write("live", picture([]));
        screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
        screen.write("bot", botEvent({ type: "sent", messageId: "42", speaker: tagged }));
        screen.write("live", picture([]));
        await screen.finishRead();

        expect(screen.runs()).toHaveLength(1);

        const wait = clocks.mock.calls.find((call) => call[1] === ANSWER_WAIT_MS);

        expect(wait).toBeDefined();

        (wait?.[0] as () => void)();

        expect(screen.runs()).toEqual([]);
      }, () => false);
    } finally {
      clocks.mockRestore();
    }
  });

  test("a round beginning while the last one waits on its answer owns the block from that moment", async () => {
    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", speaker: tagged }));
      screen.write("live", picture([]));
      await screen.finishRead();
      screen.write("bot", botEvent({ type: "run-started", messageId: "43", speaker: tagged }));

      expect(screen.runs().map((run) => run.messageId)).toEqual(["43"]);

      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-failed", speaker: tagged }));
      await screen.finishRead();

      expect(screen.runs()).toEqual([]);
    }, () => false);
  });

  // A notice round of the owner's own chat, as the receiver tells it: the review question writes the message, the
  // process ends, the answer is filed and the round says it sent; the round still holds the room in its picture while
  // the same session writes the voice briefing's summary, and lets it go after.
  test("a round that sent stays over while the picture still holds its round, and the summary after stands nothing", async () => {
    const owner: RoundSpeaker = { id: -1, name: "agent-a" };
    const thinking: RunProgress = {
      phase: "thinking",
      tool: null,
      thinkingTokens: null,
      contextTokens: null,
      cacheReadTokens: null,
      requestId: null,
      spent: null,
      writtenTokens: null,
      actions: [],
      droppedActions: 0,
      droppedContext: 0
    };
    const asked: RunState[] = [];

    await watching(-1003, async (screen) => {
      screen.write("live", picture([chatRound({ speaker: owner, messageId: "41" })]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: owner }));
      screen.write("bot", botEvent({ type: "draft", number: 2, count: 2, kind: "start", question: "review", speaker: owner }));
      screen.write("bot", botEvent({ type: "draft", number: 2, kind: "end", outcome: "message", speaker: owner }));
      screen.write("bot", botEvent({ type: "message", messageId: "42" }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", round: "round:a", speaker: owner }));
      // A picture redrawn for another room while the summary is written still holds this round.
      screen.write("live", picture([chatRound({ speaker: owner, messageId: "41" })]));
      screen.write("bot", botEvent({ type: "run-progress", messageId: "41", progress: thinking, speaker: owner }));

      await nextTick();

      expect(screen.runs()).toEqual([]);

      await screen.finishRead();
      screen.write("bot", botEvent({ type: "run-progress", messageId: "41", progress: { ...thinking, phase: "writing" }, speaker: owner }));

      expect(screen.runs()).toEqual([]);

      screen.write("live", picture([]));

      // The next round stands from its picture as soon as it begins, whether or not its start has come yet.
      screen.write("live", picture([chatRound({ speaker: owner, since: BASE_AT + 100 })]));

      expect(screen.runs().map((run) => run.startedAt)).toEqual([BASE_AT + 100]);

      screen.write("bot", botEvent({ type: "run-started", messageId: "43", at: BASE_AT + 100, speaker: owner }));

      expect(screen.runs().map((run) => run.messageId)).toEqual(["43"]);

      screen.write("bot", botEvent({ type: "run-failed", at: BASE_AT + 110, speaker: owner }));
      screen.write("live", picture([]));
      await screen.finishRead();
    }, (run) => {
      asked.push(run);

      return run.answer === "42";
    });

    // The block waited on the message its ending named.
    expect(asked.some((run) => run.answer === "42")).toBe(true);
  });

  // A round that answers and goes on, as the receiver told it in a group room: the round sends its first answer and
  // keeps working, two messages of the owner's are queued into the same round with no start of their own, and the
  // round sends its second answer. Its picture is dated from the round's start throughout.
  test("a round that took in a message after its answer stands its block again until its next answer", async () => {
    const round = (messageId: string) => picture([chatRound({ speaker: tagged, messageId })]);
    const working: RunProgress = {
      phase: "tool",
      tool: "Bash",
      thinkingTokens: null,
      contextTokens: null,
      cacheReadTokens: null,
      requestId: null,
      spent: null,
      writtenTokens: 1_200,
      actions: [],
      droppedActions: 0,
      droppedContext: 0
    };

    await watching(-1003, async (screen) => {
      screen.write("live", round("41"));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", speaker: tagged }));
      await screen.finishRead();
      await nextTick();

      // The round still holds the answer that came back, which stays over.
      screen.write("live", round("41"));

      expect(screen.runs()).toEqual([]);

      // The owner's message pushed into the round is a later send of it.
      screen.write("bot", botEvent({ type: "queued", messageId: "43", speaker: tagged }));
      screen.write("live", round("43"));

      expect(screen.runs().map((run) => run.messageId)).toEqual(["43"]);

      screen.write("bot", botEvent({ type: "run-progress", messageId: "41", progress: working, speaker: tagged }));

      expect(screen.run()?.progress?.writtenTokens).toBe(1_200);

      // Its own answer ends it, and the round's picture after it stands nothing again.
      screen.write("bot", botEvent({ type: "sent", messageId: "44", speaker: tagged }));
      await screen.finishRead();
      await nextTick();
      screen.write("live", round("43"));

      expect(screen.runs()).toEqual([]);

      screen.write("live", picture([]));
    }, (run) => run.answer === "42" || run.answer === "44");
  });

  // A round handing over to the next registers that one before it lets go of its own, so one picture holds both.
  test("a round begun in the same second as the last one's ending stands from its start, the picture holding both", async () => {
    const both = () => picture([chatRound({ speaker: tagged }), chatRound({ speaker: tagged, since: BASE_AT })]);

    await watching(-1003, async (screen) => {
      screen.write("live", picture([]));
      screen.write("bot", botEvent({ type: "run-started", messageId: "41", speaker: tagged }));
      screen.write("bot", botEvent({ type: "sent", messageId: "42", speaker: tagged }));
      await nextTick();
      screen.write("live", both());

      expect(screen.runs()).toEqual([]);

      screen.write("bot", botEvent({ type: "run-started", messageId: "43", speaker: tagged }));
      screen.write("live", both());

      expect(screen.runs().map((run) => run.messageId)).toEqual(["43"]);

      screen.write("bot", botEvent({ type: "run-failed", speaker: tagged }));
      screen.write("live", picture([]));
      await screen.finishRead();
    }, () => true);
  });
});

describe("how long a dropped stream waits before it tries again", () => {
  test("the first try comes after about a second, while a restarting bot is coming back", () => {
    expect(retryDelay(1)).toBe(1_000);
  });

  test("each try after it waits longer", () => {
    expect([2, 3, 4].map(retryDelay)).toEqual([5_000, 10_000, 15_000]);
  });

  test("and the wait never grows past fifteen seconds", () => {
    expect(retryDelay(5)).toBe(15_000);
    expect(retryDelay(1_000)).toBe(15_000);
  });
});

interface WatchedStream {
  state: BotStream;
  // The stream the screen holds right now, which is a new one after every reopen.
  current: () => FakeStream;
  // The waits the stream asked for, in order, and the way to let the last of them run out.
  waits: number[];
  elapse: () => void;
  // Lets the wait of this length run out, whichever was asked for last.
  elapseWait: (ms: number) => void;
  // One turn of every clock the stream keeps running rather than waits on once: its silence watch.
  tick: () => void;
}

// A screen holding the tab's one stream, with the clock taken in hand: every wait the stream asks
// for is written down rather than run, and a test lets it run out when it chooses.
function holdingStream(body: (held: WatchedStream) => void | Promise<void>, screen: () => void = () => undefined): void | Promise<void> {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  const globals: Record<string, unknown> = globalThis;
  const waits: number[] = [];
  const pending = new Map<number, { ms: number; handler: () => void }>();
  const running = new Map<number, () => void>();
  let nextHandle = 1;
  let state: BotStream | null = null;

  globals.setTimeout = (handler: () => void, ms: number) => {
    const handle = nextHandle;

    nextHandle += 1;
    waits.push(ms);
    pending.set(handle, { ms, handler });

    return handle;
  };
  globals.clearTimeout = (handle: number) => {
    pending.delete(handle);
  };
  globals.setInterval = (handler: () => void) => {
    const handle = nextHandle;

    nextHandle += 1;
    running.set(handle, handler);

    return handle;
  };
  globals.clearInterval = (handle: number) => {
    running.delete(handle);
  };

  const runLast = (match: (ms: number) => boolean): void => {
    const found = [...pending.entries()].filter(([, wait]) => match(wait.ms)).at(-1);

    if (found !== undefined) {
      pending.delete(found[0]);
      found[1].handler();
    }
  };

  const app = createApp(
    defineComponent({
      setup() {
        state = useBotEvents(() => undefined);
        screen();

        return () => null;
      }
    })
  );

  const letGo = (): void => {
    app.unmount();
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
    globalThis.setInterval = realSetInterval;
    globalThis.clearInterval = realClearInterval;
  };
  let waited: void | Promise<void> = undefined;

  try {
    app.mount({});

    if (state === null || FakeStream.opened === null) {
      throw new Error("the screen opened no stream");
    }

    waited = body({
      state,
      current: () => FakeStream.opened!,
      waits,
      elapse: () => runLast(() => true),
      elapseWait: (ms) => runLast((held) => held === ms),
      tick: () => {
        for (const handler of [...running.values()]) {
          handler();
        }
      }
    });
  } finally {
    // A body that waits on the screen's own watchers lets go once it has finished.
    if (waited === undefined) {
      letGo();
    }
  }

  return (waited as Promise<void> | undefined)?.finally(letGo);
}

describe("what a screen keeping up with the bot is handed", () => {
  const calls: { cause: RefreshCause; ids: (string | null | undefined)[] }[] = [];
  const busy = ref(false);

  function keepingUp(body: (held: WatchedStream) => Promise<void> | void): void | Promise<void> {
    calls.length = 0;
    busy.value = false;

    return holdingStream(body, () =>
      useLiveRefresh((cause, events) => calls.push({ cause, ids: events.map((event) => event.messageId) }), {
        on: ["message", "message-changed"],
        busy: () => busy.value
      })
    );
  }

  const say = (stream: FakeStream, type: "message" | "message-changed", ...ids: string[]) => {
    for (const messageId of ids) {
      stream.write("bot", botEvent({ type, messageId }));
    }
  };

  test("every piece of news of one wait, in order, and none of it again", () =>
    keepingUp(({ current, elapseWait }) => {
      say(current(), "message-changed", "1", "2", "3", "4", "5");
      say(current(), "message", "6");
      elapseWait(500);
      say(current(), "message", "7");
      elapseWait(500);

      expect(calls).toEqual([{ cause: "event", ids: ["1", "2", "3", "4", "5", "6"] }, { cause: "event", ids: ["7"] }]);
    }));

  test("a reopened stream stays the cause when news follows it", () =>
    keepingUp(async ({ current, elapse, elapseWait }) => {
      current().write("run", { run: "run-c" });
      current().write("error", {});
      elapse();
      current().write("run", { run: "run-c" });
      await nextTick();
      say(current(), "message-changed", "8");
      elapseWait(500);

      expect(calls).toEqual([{ cause: "reopen", ids: ["8"] }]);
    }));

  test("news that arrived while the screen was busy, once it is free", () =>
    keepingUp(async ({ current, elapseWait }) => {
      busy.value = true;
      await nextTick();
      say(current(), "message-changed", "9", "10");
      elapseWait(500);
      expect(calls).toEqual([]);

      busy.value = false;
      await nextTick();
      elapseWait(500);

      expect(calls).toEqual([{ cause: "event", ids: ["9", "10"] }]);
    }));
});

describe("a stream that drops", () => {
  test("says so and tries again after a second, then after five", () => {
    holdingStream(({ state, current, waits, elapse }) => {
      current().write("run", { run: "run-a" });
      expect(state.connected.value).toBe(true);

      current().write("error", {});
      expect(state.dropped.value).toBe(true);
      expect(state.connected.value).toBe(false);
      expect(waits).toEqual([1_000]);

      elapse();
      current().write("error", {});
      expect(waits).toEqual([1_000, 5_000]);
    });
  });

  test("starts counting again once the bot speaks, and reopens where it left off", () => {
    holdingStream(({ state, current, waits, elapse }) => {
      current().write("run", { run: "run-b" });
      const event = botEvent({ type: "todo", chatId: 0 });

      current().write("bot", event);
      current().write("error", {});
      elapse();
      current().write("error", {});
      elapse();

      const reopened = current();

      expect(reopened.url).toContain(`after=${event.id}`);
      expect(reopened.url).toContain("run=run-b");

      reopened.write("run", { run: "run-b" });
      expect(state.dropped.value).toBe(false);

      reopened.write("error", {});
      expect(waits).toEqual([1_000, 5_000, 1_000]);
    });
  });
});

describe("a stream that goes quiet", () => {
  test("is taken for lost after four keepalives' worth of nothing, and opened again where it was", () => {
    const warned = spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      holdingStream(({ state, current, waits, elapse, tick }) => {
        current().write("run", { run: "run-q" });
        const event = botEvent({ type: "todo", chatId: 0 });

        current().write("bot", event);
        tick();
        tick();
        tick();
        tick();
        expect(state.connected.value).toBe(true);

        tick();
        expect(state.connected.value).toBe(false);
        expect(state.dropped.value).toBe(true);
        expect(waits).toEqual([1_000]);
        expect(warned).toHaveBeenCalledTimes(1);

        const before = current();

        elapse();
        expect(current()).not.toBe(before);
        expect(current().url).toContain(`after=${event.id}`);
        expect(current().url).toContain("run=run-q");
      });
    } finally {
      warned.mockRestore();
    }
  });

  test("the keepalive alone keeps it, with no news from the bot at all", () => {
    holdingStream(({ state, current, waits, tick }) => {
      current().write("run", { run: "run-k" });

      for (let look = 0; look < 12; look += 1) {
        current().write("keep", {});
        tick();
      }

      expect(state.connected.value).toBe(true);
      expect(waits).toEqual([]);
    });
  });
});

describe("a break the bot announced", () => {
  test("reads as a restart, not a break, until the new run speaks", () => {
    holdingStream(({ state, current, elapseWait }) => {
      current().write("run", { run: "run-c" });
      current().write("stopping", {});

      // The word alone changes nothing: the stream is still carrying.
      expect(state.connected.value).toBe(true);
      expect(state.restarting.value).toBe(false);

      current().write("error", {});
      expect(state.restarting.value).toBe(true);
      expect(state.dropped.value).toBe(false);

      // A try that finds the bot still down is still the same restart.
      elapseWait(1_000);
      current().write("error", {});
      expect(state.restarting.value).toBe(true);
      expect(state.dropped.value).toBe(false);

      elapseWait(5_000);
      current().write("run", { run: "run-d" });
      expect(state.restarting.value).toBe(false);
      expect(state.dropped.value).toBe(false);
      expect(state.connected.value).toBe(true);

      // The restart is over, so the next unannounced break is a break.
      current().write("error", {});
      expect(state.dropped.value).toBe(true);
      expect(state.restarting.value).toBe(false);
    });
  });

  test("a stream that never spoke is not said to have dropped", () => {
    holdingStream(({ state, current }) => {
      current().write("error", {});

      expect(state.dropped.value).toBe(false);
      expect(state.restarting.value).toBe(false);
    });
  });

  test("a break with no word before it is a break at once", () => {
    holdingStream(({ state, current }) => {
      current().write("run", { run: "run-e" });
      current().write("error", {});

      expect(state.dropped.value).toBe(true);
      expect(state.restarting.value).toBe(false);
    });
  });

  test("a restart that never speaks reads as a break once its time is up", () => {
    holdingStream(({ state, current, waits, elapseWait }) => {
      current().write("run", { run: "run-f" });
      current().write("stopping", {});
      current().write("error", {});

      expect(waits).toContain(120_000);
      expect(state.restarting.value).toBe(true);

      elapseWait(120_000);
      expect(state.restarting.value).toBe(false);
      expect(state.dropped.value).toBe(true);
    });
  });
});
