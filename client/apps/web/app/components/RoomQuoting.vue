<template>
  <!-- Quoting passages of the room's messages (docs/web.md, the room screen's section on quoting passages). Words
       chosen in a bubble raise a box beside them that takes words to put on the passage and adds it to the next
       message, or sends it at once as a reply. Every passage waiting in the box, and every passage of the reader's own
       messages, stays marked where it stands in its bubble; pointing at a mark, or pressing it on a touch screen, shows
       the words put on it with a way to change or delete them. -->
  <Teleport to="body">
    <div
      v-if="open !== null && place !== null"
      ref="panel"
      data-quote-panel
      role="dialog"
      :aria-label="$t('room.aria.quote_panel')"
      class="fixed z-(--bmo-layer-popper) flex w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 rounded-md border border-default bg-elevated p-2 shadow-md"
      :style="{ top: `${place.top}px`, left: `${place.left}px` }"
      @keydown.esc.stop="guard.leave"
    >
      <UTextarea
        ref="noteBox"
        v-model="note"
        :rows="1"
        autoresize
        :maxrows="6"
        :placeholder="$t('room.placeholder.quote_note')"
        :aria-label="$t('room.aria.quote_note')"
        class="w-full"
        @keydown.enter="onEnter"
      />
      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="open.mode === 'new'">
          <UTooltip :text="$t('room.label.quote_send_hint')">
            <UButton color="neutral" variant="soft" size="sm" icon="i-material-symbols-reply" :label="$t('room.action.quote_send')" @click="sendNow" />
          </UTooltip>
          <UButton color="primary" size="sm" icon="i-material-symbols-add" :label="$t('room.action.quote_add')" @click="addToMessage" />
        </template>
        <template v-else>
          <UButton color="neutral" variant="ghost" size="sm" :label="$t('common.action.cancel')" @click="guard.leave" />
          <UButton color="primary" size="sm" :label="$t('common.action.save')" @click="saveNote" />
        </template>
      </div>
    </div>

    <div
      v-else-if="hovered !== null && hoverPlace !== null"
      ref="popover"
      data-quote-note
      class="fixed z-(--bmo-layer-popper) flex max-w-[min(22rem,calc(100vw-1rem))] items-start gap-1 rounded-md border border-default bg-elevated py-1 ps-3 pe-1 shadow-md"
      :style="{ top: `${hoverPlace.top}px`, left: `${hoverPlace.left}px` }"
      @pointerenter="overPopover = true"
      @pointerleave="leavePopover"
    >
      <p class="min-w-0 flex-1 py-1 text-sm whitespace-pre-wrap" :class="hovered.mark.quote.note === '' ? 'text-muted' : 'text-default'">
        {{ hovered.mark.quote.note === "" ? $t("room.status.quote_no_note") : hovered.mark.quote.note }}
      </p>
      <UTooltip :text="$t('room.action.quote_edit')">
        <UButton icon="i-material-symbols-edit-outline" color="neutral" variant="ghost" size="xs" :aria-label="$t('room.action.quote_edit')" @click="editMark(hovered)" />
      </UTooltip>
      <UTooltip :text="$t('room.action.quote_delete')">
        <UButton icon="i-material-symbols-delete-outline" color="neutral" variant="ghost" size="xs" :aria-label="$t('room.action.quote_delete')" @click="deleteMark(hovered)" />
      </UTooltip>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { messageQuotes, passageQuote } from "~/domain/passage-quotes";
import { useQuoteSources } from "~/domain/quote-sources";
import { passageRange } from "~/domain/passage-range";
import { useCloseGuard } from "bmo-ui/app/domain/form-save";
import { useBackClose } from "bmo-ui/app/domain/layers";
import { TOUCH_QUERY } from "bmo-ui/app/domain/prompt";
import { useNarrow } from "bmo-ui/app/domain/screen";

import type { MessageQuote, PassageQuote } from "~/domain/passage-quotes";
import type { FeedItem } from "~/domain/room";

const props = defineProps<{ root: HTMLElement | null | undefined; items: readonly FeedItem[] }>();

const quotes = defineModel<PassageQuote[]>("quotes", { required: true });

// `send` is a passage sent at once as a reply; `rewrite` a passage of the reader's own sent message given new words,
// or taken out where they are null.
const emit = defineEmits<{
  send: [quote: PassageQuote];
  added: [];
  rewrite: [rowKey: string, at: number, note: string | null];
}>();

const { t } = useI18n();

