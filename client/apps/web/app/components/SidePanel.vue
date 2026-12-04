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

  <aside
    v-else
    class="relative flex flex-col bg-default"
    :class="props.place === 'aside' ? 'hidden shrink-0 border-s border-default xl:flex' : 'h-full min-h-0'"
    :style="props.place === 'aside' ? { width: `${width}px` } : undefined"
  >
    <!-- The edge is the handle: dragging it sets the width, and the width is kept. -->
    <div
      v-if="props.place === 'aside'"
      class="absolute inset-y-0 -start-1 z-10 w-2 cursor-col-resize focus-visible:bg-primary/40 focus-visible:outline-none"
      role="separator"
      aria-orientation="vertical"
      :aria-label="$t('todo.aria.panel_width')"
      :aria-valuenow="width"
      :aria-valuemin="PANEL_MIN_WIDTH"
      :aria-valuemax="PANEL_MAX_WIDTH"
      tabindex="0"
      @pointerdown="onDragStart"
      @keydown.left.prevent="setWidth(width + DRAG_STEP_PX)"
      @keydown.right.prevent="setWidth(width - DRAG_STEP_PX)"
    >
      <div class="absolute inset-y-0 end-1/2 w-px transition-colors" :class="dragging ? 'bg-primary' : ''" />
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

    <NoticePanel v-if="tab === 'notices'" :place="props.place" @opened="emit('close')" />
    <TodoPanel v-else-if="tab === 'todo'" :place="props.place" in-tab @close="emit('close')" />
    <ArtifactPanel v-else />
  </aside>
</template>

<script setup lang="ts">
import { TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { COUNT_BADGE } from "~/domain/numbers";
import { useOwnerNotices, useSideTab, type SideTab } from "~/domain/side-panel";
import { useTodoPanelLayout } from "~/domain/todo-settings";
import { clampPanelWidth, PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from "~/domain/todos";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const tab = useSideTab();
const notices = useOwnerNotices(t);
const { width, collapsed, setWidth, setCollapsed } = useTodoPanelLayout();
const dragging = ref(false);
const DRAG_STEP_PX = 16;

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

// Dragging the edge: leftward widens, and the width is written down as it settles.
function onDragStart(event: PointerEvent): void {
  if (event.button > 0) return;

  event.preventDefault();

  const handle = event.currentTarget as HTMLElement;
  const startX = event.clientX;
  const startWidth = width.value;

  dragging.value = true;

  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    // A pointer the browser will not let us hold is still one we can follow while it is down.
  }

  const onMove = (moved: PointerEvent): void => {
    width.value = clampPanelWidth(startWidth + (startX - moved.clientX));
  };
  const onUp = (): void => {
    dragging.value = false;
    setWidth(width.value);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onUp);
  };

  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onUp);
}
</script>
