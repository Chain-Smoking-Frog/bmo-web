<template>
  <!-- What one line of a room's list of what is under way wrote (docs/web.md, the room screen's list of what is under
       way), a dialog of its own on a wide screen and a drawer from the screen's foot on a narrow one. A subagent's is
       its log in the agent log view. Any other line's is its last lines in a fixed-width face, where the whole-log
       button reads the whole of it in their place and the refresh button reads it again while the work runs. What it
       shows stays while it closes. -->
  <component :is="narrow ? UDrawer : UModal" v-bind="shell" :open="open" @update:open="open = $event">
    <template v-if="!narrow" #close="{ ui }">
      <ShellClose :class="ui.close()" @close="open = false" />
    </template>

    <template #body>
      <AgentLogView v-if="call !== null && call.kind === 'subagent'" :key="call.id" :name="call.agent ?? ''" :source="lineRoute(chatId, call, 'log')" end />
      <ContentSkeleton v-else-if="output === null && failure === ''" :rows="6" listClass="flex flex-col gap-1" :label="$t('room.status.background_output_loading')">
        <div class="flex min-h-5 items-center"><SkeletonBar class="h-4 w-full max-w-md" /></div>
      </ContentSkeleton>
      <p v-else-if="output === null" role="alert" class="text-sm text-error" data-background-output-failed>{{ failure }}</p>
      <EmptyState v-else-if="output.lines.length === 0" data-background-output-empty :text="$t('room.message.background_output_empty')" />
      <div v-else class="flex min-w-0 flex-col gap-2">
        <p v-if="output.more" class="text-sm text-muted tabular-nums" data-background-output-last>
          {{ $t("room.message.background_output_last", { n: countText(output.lines.length) }) }}
        </p>
        <pre ref="lines" class="font-mono text-sm whitespace-pre-wrap wrap-anywhere text-toned" data-background-output-lines>{{ output.lines.join("\n") }}</pre>
        <p v-if="failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>
      </div>
    </template>

    <template v-if="!subagent" #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-2">
        <UButton
          v-if="output !== null && output.more && !whole"
          color="neutral"
          variant="ghost"
          :label="$t('room.action.background_output_all')"
          :loading="reading === 'whole'"
          :disabled="reading !== null"
          data-background-output-all
          @click="void read(true)"
        />
        <UButton
          v-if="output === null || output.running"
          color="neutral"
          variant="ghost"
          :label="$t('common.action.refresh')"
          :loading="reading === 'again'"
          :disabled="reading !== null"
          data-background-output-refresh
          @click="void read(whole)"
        />
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
import { UDrawer, UModal } from "#components";
import { failureText } from "bmo-ui/app/domain/errors";
import { useNarrow } from "bmo-ui/app/domain/screen";

import { countText } from "~/domain/numbers";
import { lineName, lineRoute } from "~/domain/room-background";

import type { BackgroundCall, BackgroundOutput } from "#shared/types";

interface Props {
  chatId: number;
  // The line whose output stands; kept by the list after the dialog closes, so its content stays while it goes.
  call: BackgroundCall | null;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
const { t } = useI18n();
const narrow = useNarrow();
const lines = useTemplateRef<HTMLElement>("lines");

const output = ref<BackgroundOutput | null>(null);
const failure = ref("");
// Whether the whole of it was asked for rather than its last lines.
const whole = ref(false);
// Which read is under way: the first, the whole log, or a read again.
const reading = ref<"first" | "whole" | "again" | null>(null);

const subagent = computed(() => props.call?.kind === "subagent");

// The log view scrolls inside the box it finds above itself and pads itself, so a subagent's body is that box, held
// under the title in a sheet of one height.
const shell = computed(() => {
  const shared = { title: t("room.title.background_output"), description: props.call === null ? undefined : lineName(props.call, t) };

  if (narrow.value) {
    const log = subagent.value ? { container: "min-h-0 flex-1 overflow-hidden", body: "-mx-4 -mb-4 flex min-h-0 flex-col overflow-y-auto overscroll-contain" } : {};

    return { ...shared, direction: "bottom" as const, handleOnly: true, ui: { content: "h-[92dvh]", ...log } };
  }

  const log = subagent.value ? { content: "sm:max-w-3xl h-[80dvh]", body: "flex min-h-0 flex-col overscroll-contain p-0 sm:p-0" } : { content: "sm:max-w-3xl" };

  return { ...shared, ui: log };
});

async function read(all: boolean): Promise<void> {
  const call = props.call;

  if (call === null) return;

  reading.value = output.value === null ? "first" : all && !whole.value ? "whole" : "again";

  try {
    const read = await $fetch<BackgroundOutput>(lineRoute(props.chatId, call, "output"), { query: all ? { all: 1 } : {} });

    // A line changed under a read under way leaves the read unshown.
    if (props.call?.id !== call.id) return;

    output.value = read;
    whole.value = all;
    failure.value = "";
    // Its newest lines are what is read first, so it stands at its end, as it does again after each read.
    await nextTick();
    lines.value?.scrollIntoView({ block: "end" });
  } catch (error) {
    if (props.call?.id === call.id) failure.value = failureText(error, t("room.error.background_output_failed"));
  } finally {
    reading.value = null;
  }
}

// Opened on a line, the dialog reads it afresh: its last lines first.
watch(
  () => [open.value, props.call?.id] as const,
  ([standing, id], before) => {
    if (!standing || id === undefined || subagent.value) return;
    if (before !== undefined && before[0] && before[1] === id) return;

    output.value = null;
    failure.value = "";
    whole.value = false;
    void read(false);
  },
  { immediate: true }
);
</script>
