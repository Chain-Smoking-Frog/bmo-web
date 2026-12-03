<template>
  <!-- What an item is, part by part. An item says three things of itself — the words it was asked in, what stands
       around the work and what the work is to reach — and each has a place of its own, in that order and never
       merged into another's. A row raised before the three were fields carries its brief alone, and it stands here
       exactly as it was written: part by part where a chat agent wrote it in parts, whole where it never was. The
       conversation scrolls inside its own place rather than pushing the two texts that say what the work is out of
       sight. -->
  <div class="flex min-w-0 flex-col gap-2">
    <template v-if="texts !== null">
      <div v-for="part in texts" :key="part.key" class="rounded-md border border-default bg-elevated/40 p-3" data-item-text :data-item-text-kind="part.key">
        <p class="text-sm font-medium text-muted">{{ part.label }}</p>

        <div v-if="part.words !== null" class="mt-1 flex flex-col gap-2">
          <div v-for="(word, at) in part.words" :key="at">
            <p class="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span class="font-medium break-words text-primary">{{ word.who }}</span>
              <span class="text-muted tabular-nums">{{ formatStamp(word.at) }}</span>
            </p>

            <TranslatedText :text="word.text" class="text-sm text-highlighted" />
          </div>
        </div>

        <TranslatedText v-else :text="part.text" class="mt-1 text-sm text-highlighted" />
      </div>
    </template>

    <template v-else>
      <div v-for="(part, index) in parts" :key="index" class="min-w-0">
        <div v-if="part.kind === 'block'" class="rounded-md border border-default bg-elevated/40 p-3">
          <p class="text-sm font-medium text-muted">{{ part.label }}</p>
          <p class="text-sm text-muted">{{ readableSource(part.source) }}</p>
          <MarkdownText :text="part.text" class="mt-1 text-sm text-highlighted" />
        </div>

        <div v-else-if="part.kind === 'conversation'" class="rounded-md border border-default p-3">
          <p class="text-sm font-medium text-muted">{{ part.title }}</p>

          <div class="mt-1">
            <div v-for="(entry, at) in part.entries" :key="at" class="mb-2 last:mb-0">
              <p class="text-sm">
                <span class="font-medium" :class="entry.reply ? 'text-muted' : 'text-primary'">{{ entry.label }}</span>
                <span class="text-muted"> · {{ readableSource(entry.source) }}</span>
              </p>
              <MarkdownText :text="entry.text" class="text-sm text-highlighted" />
            </div>
          </div>
        </div>

        <MarkdownText v-else :text="part.text" class="rounded-md border border-default bg-elevated/40 p-3 text-sm text-highlighted" />
      </div>
    </template>

    <!-- The owner's own word on this item, kept apart from the instruction it rides with. -->
    <div v-if="item.note !== null" class="rounded-md border border-primary/30 bg-primary/5 p-3">
      <p class="text-sm font-medium text-primary">{{ $t("todo.label.owner_note") }}</p>
      <MarkdownText :text="item.note" class="mt-1 text-sm text-highlighted" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatStamp } from "bmo-ui/app/domain/time";
import { instructionParts, readableSource } from "~/domain/todos";

import type { TodoItem, TodoWord } from "#shared/types";

interface Props {
  item: TodoItem;
}

const props = defineProps<Props>();

const { t } = useI18n();
const parts = computed(() => instructionParts(t, props.item.instruction));

// One of the three texts, as its cell stands: the conversation told line by line, with who wrote each and when, or
// one body of words. `words` is the conversation and null for a text that is one body; `text` is that body and
// empty for the conversation.
interface ItemText {
  key: "conversation" | "background" | "goal";
  label: string;
  words: TodoWord[] | null;
  text: string;
}

// An item with a goal says three things of itself and stands a cell for each it carries, in that order: a row
// raised with a goal alone is one cell. A row with no goal was raised before the three were fields, and its brief
// is the one text it carries.
const texts = computed((): ItemText[] | null => {
  const item = props.item;

  if (item.goal === null) return null;

  const cell = (key: ItemText["key"], label: string, words: TodoWord[] | null, text: string): ItemText | null =>
    (words ?? []).length > 0 || text.trim() !== "" ? { key, label, words, text } : null;

  return [
    cell("conversation", t("todo.title.conversation"), item.conversation, ""),
    cell("background", t("todo.label.background"), null, item.background ?? ""),
    cell("goal", t("todo.label.goal"), null, item.goal)
  ].filter((one): one is ItemText => one !== null);
});
</script>
