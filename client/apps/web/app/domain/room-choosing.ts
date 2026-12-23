import { useDragSelect } from "bmo-ui/app/domain/dragselect";
import { chosenRuns } from "bmo-ui/app/domain/chooseall";
import { copyItemOf } from "~/domain/room";
import { readWholeJudgements } from "~/domain/judgements";
import { copyText } from "~/domain/copy";
import { bodyOf, messageRef, reportOf } from "~/domain/room-copy";
import { countText } from "~/domain/numbers";
import { isBackEscape } from "bmo-ui/app/domain/overlays";
import type { ArchivedItem, FeedItem } from "~/domain/room";
import type { Judgement } from "#shared/types";
import type { Island } from "bmo-ui/app/domain/island";
import type { Ref } from "vue";

// Choosing several messages of the room: the gesture, the boxes drawn over the chosen runs, copying them and the keys
// that work meanwhile.
export function useRoomChoosing(outer: {
  chatId: number;
  island: Island;
  title: Readonly<Ref<string>>;
  items: Readonly<Ref<FeedItem[]>>;
  itemKeys: Readonly<Ref<string[]>>;
  feedRef: Readonly<Ref<{ $el?: HTMLElement } | null>>;
  scroller: () => HTMLElement | null;
  selecting: Ref<boolean>;
  selected: Ref<Set<string>>;
  anchor: Ref<string | null>;
  quotingKey: Ref<string | null>;
  itemOf: (key: string) => ArchivedItem | undefined;
  startAt: (key: string) => Promise<void>;
  keepFeedStill: (change: () => void, key?: string | null) => Promise<void>;
  stopQuote: () => void;
  closeFind: () => void;
}) {
  const { chatId, island, title, items, itemKeys, feedRef, scroller, selecting, selected, anchor, quotingKey, itemOf, startAt, keepFeedStill, stopQuote, closeFind } = outer;
  const { t } = useI18n();

  function pick(key: string, range: boolean): void {
    const keys = items.value.map((item) => item.key);
    const from = anchor.value === null ? -1 : keys.indexOf(anchor.value);
    const to = keys.indexOf(key);

    if (range && from !== -1 && to !== -1) {
      const next = new Set(selected.value);

      for (const between of keys.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        next.add(between);
      }

      selected.value = next;

      return;
    }

    const next = new Set(selected.value);

    if (!next.delete(key)) {
      next.add(key);
    }

    selected.value = next;
    anchor.value = key;
  }

  // A finger held on a message chooses it — the room goes into choosing if it was not — and a finger
  // that goes on to move chooses every message it passes, scrolling the feed while it stands at an
  // edge. The gesture itself is the console's own, shared with every other list that chooses more
  // than one row; what this room says of it is which presses are its to read — a finger on a chosen
  // message is left to the browser, whose hold there selects the words — and what a hold means here.
  useDragSelect({
    surface: () => feedRef.value?.$el ?? null,
    scroller,
    rowMark: "data-message",
    choosableMark: "data-choosable",
    keys: () => items.value.map((item) => item.key),
    selected,
    // A hold on the words of the row the reader asked to quote is the browser's selection; elsewhere it chooses the row.
    press: (key) => (quotingKey.value === key || (selecting.value && selected.value.has(key)) ? "browser" : "hold"),
    // The held message stays under the finger while choosing opens around it.
    hold: (key) => {
      if (!selecting.value) {
        return startAt(key);
      }

      return keepFeedStill(() => {
        selected.value = new Set([...selected.value, key]);
        anchor.value = key;
      }, key);
    }
  });

  // The box they write in stands through the mode, so entering and leaving it touch neither the box
  // nor where the keyboard is.
  function startSelecting(): void {
    closeFind();
    stopQuote();
    void keepFeedStill(() => {
      selecting.value = true;
      selected.value = new Set();
      anchor.value = null;
    });
  }

  function stopSelecting(): void {
    void keepFeedStill(() => {
      selecting.value = false;
      selected.value = new Set();
      anchor.value = null;
    });
  }

  // One band to each run of messages chosen one after another, from the top of its first row to the
  // foot of its last and across the whole of the scrolling panel but its scrollbar, measured off the
  // rows and the panel as they stand inside the feed. It is measured again as
  // the choice changes and as the feed changes size — a picture landing, the window narrowing.
  interface ChoiceBox {
    key: string;
    top: number;
    left: number;
    width: number;
    height: number;
  }

  const choiceBoxes = ref<ChoiceBox[]>([]);

  function measureChoice(): void {
    const content = feedRef.value?.$el;

    if (!selecting.value || content === undefined || selected.value.size === 0) {
      choiceBoxes.value = [];

      return;
    }

    const origin = content.getBoundingClientRect();
    const panel = scroller();
    const left = panel === null ? 0 : panel.getBoundingClientRect().left - origin.left;
    const width = panel?.clientWidth ?? origin.width;
    const rowOf = (key: string) => content.querySelector(`[data-row="${CSS.escape(key)}"]`)?.getBoundingClientRect() ?? null;

    choiceBoxes.value = chosenRuns(itemKeys.value, selected.value).flatMap((run) => {
      const first = rowOf(run[0]!);
      const last = rowOf(run[run.length - 1]!);

      return first === null || last === null
        ? []
        : [{ key: run[0]!, top: first.top - origin.top, left, width, height: last.bottom - first.top }];
    });
  }

  watch([selecting, selected, itemKeys], () => measureChoice(), { flush: "post" });

  let choiceSizes: ResizeObserver | null = null;

  watch(
    selecting,
    (on) => {
      choiceSizes?.disconnect();
      choiceSizes = null;

      const content = feedRef.value?.$el;

      if (on && content !== undefined) {
        choiceSizes = new ResizeObserver(() => measureChoice());
        choiceSizes.observe(content);
      }
    },
    { flush: "post" }
  );

  onBeforeUnmount(() => choiceSizes?.disconnect());

  // The whole choice is taken or given up at once, which is what the toolbar's checkbox stands for.
  function chooseAll(all: boolean): void {
    selected.value = all ? new Set(itemKeys.value) : new Set();
    anchor.value = null;
  }

  // What is copied is the whole record of those messages — every judgement, whatever the
  // screen is showing — under the room it came from.
  async function copyReport(chosen: FeedItem[]): Promise<void> {
    if (chosen.length === 0) {
      return;
    }

    // The verdicts are read whole for the copy, every message at once; a read that fails leaves their marks.
    const items = await Promise.all(
      chosen.map(async (item) => ({ ...copyItemOf(item), whole: await readWholeJudgements(chatId, item.judgements).catch((): Judgement[] => []) }))
    );
    const done = await copyText(reportOf(t, title.value, chatId, items));

    island.say(
      done
        ? { title: t("room.message.messages_copied", { n: countText(chosen.length) }), tone: "success" }
        : { title: t("common.error.copy_failed"), tone: "error" }
    );
  }

  async function copyOne(key: string): Promise<void> {
    const item = items.value.find((held) => held.key === key);

    if (item === undefined) {
      return;
    }

    await copyReport([item]);
  }

  // The menu's copy-conversation-number: which room and which message, for the chat agent to find it by.
  async function copyRef(key: string): Promise<void> {
    const item = itemOf(key);

    if (item === undefined) {
      return;
    }

    const done = await copyText(messageRef(t, title.value, chatId, item.messageId));

    island.say(
      done
        ? { title: t("room.message.id_copied"), tone: "success" }
        : { title: t("common.error.copy_failed"), tone: "error" }
    );
  }

  // The menu's copy-text-only: the words alone, with none of the record around them.
  async function copyBody(key: string): Promise<void> {
    const item = items.value.find((held) => held.key === key);

    if (item === undefined) {
      return;
    }

    const done = await copyText(bodyOf(item));

    island.say(
      done
        ? { title: t("room.message.text_copied"), tone: "success" }
        : { title: t("common.error.copy_failed"), tone: "error" }
    );
  }

  // Copying is what a selection is for, so a copy ends the selection.
  async function copySelected(): Promise<void> {
    if (selected.value.size === 0) {
      return;
    }

    await copyReport(items.value.filter((item) => selected.value.has(item.key)));
    stopSelecting();
  }

  async function copyAll(): Promise<void> {
    await copyReport(items.value);
  }

  // What is watched is the height of the feed itself rather than a list of the things that change
  // it. A list has to be added to every time something new is put at the end of this feed, and
  // nothing says so when it is not: the line that says a job is running was left out of one, and a
  // reader who opened the room at the newest message was pushed that line's height off the end a
  // moment later, for as long as they did not scroll. The height answers for all of them at once,
  // including whatever is put here next.

  // Every one of these is registered only while choosing. A registered shortcut takes its key
  // from the page whether it does anything with it or not, so one standing all the time is one
  // the browser never sees: Esc would be taken from the message menu — a menu that cannot be
  // closed is a trap — and copy and select-all would be taken from the words on the screen, which
  // is how a room full of text came to be uncopyable.
  const whileChoosing = (run: () => void) => ({ usingInput: false, handler: run });

  defineShortcuts(
    computed(() =>
      selecting.value
        ? {
            // An Esc that is the back gesture closing what floats over the room is that layer's alone.
            escape: () => {
              if (!isBackEscape()) {
                stopSelecting();
              }
            },
            meta_c: whileChoosing(() => void copySelected()),
            ctrl_c: whileChoosing(() => void copySelected()),
            meta_a: whileChoosing(() => chooseAll(true)),
            ctrl_a: whileChoosing(() => chooseAll(true))
          }
        : {}
    )
  );

  return { pick, startSelecting, stopSelecting, choiceBoxes, chooseAll, copyOne, copyRef, copyBody, copySelected, copyAll };
}
