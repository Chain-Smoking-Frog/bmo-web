<template>
  <!-- The one line a room stands at the conversation's foot while a supervisor who answers it works (docs/web.md,
       「What it is doing right now」): every such supervisor's face as one series, their names, a turning mark and the
       time since the earliest began. A press opens what each is doing now. It is no message, and it takes the slide a
       row takes while messages are chosen. -->
  <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))] flex-col items-start gap-2" :class="asideSlide(props.selecting)" data-thinking-line>
    <button
      type="button"
      class="flex min-h-7 max-w-full min-w-0 cursor-pointer items-center rounded-sm text-start text-sm transition-colors"
      :class="chipLook(props.open)"
      :aria-expanded="props.open"
      :aria-label="saidAria"
      data-thinking-toggle
      @click="emit('toggle')"
    >
      <span class="flex max-w-full min-w-0 items-center gap-2">
        <AvatarGroup :faces="faces" :max="TYPING_FACES_MOST" size="2xs" data-thinking-faces />
        <span class="min-w-0 truncate" data-thinking-names>{{ names }}</span>
        <span class="shrink-0" :class="stalled ? 'max-sm:hidden' : ''">{{ $t("room.label.thinking") }}</span>
        <UIcon name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span class="shrink-0 tabular-nums" :class="stalled ? 'max-sm:hidden' : ''" data-thinking-time>{{ timerClock(now - since / 1000) }}</span>
        <span v-if="stalled" class="shrink-0 text-muted tabular-nums" data-thinking-quiet>{{ $t("room.label.thinking_quiet", { time: timerClock(quiet) }) }}</span>
        <UIcon
          name="i-material-symbols-expand-more-rounded"
          class="size-4 shrink-0 transition-transform duration-(--bmo-motion-quick) ease-(--bmo-ease-move) motion-reduce:transition-none"
          :class="props.open ? 'rotate-180' : ''"
          aria-hidden="true"
        />
      </span>
    </button>

    <!-- What each is doing now, the new word taking the old one's place; a long one scrolls inside its own height. -->
    <MovingList tag="div" filling="unfolds" class="flex w-full min-w-0 flex-col">
      <div v-if="props.open" key="agents" class="flex min-w-0 flex-col gap-2" data-thinking-agents>
        <div v-for="agent in props.agents" :key="agent.key" class="flex min-w-0 flex-col gap-1" data-thinking-agent>
          <span class="flex min-w-0 items-center gap-2 text-sm">
            <UAvatar v-bind="agent.face" size="2xs" aria-hidden="true" />
            <span class="min-w-0 truncate font-medium text-highlighted">{{ agent.name }}</span>
            <span class="shrink-0 text-muted tabular-nums">{{ timerClock(now - agent.since / 1000) }}</span>
          </span>
          <p class="max-h-40 overflow-y-auto text-sm break-keep whitespace-pre-wrap wrap-anywhere" data-thinking-said>{{ agent.said }}</p>
          <span class="text-sm text-muted tabular-nums">{{ $t("room.label.thinking_moved", { time: timerClock(now - agent.movedAt / 1000) }) }}</span>
        </div>
      </div>
    </MovingList>
  </div>
</template>

<script setup lang="ts">
import { timerClock, useNowSeconds } from "bmo-ui/app/domain/time";
import { chipLook } from "~/domain/chips";
import { TYPING_FACES_MOST } from "~/domain/presence";
import { asideSlide } from "~/domain/room";

import type { AvatarFace } from "bmo-ui/app/domain/avatar-group";
import type { ThinkingAgent } from "~/domain/working";

// How long no supervisor on the line may stand unmoved before the folded line says so.
const QUIET_AFTER_SECONDS = 60;

const props = defineProps<{ agents: readonly ThinkingAgent[]; open: boolean; selecting: boolean }>();
const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const { now } = useNowSeconds(1_000);

const names = computed<string>(() => props.agents.map((agent) => agent.name).join(", "));
const faces = computed<readonly AvatarFace[]>(() => props.agents.map((agent) => ({ id: agent.key, avatar: agent.face })));
const since = computed<number>(() => Math.min(...props.agents.map((agent) => agent.since)));
const quiet = computed<number>(() => Math.floor(now.value - Math.max(...props.agents.map((agent) => agent.movedAt)) / 1000));
const stalled = computed<boolean>(() => quiet.value >= QUIET_AFTER_SECONDS);
// The ticking times stay out of the name, so a screen reader is not told them each second.
const saidAria = computed<string>(() => `${names.value} ${t("room.label.thinking")} ${t(props.open ? "common.action.collapse" : "common.action.expand")}`);
</script>