// A passage marked in its bubble: one waiting in the box, or one a message of the reader's own carries.
type Mark = { kind: "waiting"; quote: PassageQuote } | { kind: "sent"; rowKey: string; at: number; quote: MessageQuote };

interface Drawn {
  mark: Mark;
  range: Range;
}

// What the box beside the words is open on: words just chosen, or a marked passage whose words are being changed.
type Open = { mode: "new"; item: FeedItem; range: Range; text: string } | { mode: "edit"; drawn: Drawn };

interface Place {
  top: number;
  left: number;
}

const MARKS = "bmo-quote";
const CHOSEN = "bmo-quote-chosen";
const GAP = 8;

const open = shallowRef<Open | null>(null);
const note = ref("");
// The words the box opened with, so a box whose words were changed asks before they are thrown away.
const opened = ref("");
const place = ref<Place | null>(null);
const hovered = shallowRef<Drawn | null>(null);
const hoverPlace = ref<Place | null>(null);
const overPopover = ref(false);
const panel = useTemplateRef<HTMLElement>("panel");
const popover = useTemplateRef<HTMLElement>("popover");
const noteBox = useTemplateRef<{ textareaRef?: HTMLTextAreaElement }>("noteBox");
let drawn: Drawn[] = [];
// On a touch screen Enter breaks the line and the buttons act.
const touch = useNarrow(TOUCH_QUERY);

// Esc, Back and the cancel close the box, asking first where its words were changed; a press elsewhere, or other
// words chosen, leave a changed box standing rather than throw its words away.
const typed = computed(() => note.value.trim() !== opened.value.trim());
const guard = useCloseGuard(
  computed({
    get: () => open.value !== null,
    set: (value) => {
      if (!value) close();
    }
  }),
  () => typed.value,
  t
);

// Back closes the box, or the words shown over a mark, before anything under them.
useBackClose(computed(() => open.value !== null), () => void guard.leave());
useBackClose(computed(() => open.value === null && hovered.value !== null), () => {
  hovered.value = null;
});

// The passages of the reader's own messages, read once for each words and read again once the source lines of every
// language are known.
const quoteSource = useQuoteSources();
const readCache = new Map<string, ReturnType<typeof messageQuotes>>();
let readBy: unknown = null;

function quotesOf(text: string): ReturnType<typeof messageQuotes> {
  if (readBy !== quoteSource.value) {
    readCache.clear();
    readBy = quoteSource.value;
  }

  if (!readCache.has(text)) readCache.set(text, messageQuotes(text, quoteSource.value));

  return readCache.get(text) ?? null;
}

const marks = computed<Mark[]>(() => [
  ...quotes.value.map((quote): Mark => ({ kind: "waiting", quote })),
  ...props.items.flatMap((item) =>
    item.look.side !== "right" || item.messageId === null || item.deleted === true
      ? []
      : (quotesOf(item.text)?.quotes ?? []).map((quote, at): Mark => ({ kind: "sent", rowKey: item.key, at, quote }))
  )
]);

const keyOfMessage = computed(() => new Map(props.items.flatMap((item) => (item.messageId === null ? [] : [[item.messageId, item.key] as const]))));

// The words of a row the feed draws, the block a passage is chosen in and found again.
function wordsOf(rowKey: string): HTMLElement | null {
  return props.root?.querySelector<HTMLElement>(`[data-message="${CSS.escape(rowKey)}"] div[data-words]`) ?? null;
}

function highlights(): HighlightRegistry | null {
  return typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;
}

// Every mark stood again over the words as the feed draws them now.
function draw(): void {
  const registry = highlights();

  drawn = marks.value.flatMap((mark) => {
    const rowKey = keyOfMessage.value.get(mark.quote.messageId);
    const words = rowKey === undefined ? null : wordsOf(rowKey);
    const range = words === null ? null : passageRange(words, mark.quote.text);

    return range === null ? [] : [{ mark, range }];
  });

  if (registry === null) return;

  registry.set(MARKS, new Highlight(...drawn.map((one) => one.range)));

  const chosen = open.value?.mode === "new" ? open.value.range : null;

  if (chosen === null) registry.delete(CHOSEN);
  else registry.set(CHOSEN, new Highlight(chosen));
}

let drawFrame = 0;

function drawSoon(): void {
  if (drawFrame !== 0) return;

  drawFrame = requestAnimationFrame(() => {
    drawFrame = 0;
    draw();
  });
}

let watcher: MutationObserver | null = null;

