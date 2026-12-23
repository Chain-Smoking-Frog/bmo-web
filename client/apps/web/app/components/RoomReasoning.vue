<template>
  <!-- The one line a room stands at the conversation's foot while a supervisor who answers it works (docs/web.md,
       「What it is doing right now」), in Nuxt UI's reasoning block. It wears the photo a sender's run wears and the
       bubble's inner room, so it stands in line with the answers, and it is no message. -->
  <RoomSenderRun side="left" :senderName="first.name" :avatar="first.face" :selecting="props.selecting">
    <template v-if="props.agents.length > 1" #photo>
      <AvatarGroup :faces="faces" size="2xs" class="justify-center" />
    </template>

    <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))] gap-(--chat-face-gap)" :class="asideSlide(props.selecting)" data-reasoning>
      <span class="size-(--chat-face) shrink-0" aria-hidden="true" />
      <UChatReasoning
        class="min-w-0 flex-1 px-(--chat-pad-x) py-(--chat-pad-y)"
        streaming
        :autoOpen="false"
        :open="hasContent && props.open"
        :disabled="!hasContent"
        :shimmer="shimmer"
        :ui="ui"
        @update:open="toggled"
      >
        <!-- Only what is being said and called now stands: what takes its place unfolds as it folds away. -->
        <MovingList tag="div" filling="unfolds" class="flex min-w-0 flex-col">
          <div v-for="item in items" :key="item.key" class="min-w-0 not-first:pt-1.5">
            <p v-if="item.tool === null">{{ item.said }}</p>
            <UChatTool
              v-else
              :text="item.tool.text"
              :suffix="item.tool.suffix"
              :icon="item.tool.icon"
              :streaming="item.tool.state === null"
              :error="item.tool.state === 'failed'"
            />
          </div>
        </MovingList>
      </UChatReasoning>
    </div>
  </RoomSenderRun>
</template>

<script setup lang="ts">
import { useNowSeconds } from "bmo-ui/app/domain/time";
import { h, mergeProps } from "vue";
import { asideSlide } from "~/domain/room";
import { loopFigures } from "~/domain/working";

import type { AvatarFace } from "bmo-ui/app/domain/avatar-group";
import type { ThinkingAgent, ThinkingTool } from "~/domain/working";
import type { FunctionalComponent } from "vue";

const props = defineProps<{ agents: readonly ThinkingAgent[]; open: boolean; selecting: boolean }>();
const emit = defineEmits<{ "update:open": [open: boolean] }>();

const { t } = useI18n();
const { now } = useNowSeconds(1_000);

const first = computed<ThinkingAgent>(() => props.agents[0]!);
const faces = computed<readonly AvatarFace[]>(() => props.agents.slice(0, 2).map((agent) => ({ id: agent.key, avatar: agent.face })));
// Supervisors doing different things read as working.
const word = computed<string>(() => (props.agents.every((agent) => agent.word === first.value.word) ? first.value.word : t("room.label.loop_working")));
const figures = computed<string>(() => {
  const since = Math.min(...props.agents.map((agent) => agent.since));
  const tokens = props.agents.reduce((sum, agent) => sum + agent.tokens, 0);

  return loopFigures(t, now.value - since / 1000, tokens);
});

const items = computed<({ key: string; said: string; tool: null } | { key: string; tool: ThinkingTool })[]>(() =>
  props.agents.flatMap((agent) => [
    ...(agent.said === null ? [] : [{ key: `${agent.key}:said:${agent.said}`, said: agent.said, tool: null }]),
    ...agent.tools.map((tool, at) => ({ key: `${agent.key}:${at}:${tool.text}:${tool.suffix}`, tool }))
  ])
);
const hasContent = computed<boolean>(() => items.value.length > 0);
// With nothing to open, the title neither shows an arrow nor answers the pointer as a button does.
// The body never scrolls, so the block's scroll fade, a mask it sets inline while its rows fold, is taken off.
const ui = computed(() => ({
  body: "max-h-none overflow-visible mask-none! break-keep wrap-anywhere",
  ...(hasContent.value ? {} : { trigger: "cursor-default hover:text-muted", trailingIcon: "hidden" })
}));

// The reasoning block has no slot for its title, so its shimmer draws this: the light passes over the word alone, and
// the ticking figures stay out of the button's name.
const Title: FunctionalComponent = (_props, { attrs, slots }) =>
  h("span", { class: "flex min-w-0 items-baseline" }, [
    props.agents.length > 1 ? h("span", { class: "me-1.5 min-w-0 truncate" }, props.agents.map((agent) => agent.name).join(", ")) : null,
    h("span", mergeProps(attrs, { class: "shrink-0" }), slots.default?.()),
    h("span", { class: "ms-1 shrink-0 text-dimmed tabular-nums", "aria-hidden": "true" }, figures.value)
  ]);

Title.inheritAttrs = false;

// The block binds these after its own title text, so this word is the one drawn and the one the light is sized to; its
// declared type leaves the text out, which an object built here may still carry.
const shimmer = computed(() => ({ as: Title, text: word.value }));

function toggled(open: boolean): void {
  if (hasContent.value) emit("update:open", open);
}
</script>
