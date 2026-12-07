<template>
  <!-- What waits on the owner: the questions put to him and the checks left to him. Each row shows the notice's own
       number, its item as a link that opens the item's job window, and a reply that puts the number at the head of
       his own room's box, so the answer he writes after it names the notice it answers. -->
  <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
    <p v-if="notices.count.value === 0" class="p-4 text-sm text-muted">{{ $t("side.status.no_notices") }}</p>

    <section v-if="notices.questions.value.length > 0" class="py-2" data-owner-questions>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.decide") }}</h3>
      <div v-for="card in notices.questions.value" :key="`q-${card.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-owner-question="card.id">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="text-sm text-muted tabular-nums" data-notice-number>{{ $t("side.label.question_number", { id: card.id }) }}</span>
          <button
            type="button"
            class="-mx-2 rounded-md px-2 py-1 text-start text-sm text-highlighted hover:bg-elevated/50 active:bg-elevated"
            data-notice-question
            @click="openQuestion"
          >
            <MarkdownText :text="card.question" kind="line" />
          </button>
          <ULink
            v-if="card.hasItem"
            :to="itemLink(card.todoId)"
            class="self-start text-sm text-primary tabular-nums hover:text-primary/75 active:text-primary/60"
            data-notice-item
            @click="openItem"
          >#{{ card.todoId }}</ULink>
          <span class="text-sm text-muted tabular-nums">{{ card.status }}</span>
        </div>
        <UButton
          class="shrink-0"
          size="sm"
          color="neutral"
          variant="soft"
          :label="$t('side.action.reply')"
          :aria-label="$t('side.aria.reply_question', { id: card.id })"
          :disabled="ownerRoom === null"
          data-notice-reply
          @click="reply('question', card.id)"
        />
      </div>
    </section>
    <!-- The checks left to him on items whose work is done, each in his language, until he marks it done. -->
    <section v-if="notices.checks.value.length > 0" class="py-2" data-owner-checks>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.check") }}</h3>
      <div v-for="check in notices.checks.value" :key="`c-${check.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-owner-check="check.id">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="text-sm text-muted tabular-nums" data-notice-number>{{ $t("side.label.check_number", { id: check.id }) }}</span>
          <span class="text-sm text-highlighted"><MarkdownText :text="check.check" kind="line" /></span>
          <ULink :to="itemLink(check.id)" class="self-start text-sm text-primary hover:text-primary/75 active:text-primary/60" data-notice-item @click="openItem">
            <span class="tabular-nums">#{{ check.id }}</span> {{ check.title }}
          </ULink>
        </div>
        <div class="flex shrink-0 flex-col items-stretch gap-1">
          <UButton
            size="sm"
            color="neutral"
            variant="soft"
            :label="$t('side.action.reply')"
            :aria-label="$t('side.aria.reply_check', { id: check.id })"
            :disabled="ownerRoom === null"
            data-notice-reply
            @click="reply('check', check.id)"
          />
          <UButton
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
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { roomRoute } from "#shared/paths";
import { useIsland } from "bmo-ui/app/domain/island";
import { useComposerCall, useDraftSeed } from "~/domain/drafts";
import { useOwnerChecks } from "~/domain/owner-checks";
import { useOpenQuestions, useQuestionsUnfolded } from "~/domain/questions";
import { useOwnerNotices, useSideTab } from "~/domain/side-panel";

import type { RouteLocationRaw } from "vue-router";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ opened: [] }>();
const { t } = useI18n();
const notices = useOwnerNotices(t);
const { where, ownerRoom } = useOpenQuestions(t);
const unfolded = useQuestionsUnfolded();
const route = useRoute();
const island = useIsland(t);
const tab = useSideTab();
const seed = useDraftSeed("room");
const composerCall = useComposerCall();
const { done } = useOwnerChecks();
// The checks being marked done, each spinning on its own button until the change lands.
const marking = ref<number[]>([]);

// An item's job window opens where the address names the item: the TODO panel reads it, so the panel's tab turns to
// TODO for the press, in the aside or in the drawer the press was made in.
function itemLink(id: number): RouteLocationRaw {
  return { query: { ...route.query, todo: String(id) } };
}

function openItem(): void {
  tab.value = "todo";
}

// A question's words open the owner's own room, where its card stands over the box he types in, the box left as it is.
async function openQuestion(): Promise<void> {
  const room = where.value;

  if (room === null) return;

  unfolded.value = true;
  if (props.place === "drawer") emit("opened");
  if (route.path !== room) await navigateTo(room);
}

// A reply is written in the owner's own room: the notice's number goes at the head of its box and the keyboard
// follows, so the words he adds name the notice they answer. A question's card stands unfolded over that box too.
async function reply(kind: "question" | "check", id: number): Promise<void> {
  const chatId = ownerRoom.value;

  if (chatId === null) return;

  const question = kind === "question";
  const line = question ? t("side.message.reply_question", { id }) : t("side.message.reply_check", { id });

  seed(chatId, `${line} `);
  composerCall.value = chatId;
  if (question) unfolded.value = true;
  if (props.place === "drawer") emit("opened");

  const room = roomRoute(chatId);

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