watch(
  () => props.root,
  (root) => {
    watcher?.disconnect();
    watcher = null;

    if (!root) return;

    watcher = new MutationObserver(drawSoon);
    watcher.observe(root, { childList: true, subtree: true, characterData: true });
    drawSoon();
  },
  { immediate: true, flush: "post" }
);

watch([marks, open], drawSoon, { flush: "post" });

// The place a box of the given size stands beside a rectangle: under it where the screen has room, over it otherwise,
// and always inside the screen.
function placeBy(anchor: DOMRect, size: { width: number; height: number }, above = false): Place {
  const roomBelow = innerHeight - anchor.bottom - GAP;
  const over = above ? anchor.top - GAP >= size.height : roomBelow < size.height;
  const top = over ? anchor.top - GAP - size.height : anchor.bottom + GAP;
  const left = Math.min(Math.max(anchor.left, GAP), innerWidth - size.width - GAP);

  return { top: Math.max(GAP, Math.min(top, innerHeight - size.height - GAP)), left: Math.max(GAP, left) };
}

async function placePanel(): Promise<void> {
  const current = open.value;

  if (current === null) return;

  const anchor = current.mode === "new" ? current.range.getBoundingClientRect() : current.drawn.range.getBoundingClientRect();

  place.value ??= { top: -9999, left: -9999 };
  await nextTick();

  const box = panel.value?.getBoundingClientRect();

  place.value = placeBy(anchor, { width: box?.width ?? 352, height: box?.height ?? 100 });
}

async function placePopover(): Promise<void> {
  const current = hovered.value;

  if (current === null) return;

  const rects = [...current.range.getClientRects()];
  const anchor = rects[0] ?? current.range.getBoundingClientRect();

  hoverPlace.value ??= { top: -9999, left: -9999 };
  await nextTick();

  const box = popover.value?.getBoundingClientRect();

  hoverPlace.value = placeBy(anchor, { width: box?.width ?? 240, height: box?.height ?? 40 }, true);
}

function close(): void {
  open.value = null;
  place.value = null;
  note.value = "";
  opened.value = "";
}

function inside(element: HTMLElement | null, node: Node | null): boolean {
  return element !== null && node !== null && element.contains(node);
}

// The reader's selection, read where it has settled: words chosen inside the words of one message open the box on
// them; a selection let go closes a box still waiting on its first words.
function readSelection(): void {
  if (inside(panel.value, document.activeElement) || (open.value !== null && typed.value)) return;

  const selection = getSelection();
  const range = selection === null || selection.rangeCount === 0 || selection.isCollapsed ? null : selection.getRangeAt(0);
  const words = range === null ? null : closestWords(range.startContainer);
  const row = words?.closest<HTMLElement>("[data-message]") ?? null;
  const item = row === null ? undefined : props.items.find((one) => one.key === row.dataset.message);
  const text = selection?.toString().trim() ?? "";

  if (range === null || words === null || closestWords(range.endContainer) !== words || !inside(props.root ?? null, words) || item === undefined || item.messageId === null || item.deleted === true || text === "") {
    if (open.value?.mode === "new") close();

    return;
  }

  hovered.value = null;
  note.value = "";
  opened.value = "";
  open.value = { mode: "new", item, range: range.cloneRange(), text };
  void placePanel();
}

function closestWords(node: Node): HTMLElement | null {
  const element = node instanceof HTMLElement ? node : node.parentElement;

  return element?.closest<HTMLElement>("div[data-words]") ?? null;
}

let pressing = false;

function onPointerDown(event: PointerEvent): void {
  pressing = true;

  const target = event.target as Node | null;

  if (open.value?.mode === "edit" && !typed.value && !inside(panel.value, target)) close();
  if (hovered.value !== null && !inside(popover.value, target) && event.pointerType !== "mouse") hovered.value = null;
}

function onPointerUp(event: PointerEvent): void {
  pressing = false;

  // A press on a touch screen shows the words put on a mark it lands on.
  if (event.pointerType !== "mouse" && open.value === null && getSelection()?.isCollapsed !== false) {
    const hit = markAt(event.clientX, event.clientY);

    if (hit !== null) {
      hovered.value = hit;
      void placePopover();

      return;
    }
  }

  setTimeout(readSelection, 0);
}

function onSelectionChange(): void {
  if (!pressing) readSelection();
}

