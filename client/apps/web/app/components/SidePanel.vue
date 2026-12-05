<template>
  <!-- Folded away: a strip of its own width holding the panel's three tabs as icons, the notices one counting what
       waits on him; a press opens the panel on that tab. Nothing of the panel stands in the title bar. -->
  <aside
    v-if="props.place === 'aside' && collapsed"
    class="hidden w-10 shrink-0 flex-col items-center gap-2 border-s border-default bg-default py-3 xl:flex"
    data-side-strip
  >
    <UTooltip v-for="one in stripTabs" :key="one.value" :text="one.label">
      <UChip
        :text="one.count"
        :show="one.count > 0"
        color="warning"
        size="3xl"
        inset
        :ui="{ base: 'select-none tabular-nums' }"
      >
        <UButton
          :icon="one.icon"
          color="neutral"
          variant="ghost"
          size="sm"
          :aria-label="one.count > 0 ? `${one.label} · ${one.count}` : one.label"
          :data-side-strip-tab="one.value"
          v-bind="one.value === 'notices' ? { 'data-notice-count': '' } : {}"
          @click="openOn(one.value)"
        />
      </UChip>
    </UTooltip>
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

// The folded strip's three tabs as icons, the notices one counting what waits on him.
const stripTabs = computed(() => [
  { value: "notices" as SideTab, label: t("side.label.notices"), icon: "i-material-symbols-notifications-outline", count: notices.count.value },
  { value: "todo" as SideTab, label: t("side.label.todo"), icon: "i-material-symbols-checklist-rtl", count: 0 },
  { value: "artifacts" as SideTab, label: t("side.label.artifacts"), icon: "i-material-symbols-article-outline", count: 0 }
]);

// A press on the folded strip opens the panel on that tab.
function openOn(next: SideTab): void {
  tab.value = next;
  setCollapsed(false);
}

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
