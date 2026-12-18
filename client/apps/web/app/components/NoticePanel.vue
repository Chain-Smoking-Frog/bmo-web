<template>
  <!-- What waits on the owner: the system's notices, the questions put to him, the checks left to him and the held
       items, each with its important mark, the marked ones first among their own kind. A question's
       and a check's row show the notice's own number, its item as a link that opens the item's job window, and a
       reply that puts the number at the head of his own room's box, so the answer he writes after it names the
       notice it answers. -->
  <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
    <p v-if="!anyNotice" class="p-4 text-sm text-muted">{{ $t("side.status.no_notices") }}</p>
    <div v-else class="flex items-center justify-end gap-2 px-4 pt-2">
      <UButton
        size="sm"
        color="neutral"
        variant="soft"
        :label="$t('side.action.read_all')"
        :disabled="notices.count.value === 0"
        :loading="readingAll"
        data-notice-read-all
        @click="readAll"
      />
      <UButton
        v-if="notices.checks.value.length > 0"
        size="sm"
        color="neutral"
        variant="soft"
        :label="$t('side.action.check_done_all')"
        :loading="markingAll"
        data-owner-checks-done-all
        @click="markAllDone"
      />
    </div>

    <!-- What the system itself tells, always important: a Claude login or its node token near its end or gone,
         with the command that puts it right. -->
    <section v-if="notices.system.value.length > 0" class="py-2" data-system-notices>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.system") }}</h3>
      <MovingList tag="div" class="flex flex-col">
        <div v-for="notice in notices.system.value" :key="notice.key" class="flex w-full items-start gap-2 px-4 py-2" :data-system-notice="notice.login">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="flex items-start gap-1.5 text-sm text-highlighted">
              <span v-if="notices.unread(notice.key)" class="mt-1.5 size-2 shrink-0 rounded-full bg-warning" data-notice-unread aria-hidden="true" />
              <UIcon
                :name="notice.stands === 'ending' ? 'i-material-symbols-schedule-outline' : 'i-material-symbols-error-outline'"
                :class="['mt-0.5 size-4 shrink-0', notice.stands === 'ending' ? 'text-warning' : 'text-error']"
                aria-hidden="true"
              />
              <span class="min-w-0 break-words" data-system-text>{{ systemNoticeText(t, notice, now) }}</span>
            </span>
            <span v-if="notice.tokenEndsAt !== null" class="whitespace-pre-line text-sm text-muted" data-system-token>{{ systemTokenText(t, notice, now) }}</span>
            <template v-if="notice.command !== null">
              <span class="text-sm text-muted">{{ $t("side.label.command") }}</span>
              <div class="flex items-start gap-1">
                <code class="min-w-0 flex-1 rounded-md bg-elevated p-2 font-mono text-sm [overflow-wrap:anywhere]" data-system-command>{{ notice.command }}</code>
                <UButton
                  class="shrink-0"
                  size="sm"
                  color="neutral"
                  variant="ghost"
                  icon="i-material-symbols-content-copy-outline"
                  :aria-label="$t('side.action.copy_command')"
                  data-system-copy
                  @click="copyCommand(notice.command)"
                />
              </div>
            </template>
            <ULink :to="ACCOUNTS_ADDRESS" class="self-start text-sm text-primary hover:text-primary/75 active:text-primary/60" data-system-accounts @click="openAccounts">
              {{ $t("side.action.open_accounts") }}
            </ULink>
          </div>
          <!-- Held in the box the other rows' star button takes, so the marks stand in one column. -->
          <span class="flex size-7 shrink-0 items-center justify-center" role="img" :aria-label="$t('side.aria.important_always')" data-system-star>
            <UIcon name="i-material-symbols-star" class="size-4 text-warning" aria-hidden="true" />
          </span>
        </div>
      </MovingList>
    </section>
    <section v-if="notices.questions.value.length > 0" class="py-2" data-owner-questions>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.decide") }}</h3>
      <MovingList tag="div" class="flex flex-col">
        <div v-for="card in notices.questions.value" :key="`q-${card.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-owner-question="card.id">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="flex items-center gap-1.5 text-sm text-muted tabular-nums">
              <span v-if="notices.unread(`q:${card.id}`)" class="size-2 shrink-0 rounded-full bg-warning" data-notice-unread aria-hidden="true" />
              <span data-notice-number>{{ $t("side.label.question_number", { id: card.id }) }}</span>
            </span>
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
          <div class="flex shrink-0 flex-col items-end gap-1">
            <NoticeStar :notices="notices" :notice-key="`q:${card.id}`" />
            <UButton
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
        </div>
      </MovingList>
    </section>
    <!-- The checks left to him on items whose work is done, each in his language, until he marks it done. -->
    <section v-if="notices.checks.value.length > 0" class="py-2" data-owner-checks>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.check") }}</h3>
      <MovingList tag="div" class="flex flex-col">
        <div v-for="check in notices.checks.value" :key="`c-${check.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-owner-check="check.id">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="flex items-center gap-1.5 text-sm text-muted tabular-nums">
              <span v-if="notices.unread(`c:${check.id}`)" class="size-2 shrink-0 rounded-full bg-warning" data-notice-unread aria-hidden="true" />
              <span data-notice-number>{{ $t("side.label.check_number", { id: check.id }) }}</span>
            </span>
            <span class="text-sm text-highlighted"><MarkdownText :text="check.check" kind="line" /></span>
            <ULink :to="itemLink(check.id)" class="self-start text-sm text-primary hover:text-primary/75 active:text-primary/60" data-notice-item @click="openItem">
              <span class="tabular-nums">#{{ check.id }}</span> {{ check.title }}
            </ULink>
          </div>
          <div class="flex shrink-0 flex-col items-stretch gap-1">
            <NoticeStar class="self-end" :notices="notices" :notice-key="`c:${check.id}`" />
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
      </MovingList>
    </section>
    <!-- The held items, each with why it is held and what its hold waits for, so a hold nobody took off stays in sight;
         each item waited on is a link that opens its own job window. -->
    <section v-if="notices.held.value.length > 0" class="py-2" data-held-items>
      <h3 class="px-4 py-1 text-sm font-medium text-muted">{{ $t("side.label.held") }}</h3>
      <MovingList tag="div" class="flex flex-col">
        <div v-for="item in notices.held.value" :key="`h-${item.id}`" class="flex w-full items-start gap-2 px-4 py-2" :data-held-item="item.id">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="flex items-center gap-1.5">
              <span v-if="waitEnded(item) && notices.unread(`h:${item.id}`)" class="size-2 shrink-0 rounded-full bg-warning" data-notice-unread aria-hidden="true" />
              <ULink :to="itemLink(item.id)" class="self-start text-sm text-primary hover:text-primary/75 active:text-primary/60" data-notice-item @click="openItem">
                <span class="tabular-nums">#{{ item.id }}</span> {{ item.title }}
              </ULink>
            </span>
            <UBadge v-bind="heldChip(t, item)" variant="subtle" size="sm" class="self-start" data-held-chip />
            <span v-if="item.reason !== ''" class="text-sm text-highlighted" data-held-reason><MarkdownText :text="item.reason" kind="line" /></span>
            <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted" data-held-waits>
              <span>{{ $t("side.label.held_waits") }}</span>
              <span v-if="item.waits.length === 0">{{ $t("side.label.held_waits_none") }}</span>
              <ULink
                v-for="wait in item.waits"
                :key="wait.item"
                :to="itemLink(wait.item)"
                class="inline-flex items-center gap-1 text-primary tabular-nums hover:text-primary/75 active:text-primary/60"
                :data-held-wait="wait.item"
                :data-held-outcome="wait.outcome ?? 'waiting'"
                @click="openItem"
              >
                <UIcon :name="WAIT_ICONS[wait.outcome ?? 'waiting']" class="size-4 shrink-0" aria-hidden="true" />
                <span>{{ waitWords(wait) }}</span>
              </ULink>
            </p>
          </div>
          <NoticeStar :notices="notices" :notice-key="`h:${item.id}`" />
        </div>
      </MovingList>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ACCOUNTS_ADDRESS, roomRoute } from "#shared/paths";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNowSeconds } from "bmo-ui/app/domain/time";
