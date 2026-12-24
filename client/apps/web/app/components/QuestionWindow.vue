<template>
  <!-- What the jobs stopped to ask the owner, in one window floating over his own room (docs/web.md, 「The questions
       window」): the shared layer's window beside the page, so the room behind it is read and written in while it
       stands, and neither the conversation nor the box he writes in gives up height to it. It is nothing at all while
       nothing waits and it has nothing to say. -->
  <FloatingWindow
    v-if="(waiting > 0 && where !== null) || held || notice !== null"
    v-model:open="unfolded"
    name="questions"
    :label="$t('question.title.window')"
    :pill-label="$t(pill.name, { n: waiting })"
    pill-color="warning"
    :area="props.area"
    :foot="props.foot"
  >
    <template #title>
      <UIcon name="i-material-symbols-contact-support-outline" class="size-5 shrink-0 text-warning" />
      <span class="truncate font-semibold text-highlighted">{{ $t("question.title.window") }}</span>
      <UBadge v-if="waiting > 0" color="warning" variant="subtle" size="sm">
        <RollingNumber :value="waiting" />
      </UBadge>
    </template>

    <template #pill>
      <UIcon name="i-material-symbols-contact-support-outline" class="size-5 shrink-0" />
      <RollingNumber v-if="pill.count !== null" :value="pill.count" class="tabular-nums" />
    </template>

    <div v-if="notice !== null" ref="said" :class="{ 'border-b border-default': waiting > 0 || held }">
      <QuestionNotice :notice="notice" @close="notice = null" />
    </div>
    <QuestionAsk ref="ask" listed @failure="held = $event" />
  </FloatingWindow>
</template>

<script setup lang="ts">
import { questionOfQuery } from "#shared/paths";
import { foldedPill, QuestionLanding, writtenIn } from "~/domain/question-landing";
import { useOpenQuestions, useQuestionsStayFolded, useQuestionsUnfolded } from "~/domain/questions";

import type { QuestionReading } from "#shared/types";
import type { LandingNotice } from "~/domain/question-landing";
import type { WindowFrame } from "bmo-ui/app/domain/floating-window";

interface Props {
  // The part of the screen the window first stands in, under the room's top bar and over its input bar.
  area?: () => WindowFrame | null;
  // The room the room keeps at its foot, which the folded window stands above on a phone.
  foot?: number;
}

const props = withDefaults(defineProps<Props>(), { area: undefined, foot: 0 });

const { t } = useI18n();
// The questions, and where they are answered, which is known once the owner's room is: the band over every screen
// stands on the same two, so the window stands up in the same turn as the band and is placed under it.
const { open, where, reload } = useOpenQuestions(t);
const route = useRoute();
const router = useRouter();
const ask = useTemplateRef<{ cardOf: (id: number) => HTMLElement | null }>("ask");

const waiting = computed(() => open.value.length);
const pill = computed(() => foldedPill(waiting.value));
// Whether an answer that came too late is still to be read, which keeps the window standing after its question went.
const held = ref(false);
// What is said of a question an address named that has no card to open.
const notice = ref<LandingNotice | null>(null);
const said = useTemplateRef<HTMLElement>("said");
// Kept for the whole tab, so the question bar's open button unfolds it from wherever it is pressed. The room opening
// with questions waiting stands it unfolded.
const unfolded = useQuestionsUnfolded();

// Set by the press that sent the owner to the room to talk a question over: this once, the window stands folded.
const stayFolded = useQuestionsStayFolded();
let keepFolded = stayFolded.value;

stayFolded.value = false;
if (!keepFolded) unfolded.value = true;

// A question that was not there before unfolds the window again: a job has just stopped on the other side, and a
// folded pill is easy to pass by. The questions it already held change nothing of how the reader left it.
const known = new Set<number>();
const landing = new QuestionLanding({
  reload,
  waits: (id) => open.value.some((one) => one.id === id),
  read: (id) => $fetch<QuestionReading>(`/api/questions/${id}`),
  land: (id) => void land(id),
  notice: (saying) => void say(saying),
  now: Date.now
});

watch(
  () => open.value.map((card) => card.id),
  (ids) => {
    if (!keepFolded && ids.some((id) => !known.has(id))) unfolded.value = true;

    keepFolded = false;

    landing.moved();

    known.clear();
    ids.forEach((id) => known.add(id));
  },
  { immediate: true }
);

// How long a card named by an address is waited for: the window stands only once the reader's room is read and its
// input bar is drawn.
const CARD_WAIT_MS = 5_000;
const CARD_LOOK_MS = 50;

async function cardOf(id: number): Promise<HTMLElement | null> {
  const until = Date.now() + CARD_WAIT_MS;

  for (;;) {
    await nextTick();

    const card = ask.value?.cardOf(id) ?? null;

    if (card !== null || Date.now() > until) return card;

    await new Promise((resolve) => setTimeout(resolve, CARD_LOOK_MS));
  }
}

// Unfolds the window on a question's card, which comes into view and takes the focus, save from where the reader writes.
async function land(id: number): Promise<void> {
  unfolded.value = true;

  const card = await cardOf(id);

  card?.scrollIntoView({ block: "start" });
  if (!writtenIn(document.activeElement)) card?.focus({ preventScroll: true });
}

// Unfolds the window on what there is to say, or takes away what it said.
async function say(saying: LandingNotice | null): Promise<void> {
  notice.value = saying;
  if (saying === null) return;

  unfolded.value = true;
  await nextTick();
  said.value?.scrollIntoView({ block: "start" });
}

// An address naming a question, as its notification carries, opens its card or says how it ended (docs/web.md, 「The
// questions window」). The part comes off the address once acted on, so the same notification pressed again acts again.
async function reach(id: number): Promise<void> {
  await landing.reach(id);

  if (questionOfQuery(route.query.question) === id) await router.replace({ query: { ...route.query, question: undefined } });
}

watch(
  () => questionOfQuery(route.query.question),
  (id) => {
    if (import.meta.client && id !== null) void reach(id);
  },
  { immediate: true }
);
</script>
