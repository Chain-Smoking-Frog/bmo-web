<template>
  <!-- What waits on the owner, the questions put to him. Each row takes him
       to his own room, where it is answered. -->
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
    <!-- The checks left to him on items whose work is done, each in his language, until he marks it done. -->
    <section v-if="notices.checks.value.length > 0" class="py-2" data-owner-checks>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.check") }}</h3>
      <div v-for="check in notices.checks.value" :key="`c-${check.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-owner-check="check.id">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="text-sm text-highlighted"><MarkdownText :text="check.check" kind="line" /></span>
          <span class="text-sm text-muted"><span class="tabular-nums">#{{ check.id }}</span> {{ check.title }}</span>
        </div>
        <UButton
          class="shrink-0"
          size="sm"
          color="neutral"
          variant="soft"
          :label="$t('side.action.check_done')"
          :aria-label="$t('side.aria.check_done', { id: check.id })"
          :loading="marking.includes(check.id)"
          data-owner-check-done
          @click="markDone(check.id)"
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useIsland } from "bmo-ui/app/domain/island";
import { useOwnerChecks } from "~/domain/owner-checks";
import { useOpenQuestions, useQuestionsUnfolded } from "~/domain/questions";
import { useOwnerNotices } from "~/domain/side-panel";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ opened: [] }>();
const { t } = useI18n();
const notices = useOwnerNotices(t);
const { where } = useOpenQuestions(t);
const unfolded = useQuestionsUnfolded();
const route = useRoute();
const island = useIsland(t);
const { done } = useOwnerChecks();
// The checks being marked done, each spinning on its own button until the change lands.
const marking = ref<number[]>([]);

// A question is answered in the owner's own room, where its card stands over the box he types in.
async function openQuestion(): Promise<void> {
  const room = where.value;

  if (room === null) return;

  unfolded.value = true;
  if (props.place === "drawer") emit("opened");
  if (route.path !== room) await navigateTo(room);
}

// A check marked done leaves the tab once the change lands; one that could not be written stays, and says so.
async function markDone(id: number): Promise<void> {
  if (marking.value.includes(id)) return;

  marking.value = [...marking.value, id];

  try {
    await done(id);
  } catch (error) {
    island.fail(error, t("side.error.check_failed"));
  } finally {
    marking.value = marking.value.filter((one) => one !== id);
  }
}

</script>
