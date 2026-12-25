import { countText } from "~/domain/numbers";
import { deleteMessage as deleteOwnMessage, editMessage as editOwnMessage, forwardMessage as forwardCopy, mineReaction, pinMessage, reactTo, readPins as loadPins, resendMessage } from "~/domain/message-acts";
import { actNotCarried, carryReason } from "#shared/not-carried";
import { useRoadNames } from "./attached";
import { failureText } from "bmo-ui/app/domain/errors";
import { deletedBody } from "~/domain/room";
import { roomTitle } from "~/domain/agents";
import type { ExactMessageId, ListedRoom, MessageAct, PinnedMessage } from "#shared/types";
import type { ArchivedItem, FeedItem, RoomFeed } from "~/domain/room";
import type { Island } from "bmo-ui/app/domain/island";
import type { Ref } from "vue";
import type { useConfirm } from "~/domain/confirm";

// What a reader does to a message of the room: pins, reactions, resending, editing, deleting and forwarding
// (docs/web.md, the room screen's message menu).
export function useRoomReaderActs(outer: {
  chatId: number;
  island: Island;
  askFirst: ReturnType<typeof useConfirm>;
  roomFeed: RoomFeed;
  rooms: Readonly<Ref<ListedRoom[]>>;
  items: Readonly<Ref<FeedItem[]>>;
  jumpTo: (messageId: string) => Promise<void>;
}) {
  const { chatId, island, askFirst, roomFeed, rooms, items, jumpTo } = outer;
  const { t } = useI18n();
  const roadNamed = useRoadNames();

  // The room's pinned messages as the receiver lists them (docs/web.md, 「What was done to a message」), newest pin
  // first: read when the room opens, when the record says a message changed and after a pin is set or taken off, so the
  // button steps through the room's pins rather than through the stretch the feed happens to hold.
  const pins = ref<PinnedMessage[]>([]);
  const pinnedAt = ref(0);
  const pinnedShown = computed(() => (pins.value.length === 0 ? null : pins.value[pinnedAt.value % pins.value.length]!));
  const pinnedLine = computed(() => (pinnedShown.value?.text ?? "").split("\n").find((line) => line.trim() !== "")?.trim() ?? t("room.label.pinned"));
  const pinnedTip = computed(() =>
    pins.value.length > 1 ? t("room.label.pinned_of", { at: countText((pinnedAt.value % pins.value.length) + 1), n: countText(pins.value.length), words: pinnedLine.value }) : pinnedLine.value
  );

  async function readPins(): Promise<void> {
    try {
      pins.value = await loadPins(chatId);
    } catch {
      // The button stands beside the room, not in it: a read that fails leaves the button as it stood.
    }
  }

  async function stepPinned(): Promise<void> {
    const shown = pinnedShown.value;

    if (shown === null) return;

    pinnedAt.value = (pinnedAt.value + 1) % pins.value.length;
    await jumpTo(shown.messageId);
  }

  // The reader's own act on a message, through this app's server to the receiver (docs/web.md, the room screen's
  // message menu): the record keeps it and the room reads that one row again, which is the same path the record's
  // `message-changed` news takes, so the row is never drawn from what the screen sent. A refusal is said in the pack's
  // sentence for the receiver's code.
  function itemOf(key: string): ArchivedItem | undefined {
    return items.value.find((held): held is ArchivedItem => held.key === key && held.messageId !== null);
  }

  // An act the record keeps that a chat service of the room did not take is said with why, since the people reading the
  // message there see it as it was.
  function sayNotCarried(act: MessageAct): void {
    const held = act.notCarried ?? [];

    if (held.length === 0) return;

    island.say({
      title: actNotCarried(t, held, roadNamed.value),
      description: [...new Set(held.map((one) => carryReason(t, one)))].join("\n"),
      tone: "warning"
    });
  }

  async function reactToMessage(key: string, emoji: string): Promise<void> {
    const item = itemOf(key);

    if (item === undefined) return;

    try {
      sayNotCarried(await reactTo(chatId, item.messageId, emoji, mineReaction(item) !== emoji));
      await roomFeed.catchUp(item.messageId);
    } catch (error) {
      island.fail(error, t("room.error.reaction_failed"));
    }
  }

  async function pinMessageAsReader(key: string, on: boolean): Promise<void> {
    const item = itemOf(key);

    if (item === undefined) return;

    try {
      sayNotCarried(await pinMessage(chatId, item.messageId, on));
      await roomFeed.catchUp(item.messageId);
      await readPins();
    } catch (error) {
      island.fail(error, t("room.error.pin_message_failed"));
    }
  }

  async function resendMessageAsReader(key: string): Promise<void> {
    const item = itemOf(key);

    if (item === undefined) return;

    try {
      await resendMessage(chatId, item.messageId);
      await roomFeed.catchUp(item.messageId);
    } catch (error) {
      island.fail(error, t("room.error.resend_failed"));
    }
  }

  // The message being edited, and the box it is edited in. The box is asked for the words it stands on and answers
  // whether the record took them, so a refusal is said inside it rather than over the room.
  const editing = ref<ArchivedItem | null>(null);
  const editingOpen = computed<boolean>({
    get: () => editing.value !== null,
    set: (open: boolean) => {
      if (!open) editing.value = null;
    }
  });

  function editMessageOf(key: string): void {
    const item = itemOf(key);

    if (item !== undefined && item.deleted !== true) {
      editing.value = item;
    }
  }

  async function saveEdit(text: string): Promise<string | null> {
    const item = editing.value;

    if (item === null) return null;

    try {
      await editRow(item, text);

      return null;
    } catch (error) {
      return failureText(error, t("room.error.edit_failed"));
    }
  }

  // A row's message given new words, the row read again after: the path the record's news takes.
  async function editRow(item: { messageId: ExactMessageId }, text: string): Promise<void> {
    sayNotCarried(await editOwnMessage(chatId, item.messageId, text));
    await roomFeed.catchUp(item.messageId);
  }

  // A delete is asked for first in a dialog, as every destructive act of the console is, and the record clears
  // the words and keeps where the message stood.
  async function removeMessage(key: string): Promise<void> {
    const item = itemOf(key);

    if (item === undefined) return;

    const taken = await askFirst({
      title: t("room.message.delete_ask"),
      body: deletedBody(t, item),
      confirm: t("common.action.delete")
    });

    if (!taken) return;

    try {
      sayNotCarried(await deleteOwnMessage(chatId, item.messageId));
      await roomFeed.catchUp(item.messageId);
    } catch (error) {
      island.fail(error, t("room.error.delete_failed"));
    }
  }

  // The message being forwarded, and the rooms it can go into: every room the console lists but the one it stands in,
  // each under the name the console shows it by. The copy is the record's, so the screen opens it where it went.
  const forwarding = ref<ArchivedItem | null>(null);
  const forwardingOpen = computed<boolean>({
    get: () => forwarding.value !== null,
    set: (open: boolean) => {
      if (!open) forwarding.value = null;
    }
  });
  // A message goes into no room the reader may not change.
  const forwardingRooms = computed(() => rooms.value.filter((room) => room.chatId !== chatId && room.writable !== false).map((room) => ({ chatId: room.chatId, title: roomTitle(t, rooms.value, room.chatId) })));
  const forwardingDescription = computed<string>(() => {
    const item = forwarding.value;

    if (item === null) return "";

    const said = item.shownText.split("\n").find((line) => line.trim() !== "")?.trim() ?? "";

    return said === "" ? item.senderName : `${item.senderName} · ${said}`;
  });

  function forwardMessageOf(key: string): void {
    const item = itemOf(key);

    if (item !== undefined && item.deleted !== true) {
      forwarding.value = item;
    }
  }

  async function saveForward(to: number): Promise<string | null> {
    const item = forwarding.value;

    if (item === null) return null;

    try {
      const copy = await forwardCopy(chatId, item.messageId, to);

      island.say({
        title: t("room.message.forwarded", { room: roomTitle(t, rooms.value, copy.room) }),
        to: `/rooms/${copy.room}?at=${copy.messageId}`
      });

      return null;
    } catch (error) {
      return failureText(error, t("room.error.forward_failed"));
    }
  }

  return { pins, pinnedShown, pinnedLine, pinnedTip, readPins, stepPinned, itemOf, reactToMessage, pinMessageAsReader, resendMessageAsReader, editing, editingOpen, editMessageOf, saveEdit, editRow, removeMessage, forwardingOpen, forwardingRooms, forwardingDescription, forwardMessageOf, saveForward };
}