import { copyText } from "~/domain/copy";
import { useComposerCall, useDraftSeed } from "~/domain/drafts";
import { waitEnded } from "~/domain/held-items";
import { useOwnerChecks } from "~/domain/owner-checks";
import { useOpenQuestions, useQuestionsUnfolded } from "~/domain/questions";
import { useOwnerNotices, useSideTab } from "~/domain/side-panel";
import { systemNoticeText, systemTokenText } from "~/domain/system-notices";
import { heldChip } from "~/domain/todos";

import type { HeldWait } from "#shared/types";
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
const { done, doneAll } = useOwnerChecks();
// The checks being marked done, each spinning on its own button until the change lands.
const marking = ref<number[]>([]);
const readingAll = ref(false);
const markingAll = ref(false);
const anyNotice = computed(
  () => notices.system.value.length + notices.questions.value.length + notices.checks.value.length + notices.held.value.length > 0
);
// A login's remaining life is said in minutes at its shortest, so it is counted once a minute.
const { now, sync } = useNowSeconds(60_000);

// The tab opened reads the accounts again: a sign-in made meanwhile published no event.
onMounted(() => {
  sync();
  notices.rereadSystem();
});

// The link goes to the accounts itself; the drawer it was pressed in is closed for it.
function openAccounts(): void {
  if (props.place === "drawer") emit("opened");
}

