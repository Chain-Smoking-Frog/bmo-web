<template>
  <!-- Folded away: a strip of its own width holding the panel's tabs as icons, a tab with a count carrying it; a press
       opens the panel on that tab. Nothing of the panel stands in the title bar. -->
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
        :ui="{ base: 'pointer-events-none select-none tabular-nums' }"
      >
        <UButton
          :icon="one.icon"
          color="neutral"
          variant="ghost"
          size="sm"
          :aria-label="one.count > 0 ? `${one.label} · ${one.count}` : one.label"
          :data-side-strip-tab="one.value"
          v-bind="one.value === 'notices' && lent === null ? { 'data-notice-count': '' } : {}"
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
      <!-- The artifacts tab keeps a width of its own, about half the screen, apart from the notices' and TODO's; a
           lent tab marked wide stands at it too. -->
      <SplitHandle
        v-if="wide"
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
        v-model="shownTab"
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
    <!-- Lent tabs stand in place of the console's own while the screen that lent them stands; the one that reads
         shares shows a share page a link opened over its own list, with a way back to it. -->
    <!-- In the drawer the head stands in the first frame and the body a frame later, so the slide starts at the press. -->
    <AfterFirstFrame>
      <ArtifactPanel v-if="lent !== null && lentShown?.shares && sharing" back @back="sharing = false" />
      <div v-else-if="lent !== null" class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <KeepAlive>
          <component :is="lentShown.component" v-if="lentShown" :key="`lent-${lentShown.value}`" v-bind="lentShown.props ?? {}" />
        </KeepAlive>
      </div>
      <KeepAlive v-else>
        <NoticePanel v-if="tab === 'notices'" key="notices" :place="props.place" @opened="emit('close')" />
        <TodoPanel v-else-if="tab === 'todo'" key="todo" :place="props.place" in-tab @close="emit('close')" />
        <ArtifactPanel v-else key="artifacts" />
      </KeepAlive>
      <!-- Lent tabs with no rows built leave nothing to read the address, so a list of none opens its item window. -->
      <div v-if="itemUnread" class="hidden">
        <TodoPanel :place="props.place" :items="[]" />
      </div>
    </AfterFirstFrame>
  </aside>
</template>

<script setup lang="ts">
import { TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { todoOfQuery } from "#shared/paths";
import { COUNT_BADGE } from "~/domain/numbers";
import { SIDE_PLACE, useLentSharing, useLentTab, useLentTabs } from "~/domain/side-lend";
import { useOwnerNotices, useSideTab, type SideTab } from "~/domain/side-panel";
import { lentRowsMounted } from "~/domain/todo-lend";
import { ARTIFACT_PANEL_MIN_WIDTH, useArtifactPanelWidth, useTodoPanelLayout } from "~/domain/todo-settings";
import { PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from "~/domain/todos";

const props = defineProps<{
  place: "aside" | "drawer";
}>();

const emit = defineEmits<{ close: [] }>();
provide(SIDE_PLACE, props.place);
const { t } = useI18n();
const tab = useSideTab();
const notices = useOwnerNotices(t);
const { width, collapsed, setWidth, setCollapsed } = useTodoPanelLayout();
const { width: artifactWidth, max: artifactMax, setWidth: setArtifactWidth } = useArtifactPanelWidth();

// The tabs a standing screen lent, which stand in place of the console's own three while it does.
const lent = useLentTabs();
const lentTab = useLentTab();
const sharing = useLentSharing();
const lentShown = computed(() => lent.value?.find((one) => one.value === lentTab.value) ?? null);
const route = useRoute();
// Whether the address asks for an item no list built in this copy of the panel would open.
const itemUnread = computed(() => lent.value !== null && lentRowsMounted[props.place] === 0 && todoOfQuery(route.query.todo) !== null);

// The tab shown, a lent one while tabs are lent.
const shownTab = computed<string>({
  get: () => (lent.value === null ? tab.value : (lentTab.value ?? "")),
  set: (next) => {
    if (lent.value === null) tab.value = next as SideTab;
    else lentTab.value = next;
  }
});

// Whether the panel stands at the artifacts tab's wide width: on that tab, or on a lent tab marked wide or showing a share.
const wide = computed(() =>
  lent.value === null ? tab.value === "artifacts" : lentShown.value?.wide === true || (lentShown.value?.shares === true && sharing.value)
);

// The width the panel stands at: the artifacts tab's own, or the one the notices and TODO share.
const shownWidth = computed(() => (wide.value ? artifactWidth.value : width.value));

// The folded strip's tabs as icons, a tab with a count carrying it.
const stripTabs = computed(() =>
  lent.value !== null
    ? lent.value.map((one) => ({ value: one.value, label: one.label, icon: one.icon, count: one.count ?? 0 }))
    : ownStripTabs.value
);

// The console's own three, the notices one counting what waits on him.
const ownStripTabs = computed(() => [
  { value: "notices" as SideTab, label: t("side.label.notices"), icon: "i-material-symbols-notifications-outline", count: notices.count.value },
  { value: "todo" as SideTab, label: t("side.label.todo"), icon: "i-material-symbols-checklist-rtl", count: 0 },
  { value: "artifacts" as SideTab, label: t("side.label.artifacts"), icon: "i-material-symbols-article-outline", count: 0 }
]);

// A press on the folded strip opens the panel on that tab.
function openOn(next: string): void {
  shownTab.value = next;
  setCollapsed(false);
}

// The tabs in the head: the lent ones each with its count, or the console's three, the notices one carrying how many
// things wait on him.
// One tab of the head, a count drawn as its badge where it has one.
interface HeadTab {
  label: string;
  value: string;
  badge?: typeof COUNT_BADGE & { color: "warning"; label: string };
}

const tabs = computed((): HeadTab[] =>
  lent.value !== null
    ? lent.value.map((one) => ({
        label: one.label,
        value: one.value,
        badge: (one.count ?? 0) > 0 ? { ...COUNT_BADGE, color: "warning" as const, label: String(one.count) } : undefined
      }))
    : [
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
