<template>
  <!-- Several chosen from many that each need their words read (docs/web.md, 「Settings screens」): a search, how many
       are chosen, a button leaving the chosen alone in view, and a list of one height whose rows are pressed whole, a
       check at the right end of a chosen one. A row keeps its place as it is chosen, and a value chosen that the list
       no longer offers stands among them until it is taken off. -->
  <div class="flex min-w-0 flex-col gap-2" data-pick-list>
    <UInput
      v-if="searches"
      v-model="words"
      icon="i-material-symbols-search"
      class="w-full"
      :placeholder="$t('common.placeholder.search')"
      :aria-label="$t('common.placeholder.search')"
      autocomplete="off"
      data-pick-search
    />
    <div class="flex min-w-0 items-center justify-between gap-2">
      <span class="min-w-0 truncate text-sm text-muted tabular-nums" data-pick-count>{{ $t("common.label.picked_of", { chosen: countText(props.modelValue.length), total: countText(rows.length) }) }}</span>
      <UButton
        size="sm"
        color="neutral"
        :variant="kept === null ? 'ghost' : 'subtle'"
        class="shrink-0"
        :label="$t('common.action.picked_only')"
        :aria-pressed="kept !== null"
        data-pick-only
        @click="kept = kept === null ? new Set(props.modelValue) : null"
      />
    </div>
    <div class="h-72 overflow-y-auto rounded-md border border-default [scrollbar-width:thin]">
      <EmptyState v-if="shown.length === 0" class="p-4" :text="$t(rows.length === 0 ? 'common.status.no_choices' : 'common.status.no_match')" />
      <ul v-else class="flex flex-col divide-y divide-default" :aria-label="props.label">
        <li v-for="one in shown" :key="one.value">
          <button
            type="button"
            role="checkbox"
            class="flex w-full min-w-0 items-center gap-3 px-3 py-2 text-start transition-colors focus-inset enabled:hover:bg-elevated enabled:active:bg-accented disabled:opacity-60"
            :aria-checked="chosen.has(one.value) ? 'true' : 'false'"
            :disabled="props.disabled || one.disabled === true"
            :data-pick="one.value"
            @click="toggle(one.value)"
          >
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="flex min-w-0 items-center gap-2">
                <SearchText class="min-w-0 break-words text-sm text-highlighted" :text="one.label" :query="query" />
                <UBadge v-if="one.badge" color="neutral" variant="subtle" size="sm" class="shrink-0"><SearchText :text="one.badge" :query="query" /></UBadge>
              </span>
              <SearchText v-if="one.description" class="line-clamp-2 break-words text-sm text-muted" :text="one.description" :query="query" />
            </span>
            <UIcon name="i-material-symbols-check" class="size-5 shrink-0 text-primary" :class="chosen.has(one.value) ? '' : 'invisible'" />
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts" generic="V extends string | number">
import { SEARCH_ABOVE } from "bmo-ui/app/domain/choices";
import { countLocale } from "bmo-ui/app/domain/numbers";
import { filterRecords } from "bmo-ui/shared/search";

import { countText } from "~/domain/numbers";

interface Choice {
  value: V;
  label: string;
  description?: string;
  // A short mark beside the name, as a built-in's.
  badge?: string;
  // Held as it stands, chosen or not.
  disabled?: boolean;
}

const props = withDefaults(defineProps<{ modelValue: readonly V[]; items: readonly Choice[]; label: string; disabled?: boolean }>(), { disabled: false });
const emit = defineEmits<{ "update:modelValue": [value: V[]] }>();

const { t } = useI18n();

const chosen = computed(() => new Set(props.modelValue));

const rows = computed<Choice[]>(() => {
  const offered = new Set(props.items.map((one) => one.value));
  const gone = props.modelValue.filter((value) => !offered.has(value));

  return [...props.items, ...gone.map((value) => ({ value, label: String(value), badge: t("common.label.gone_choice") }))];
});

const words = ref("");
const searches = computed(() => rows.value.length > SEARCH_ABOVE);
// Words typed count only while the search stands to clear them.
const query = computed(() => (searches.value ? words.value : ""));

// What was chosen as the chosen were asked for alone, so a row taken off stays under the pointer.
const kept = ref<ReadonlySet<V> | null>(null);

const shown = computed(() =>
  filterRecords(
    rows.value.filter((one) => kept.value === null || kept.value.has(one.value)),
    (one) => [one.label, one.description, one.badge].map((text) => ({ label: "", text, shown: true })),
    query.value,
    countLocale()
  )
);

function toggle(value: V): void {
  emit("update:modelValue", chosen.value.has(value) ? props.modelValue.filter((one) => one !== value) : [...props.modelValue, value]);
}
</script>