function markAt(x: number, y: number): Drawn | null {
  return drawn.find((one) => [...one.range.getClientRects()].some((rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) ?? null;
}

let pointFrame = 0;

// Pointing at a mark shows the words put on it; the words stay while the pointer is on the mark or on them.
function onPointerMove(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || pointFrame !== 0) return;

  const { clientX, clientY } = event;

  pointFrame = requestAnimationFrame(() => {
    pointFrame = 0;

    if (open.value !== null || pressing) return;

    const hit = markAt(clientX, clientY);

    if (hit !== null && hit.range !== hovered.value?.range) {
      hovered.value = hit;
      void placePopover();
    } else if (hit === null && !overPopover.value && !nearPopover(clientX, clientY)) {
      hovered.value = null;
    }
  });
}

// Whether the pointer is on its way between a mark and its words: inside the words' box or the gap beside it.
function nearPopover(x: number, y: number): boolean {
  const box = popover.value?.getBoundingClientRect();

  return box !== undefined && x >= box.left - GAP && x <= box.right + GAP && y >= box.top - GAP * 2 && y <= box.bottom + GAP * 2;
}

function leavePopover(): void {
  overPopover.value = false;
}

function onScroll(): void {
  if (open.value !== null) void placePanel();
  if (hovered.value !== null) hovered.value = null;
}

// Ctrl+Enter, while words just chosen wait on the box, sends them at once; a key typed in a field stays the field's.
function onKeyDown(event: KeyboardEvent): void {
  const typing = event.target instanceof HTMLElement && event.target.closest("textarea, input, [contenteditable]") !== null;

  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && open.value?.mode === "new" && !typing) {
    event.preventDefault();
    sendNow();
  }
}

// Enter in the box adds the passage, or keeps the changed words; Ctrl+Enter sends it at once; Shift+Enter, and Enter
// on a touch screen, breaks the line.
function onEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.shiftKey || (touch.value && !event.ctrlKey && !event.metaKey)) return;

  event.preventDefault();

  if ((event.ctrlKey || event.metaKey) && open.value?.mode === "new") sendNow();
  else if (open.value?.mode === "new") addToMessage();
  else saveNote();
}

function chosenQuote(): PassageQuote | null {
  const current = open.value;

  if (current?.mode !== "new" || current.item.messageId === null) return null;

  return passageQuote(t, current.item.messageId, current.item.senderName, current.text, note.value);
}

function addToMessage(): void {
  const quote = chosenQuote();

  if (quote === null) return;

  quotes.value = [...quotes.value, quote];
  getSelection()?.removeAllRanges();
  close();
  // The screen hands focus back to its input, so the next Enter sends.
  emit("added");
}

function sendNow(): void {
  const quote = chosenQuote();

  if (quote === null) return;

  emit("send", quote);
  getSelection()?.removeAllRanges();
  close();
}

function editMark(target: Drawn): void {
  hovered.value = null;
  overPopover.value = false;
  note.value = target.mark.quote.note;
  opened.value = target.mark.quote.note;
  open.value = { mode: "edit", drawn: target };
  void placePanel().then(() => noteBox.value?.textareaRef?.focus());
}

function saveNote(): void {
  const current = open.value;

  if (current?.mode !== "edit") return;

  const mark = current.drawn.mark;

  if (mark.kind === "waiting") {
    quotes.value = quotes.value.map((one) => (one.key === mark.quote.key ? { ...one, note: note.value.trim() } : one));
  } else if (note.value.trim() !== mark.quote.note) {
    emit("rewrite", mark.rowKey, mark.at, note.value);
  }

  close();
}

function deleteMark(target: Drawn): void {
  const mark = target.mark;

  hovered.value = null;
  overPopover.value = false;

  if (mark.kind === "waiting") quotes.value = quotes.value.filter((one) => one.key !== mark.quote.key);
  else emit("rewrite", mark.rowKey, mark.at, null);
}

onMounted(() => {
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("keydown", onKeyDown);
});

onBeforeUnmount(() => {
  document.removeEventListener("selectionchange", onSelectionChange);
  document.removeEventListener("pointerdown", onPointerDown, true);
  document.removeEventListener("pointerup", onPointerUp, true);
  document.removeEventListener("pointermove", onPointerMove);
  document.removeEventListener("scroll", onScroll, true);
  document.removeEventListener("keydown", onKeyDown);
  watcher?.disconnect();
  cancelAnimationFrame(drawFrame);
  cancelAnimationFrame(pointFrame);
  highlights()?.delete(MARKS);
  highlights()?.delete(CHOSEN);
});
</script>

