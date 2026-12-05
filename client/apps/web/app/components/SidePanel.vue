<template>
  <!-- Folded away: a strip of its own width and the one button that brings it back, with what waits on him. -->
  <aside
    v-if="props.place === 'aside' && collapsed"
    class="hidden w-10 shrink-0 flex-col items-center gap-2 border-s border-default bg-default py-3 xl:flex"
  >
    <UTooltip :text="$t('side.action.expand')">
      <UButton
        icon="i-material-symbols-right-panel-open-outline"
        color="neutral"
        variant="ghost"
        size="sm"
        :aria-label="$t('side.action.expand')"
        @click="setCollapsed(false)"
      />
    </UTooltip>
    <UBadge v-if="notices.count.value > 0" color="warning" v-bind="COUNT_BADGE" :label="String(notices.count.value)" />
  </aside>

  <!-- Folded, it stays built and only hidden, so unfolding draws what it held instead of reading it all again. -->
  <aside
    v-show="!(props.place === 'aside' && collapsed)"
    class="relative flex flex-col bg-default"
    :class="props.place === 'aside' ? 'hidden shrink-0 border-s border-default xl:flex' : 'h-full min-h-0'"
    :style="props.place === 'aside' ? { width: `${shownWidth}px` } : undefined"
  >
    <!-- The edge is the handle: the shared splitter (bmo-ui's `docs/components.md`, "Parting two regions"),
         dragged or stepped by the arrow keys, and the width it settles at is kept. It is laid exactly over
         this panel's own leading border, so its line is that border, lit while it is dragged. -->
    <div v-if="props.place === 'aside'" class="absolute inset-y-0 -start-px z-10 flex">
      <!-- The artifacts tab keeps a width of its own, about half the screen, apart from the notices' and TODO's. -->
      <SplitHandle
        v-if="tab === 'artifacts'"
        :label="$t('todo.aria.panel_width')"
        :size="artifactWidth"
        :min="ARTIFACT_PANEL_MIN_WIDTH"
        :max="artifactMax"
        sized="after"
        @update:size="artifactWidth = $event"
        @dragging="(on) => on || setArtifactWidth(artifactWidth)"
        @nudge="setArtifactWidth(artifactWidth)"
      />
      <SplitHandle
        v-else
        :label="$t('todo.aria.panel_width')"
        :size="width"
        :min="PANEL_MIN_WIDTH"
        :max="PANEL_MAX_WIDTH"
        sized="after"
        @update:size="width = $event"
        @dragging="(on) => on || setWidth(width)"
        @nudge="setWidth(width)"
      />
    </div>

    <!-- The head stands at the height of the page's own top bar: the panel's tabs, then its one closing button. -->
    <div class="flex h-(--ui-header-height) shrink-0 items-center gap-1 border-b border-default px-3">
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        color="neutral"
        variant="link"
        size="md"
        class="min-w-0 flex-1 self-stretch"
        :ui="{ ...TAB_ROW_UI, trigger: `${TAB_ROW_UI.trigger} px-2` }"
        :aria-label="$t('side.aria.tabs')"
      >
        <template #trailing="{ item, ui }">
          <UBadge v-if="item.badge !== undefined" v-bind="item.badge" data-slot="trailingBadge" :class="ui.trailingBadge({ class: item.badge.class })" />
        </template>
      </UTabs>
      <UTooltip v-if="props.place === 'aside'" :text="$t('side.action.collapse')">
        <UButton
          icon="i-material-symbols-right-panel-close-outline"
          color="neutral"
          variant="ghost"
          size="sm"
          :aria-label="$t('side.action.collapse')"
          @click="setCollapsed(true)"
        />
      </UTooltip>
      <UTooltip v-else :text="$t('side.action.close')">
        <UButton icon="i-material-symbols-close" color="neutral" variant="ghost" size="sm" :aria-label="$t('side.action.close')" @click="emit('close')" />
      </UTooltip>
    </div>

    <!-- A tab once opened stays built behind the others, so going back to it draws what it held at once and its own
         polling keeps it current, instead of reading the whole board again on every switch. -->
    <KeepAlive>
      <NoticePanel v-if="tab === 'notices'" key="notices" :place="props.place" @opened="emit('close')" />
      <TodoPanel v-else-if="tab === 'todo'" key="todo" :place="props.place" in-tab @close="emit('close')" />
      <ArtifactPanel v-else key="artifacts" />
    </KeepAlive>
  </aside>
</template>

<script setup lang="ts">
import { TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { COUNT_BADGE } from "~/domain/numbers";
import { useOwnerNotices, useSideTab, type SideTab } from "~/domain/side-panel";
import { ARTIFACT_PANEL_MIN_WIDTH, useArtifactPanelWidth, useTodoPanelLayout } from "~/domain/todo-settings";
import { PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from "~/domain/todos";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const tab = useSideTab();
const notices = useOwnerNotices(t);
const { width, collapsed, setWidth, setCollapsed } = useTodoPanelLayout();
const { width: artifactWidth, max: artifactMax, setWidth: setArtifactWidth } = useArtifactPanelWidth();

// The width the panel stands at: the artifacts tab's own, or the one the notices and TODO share.
const shownWidth = computed(() => (tab.value === "artifacts" ? artifactWidth.value : width.value));

// The three tabs, the notices one carrying how many things wait on him.
const tabs = computed(() =>
  [
    {
      label: t("side.label.notices"),
      value: "notices" as SideTab,
      badge: notices.count.value > 0 ? { ...COUNT_BADGE, color: "warning" as const, label: String(notices.count.value) } : undefined
    },
    { label: t("side.label.todo"), value: "todo" as SideTab },
    { label: t("side.label.artifacts"), value: "artifacts" as SideTab }
  ]
);
</script>
