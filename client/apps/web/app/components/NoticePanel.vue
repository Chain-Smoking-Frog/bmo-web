<template>
  <!-- What waits on the owner, in two groups: what he is asked to decide and the drafts waiting for his approval.
       Each row takes him where it is settled. -->
  <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
    <p v-if="notices.count.value === 0" class="p-4 text-sm text-muted">{{ $t("side.status.no_notices") }}</p>

    <section v-if="notices.questions.value.length > 0" class="py-2">
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.decide") }}</h3>
      <button
        v-for="card in notices.questions.value"
        :key="`q-${card.id}`"
        type="button"
        class="flex w-full flex-col gap-1 px-4 py-2 text-start hover:bg-elevated/50 active:bg-elevated"
        @click="openQuestion"
      >
        <span class="text-sm text-highlighted"><MarkdownText :text="card.question" kind="line" /></span>
        <span class="text-sm text-muted tabular-nums">{{ card.status }}</span>
      </button>
    </section>

    <section v-if="notices.drafts.value.length > 0" class="py-2">
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.approve") }}</h3>
      <button
        v-for="item in notices.drafts.value"
        :key="`d-${item.id}`"
        type="button"
        class="flex w-full items-center gap-2 px-4 py-2 text-start hover:bg-elevated/50 active:bg-elevated"
        @click="openItem(item.id)"
      >
        <span class="shrink-0 text-sm text-muted tabular-nums">#{{ item.id }}</span>
        <span class="min-w-0 truncate text-sm text-highlighted">{{ item.title }}</span>
      </button>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useOpenQuestions, useQuestionsUnfolded } from "~/domain/questions";
import { useOwnerNotices, useSideTab } from "~/domain/side-panel";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ opened: [] }>();
const { t } = useI18n();
const notices = useOwnerNotices(t);
const { where } = useOpenQuestions(t);
const unfolded = useQuestionsUnfolded();
const tab = useSideTab();
const route = useRoute();

// A question is answered in the owner's own room, where its card stands over the box he types in.
async function openQuestion(): Promise<void> {
  const room = where.value;

  if (room === null) return;

  unfolded.value = true;
  if (props.place === "drawer") emit("opened");
  if (route.path !== room) await navigateTo(room);
}

// An item opens in the TODO tab, as an address naming it opens it anywhere.
async function openItem(id: number): Promise<void> {
  tab.value = "todo";
  await navigateTo({ path: route.path, query: { ...route.query, todo: String(id) } });
}
</script>