async function copyCommand(command: string): Promise<void> {
  if (await copyText(command)) island.say({ tone: "success", title: t("side.status.command_copied") });
  else island.say({ tone: "error", title: t("common.error.copy_failed") });
}

// An item's job window opens where the address names the item: the TODO panel reads it, so the panel's tab turns to
// TODO for the press, in the aside or in the drawer the press was made in.
function itemLink(id: number): RouteLocationRaw {
  return { query: { ...route.query, todo: String(id) } };
}

function openItem(): void {
  tab.value = "todo";
}

// How each moment stands, at a glance: still to come, come, or never to come.
const WAIT_ICONS = {
  waiting: "i-material-symbols-schedule-outline",
  met: "i-material-symbols-check-circle-outline",
  unreachable: "i-material-symbols-block"
} as const;

// The words for what of an item a hold waits for, and for how that moment stands once it ended.
const WAIT_UNTIL = { done: "side.label.wait_done", live: "side.label.wait_live" } as const;
const WAIT_OUTCOME = { met: "side.label.wait_met", unreachable: "side.label.wait_unreachable" } as const;

// One moment a hold waits for, in words: the item waited on and what of it is waited for, then whether it came.
function waitWords(wait: HeldWait): string {
  const moment = t(WAIT_UNTIL[wait.until], { id: wait.item });

  return wait.outcome === null ? moment : `${moment} · ${t(WAIT_OUTCOME[wait.outcome])}`;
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

// Every check the tab shows is marked done in one request; one that arrives meanwhile was not seen and stays.
async function markAllDone(): Promise<void> {
  if (markingAll.value) return;

  markingAll.value = true;

  try {
    const cleared = await doneAll(notices.checks.value.map((check) => check.id));

    island.say({ tone: "success", title: t("side.message.check_done_all", { n: cleared }) });
  } catch (error) {
    island.fail(error, t("side.error.check_done_all_failed"));
  } finally {
    markingAll.value = false;
  }
}

// Every notice marked read leaves the count at zero and stays in the list; the number marked is told to the reader.
async function readAll(): Promise<void> {
  if (readingAll.value) return;

  readingAll.value = true;

  try {
    const marked = await notices.readAll();

    island.say({ tone: "success", title: t("side.message.read_all", { n: marked }) });
  } catch (error) {
    island.fail(error, t("side.error.read_all_failed"));
  } finally {
    readingAll.value = false;
  }
}
</script>
