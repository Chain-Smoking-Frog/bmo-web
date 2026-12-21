<template>
  <!-- Work that goes forward in stages, on Nuxt UI's stepper standing upright (docs/web.md, 「The progress stepper」):
       each stage's dot, title, how many times its review sent it back, owner, model and time, and under a stage of
       several tasks its sub-stages. No stage
       folds and none has a body; pressing a stage or a sub-stage opens it in the work view. -->
  <div class="min-w-0" data-stage-stepper>
    <!-- How many stages the work holds, read out to a reader who cannot see them. No stage is current, so nothing
         says which stage the work is on; the count is what the stepper has to say. -->
    <p class="sr-only" role="status" data-stage-progress>{{ $t("common.status.stages_total", { n: props.stages.length }) }}</p>
    <UStepper
      :items="items"
      orientation="vertical"
      :linear="false"
      :model-value="-1"
      color="neutral"
      :aria-label="props.label"
      :ui="STEPPER_UI"
      @update:model-value="pressed"
    >
      <template #indicator="{ item }">
        <UIcon
          :name="stepLook(stageOf(item).state).icon"
          class="size-5 shrink-0"
          :class="[stepLook(stageOf(item).state).tone, stepLook(stageOf(item).state).spins ? 'animate-spin motion-reduce:animate-none' : '']"
          :aria-label="stageOf(item).stateLabel"
        />
      </template>

      <template #title="{ item }">
        <button
          type="button"
          class="flex min-h-8 w-full min-w-0 flex-col justify-center gap-1 rounded-md px-2 py-1 text-start text-sm transition-colors hover:bg-elevated active:bg-accented"
          :class="stageOf(item).key === props.selected ? 'bg-elevated' : ''"
          :data-stage="stageOf(item).state"
          :aria-current="stageOf(item).key === props.selected ? 'true' : undefined"
          :aria-label="ariaLabel(stageOf(item))"
          @click="emit('open', stageOf(item).key)"
        >
          <span class="flex w-full min-w-0 flex-wrap items-center gap-x-2">
            <span class="min-w-0 flex-1 basis-32 truncate font-medium text-highlighted" :class="{ 'text-muted': stageOf(item).state === 'skipped' }">{{ stageOf(item).title }}</span>
            <!-- A stage its job waited for says the time worked and the wait apart. -->
            <UTooltip v-if="(stageOf(item).waited ?? 0) > 0" :text="timeText(stageOf(item))">
              <span class="ms-auto min-w-0 text-end tabular-nums text-muted" data-stage-waited>{{ timeText(stageOf(item)) }}</span>
            </UTooltip>
            <span v-else-if="stageOf(item).seconds !== null" class="ms-auto shrink-0 tabular-nums text-muted">{{ spanClock($t, stageOf(item).seconds!) }}</span>
          </span>
          <!-- How many times its review sent it back (docs/web.md, the TODO modal's work order steps). -->
          <span v-if="stageOf(item).rejections > 0" class="flex flex-wrap items-center gap-1">
            <UBadge color="warning" variant="subtle" size="sm" :label="$t('todo.label.step_rejections', { n: stageOf(item).rejections })" data-stage-rejections />
          </span>
        </button>
      </template>

      <template #description="{ item }">
        <div class="flex min-w-0 flex-col gap-1 ps-2">
          <!-- Owner and model on the place's words, then what the runs worked: the tokens whole and the calls,
               the span of them behind the shared tooltip (docs/web.md, 「The progress stepper」). A stage not
               begun stands neither; a figure no run reported reads as a dash, and a settled stage the runs hold no
               record of says so in the figures' place. -->
          <p v-if="detail(stageOf(item)) !== '' || figuresText(stageOf(item)) !== ''" class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted">
            <span v-if="detail(stageOf(item)) !== ''" class="min-w-0 truncate">{{ detail(stageOf(item)) }}</span>
            <UTooltip v-if="stageOf(item).figures !== null" :text="figuresTip(stageOf(item))">
              <span class="shrink-0 tabular-nums" data-stage-figures>{{ figuresText(stageOf(item)) }}</span>
            </UTooltip>
            <span v-else-if="stageOf(item).unrecorded" class="shrink-0" data-stage-unrecorded>{{ figuresText(stageOf(item)) }}</span>
          </p>
          <!-- The tokens apart: the shared bar of the four kinds, each named in its legend beside its figure, the
               legend folding onward where the width runs short. -->
          <div v-if="tokenTally(stageOf(item)) !== null" class="min-w-0" data-stage-tokens>
            <UsageSplit :tally="tokenTally(stageOf(item))!" />
          </div>

          <ul v-if="stageOf(item).subs.length > 0" class="flex min-w-0 flex-col gap-1">
            <li v-for="sub in stageOf(item).subs" :key="sub.key">
              <button
                type="button"
                class="flex w-full min-w-0 flex-col gap-0.5 rounded-md bg-elevated/60 px-2 py-1 text-start text-sm transition-colors hover:bg-elevated active:bg-accented"
                :data-substage="sub.state"
                :aria-label="`${sub.stateLabel} · ${sub.title}`"
                @click="emit('open', sub.key)"
              >
                <span class="flex w-full min-w-0 items-center gap-2">
                  <UIcon
                    :name="stepLook(sub.state).icon"
                    class="size-4 shrink-0"
                    :class="[stepLook(sub.state).tone, stepLook(sub.state).spins ? 'animate-spin motion-reduce:animate-none' : '']"
                  />
                  <span class="min-w-0 flex-1 truncate text-highlighted" :class="{ 'text-muted': sub.state === 'skipped' }">{{ sub.title }}</span>
                  <span v-if="sub.seconds !== null" class="shrink-0 tabular-nums text-muted">{{ spanClock($t, sub.seconds) }}</span>
                </span>
                <span v-if="detail(sub) !== ''" class="min-w-0 truncate ps-6 text-muted">{{ detail(sub) }}</span>
              </button>
            </li>
          </ul>
        </div>
      </template>
    </UStepper>
  </div>
</template>

<script setup lang="ts">
import { stageFiguresText, stageFiguresTip, stageTokenTally, timeSplit } from "~/domain/stage-figures";
import { figureText, usageBar } from "~/domain/usage";
import { stepLook } from "~/domain/stepper";
import { spanClock } from "bmo-ui/app/domain/time";

import type { Stage } from "~/domain/stepper";

interface Props {
  stages: readonly Stage[];
  // What the list is, read out to a reader who cannot see it.
  label: string;
  // The key of the stage the place holds open, where pressing a stage stands its reading in the place rather than
  // opening another; null where the place holds none open.
  selected?: string | null;
}

const props = withDefaults(defineProps<Props>(), { selected: null });
const emit = defineEmits<{ open: [key: string] }>();
const { t } = useI18n();

// The stepper's own rail and dots give way to the stage's state: the trigger is the dot alone, on no fill of its own,
// and the words stand at the size the screen reads them at. The library draws one progress line of its own naming
// which step is current, in words of its own; no step is current here, so that line is kept off what a reader hears
// and the count above is said instead.
const STEPPER_UI = {
  root: "w-full min-w-0 [&>[role=status]]:hidden",
  header: "w-full min-w-0 gap-2",
  item: "min-w-0 gap-2",
  trigger: "size-8 shrink-0 rounded-full bg-transparent text-muted group-data-[state=completed]:text-muted group-data-[state=active]:text-muted",
  title: "w-full min-w-0 text-sm font-normal",
  description: "w-full min-w-0 text-sm",
  wrapper: "mt-0 min-w-0 flex-1 pb-2",
  separator: "bg-accented"
};

const items = computed(() => props.stages.map((stage) => ({ value: stage.key, title: stage.title })));

function stageOf(item: { value?: string | number }): Stage {
  return props.stages.find((stage) => stage.key === item.value) ?? props.stages[0]!;
}

// The line under a stage's title: its owner and the model it ran on.
function detail(stage: Stage): string {
  return [stage.owner, stage.model].filter((part) => part.trim() !== "").join(" · ");
}

// What the stage's runs worked, in words (docs/web.md, 「The progress stepper」).
function figuresText(stage: Stage): string {
  return stageFiguresText(t, stage);
}

function timeText(stage: Stage): string {
  return timeSplit(t, stage.seconds, stage.waited).join(" · ");
}

function figuresTip(stage: Stage): string {
  return stageFiguresTip(t, stage);
}

function tokenTally(stage: Stage): ReturnType<typeof stageTokenTally> {
  return stageTokenTally(stage);
}

// The kinds in words, as the bar's legend names them, for a reader who cannot see the bar.
function tokenKinds(stage: Stage): string[] {
  const tally = stageTokenTally(stage);

  return tally === null ? [] : (usageBar(t, tally)?.segments ?? []).map((one) => figureText(t, one.figure));
}

// The whole line said to a reader who cannot see it: the state, the title, the time worked and waited, and what
// the stage worked, the token kinds with it.
function ariaLabel(stage: Stage): string {
  const said = [stage.stateLabel, stage.title, timeText(stage), figuresText(stage), ...tokenKinds(stage)].filter((part) => part !== "");

  return said.join(" · ");
}

// A press on a stage's dot moves the stepper's own place; it opens that stage instead, and the stepper keeps none.
function pressed(index: string | number | undefined): void {
  const stage = typeof index === "number" ? props.stages[index] : props.stages.find((one) => one.key === index);

  if (stage !== undefined) emit("open", stage.key);
}
</script>
