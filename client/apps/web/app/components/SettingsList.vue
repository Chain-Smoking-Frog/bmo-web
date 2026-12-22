<template>
  <!-- The records of a settings screen (docs/web.md, 「Settings screens」): their count and, past what is read at a
       glance, a search, over a settings table fitted to its box, or two-line rows on a narrow screen. A text is cut at
       three lines until its row is pressed, unless the screen takes the press. Its reading, its failed read, its being
       empty and its search finding nothing are each said here. -->
  <div class="flex min-w-0 flex-col gap-2" data-settings-list>
    <FailedRead v-if="props.failure !== ''" :message="props.failure" :reading="props.reading" @retry="emit('retry')" />

    <template v-if="props.rows === null">
      <ContentSkeleton v-if="props.failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="props.loadingLabel">
        <div class="flex flex-col gap-1 py-3">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
      </ContentSkeleton>
    </template>

    <EmptyState v-else-if="props.rows.length === 0" class="py-3" :text="props.empty" />

    <template v-else>
      <div class="flex min-w-0 items-center gap-2">
        <UInput
          v-if="searches"
          v-model="words"
          icon="i-material-symbols-search"
          class="min-w-0 flex-1"
          :placeholder="$t('common.placeholder.search')"
          :aria-label="$t('common.placeholder.search')"
          autocomplete="off"
          data-list-search
        />
        <span class="ms-auto shrink-0 text-sm text-muted tabular-nums" data-list-count>{{ $t("common.label.count", { n: countText(shown.length) }) }}</span>
      </div>

      <EmptyState v-if="shown.length === 0" class="py-3" :text="$t('common.status.no_match')" />

      <ul v-else-if="narrow" class="flex flex-col divide-y divide-default">
        <li v-for="row in shown" :key="props.rowKey(row)" class="flex min-w-0 items-center gap-2" :data-list-row="props.rowKey(row)">
          <!-- The press area and the row's own presses stand side by side, one button never inside another. -->
          <div
            role="button"
            tabindex="0"
            class="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 py-2 text-start transition-colors hover:bg-elevated active:bg-accented focus-inset"
            :aria-expanded="props.selectable ? undefined : opened.has(props.rowKey(row))"
            @click="press(row)"
            @keydown.enter.prevent="press(row)"
            @keydown.space.prevent="press(row)"
          >
            <div class="min-w-0 text-sm font-medium text-highlighted" :class="cut(row)"><slot name="title" :row="row" :query="query" /></div>
            <div class="min-w-0 text-sm text-muted" :class="cut(row)"><slot name="sub" :row="row" :query="query" /></div>
            <SearchHit :match="matchOf(row)" :query="query" />
          </div>
          <div v-if="slots.actions" class="flex shrink-0 items-center gap-1"><slot name="actions" :row="row" /></div>
        </li>
      </ul>

      <SettingsTable v-else fit selectable :data="shown" :columns="tableColumns" :row-key="props.rowKey" @select="press">
        <template v-for="(column, at) in wrapped" :key="column" #[`${column}-cell`]="scope">
          <div class="min-w-0 whitespace-normal break-words" :class="cut(scope.row.original as T)">
            <slot :name="`${column}-cell`" v-bind="scope" :query="query">
              <SearchText :text="String(scope.getValue() ?? '')" :query="query" />
            </slot>
          </div>
          <SearchHit v-if="at === 0" :match="matchOf(scope.row.original as T)" :query="query" />
        </template>
        <template v-if="slots.actions" #actions-cell="{ row }">
          <div class="flex items-center justify-end gap-1"><slot name="actions" :row="row.original as T" /></div>
        </template>
      </SettingsTable>
    </template>
  </div>
</template>

<script setup lang="ts" generic="T">
import { SEARCH_ABOVE } from "bmo-ui/app/domain/choices";
import { countLocale } from "bmo-ui/app/domain/numbers";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { filterRecords, matchFields } from "bmo-ui/shared/search";

import { countText } from "~/domain/numbers";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";

const props = withDefaults(
  defineProps<{
    // Null until first read.
    rows: T[] | null;
    // A column with no cell of its own shows its value as text.
    columns: SettingsColumn<T>[];
    rowKey: (row: T) => string;
    // Every text a row carries, for the search.
    fields: (row: T) => readonly SearchField[];
    empty: string;
    loadingLabel: string;
    failure?: string;
    reading?: boolean;
    // Whether the screen takes a row's press, which otherwise unfolds its texts.
    selectable?: boolean;
  }>(),
  { failure: "", reading: false, selectable: false }
);
const emit = defineEmits<{ retry: []; select: [row: T] }>();

const slots = useSlots();
const narrow = useNarrow();

const words = ref("");
const searches = computed(() => (props.rows?.length ?? 0) > SEARCH_ABOVE);
// Words typed count only while the search stands to clear them.
const query = computed(() => (searches.value ? words.value : ""));
const shown = computed(() => filterRecords(props.rows ?? [], props.fields, query.value, countLocale()));
const matchOf = (row: T) => matchFields(props.fields(row), query.value, countLocale());

const idOf = (column: SettingsColumn<T>): string => {
  const held = column as { id?: string; accessorKey?: unknown };

  return held.id ?? String(held.accessorKey);
};
const tableColumns = computed<SettingsColumn<T>[]>(() => (slots.actions ? [...props.columns, { id: "actions", header: "" }] : props.columns));
// The columns whose text the list cuts: every one but those drawing their own cell by their definition.
const wrapped = computed(() => props.columns.filter((column) => (column as { cell?: unknown }).cell === undefined).map(idOf));

const opened = reactive(new Set<string>());
const cut = (row: T): string => (opened.has(props.rowKey(row)) ? "" : "line-clamp-3");

function press(row: T): void {
  if (props.selectable) {
    emit("select", row);

    return;
  }

  const key = props.rowKey(row);

  if (!opened.delete(key)) opened.add(key);
}
</script>
