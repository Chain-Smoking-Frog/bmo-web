<template>
  <!-- The apps, tools and skills of one node (docs/web.md, 「System and organisation」, the apps tab): a search and the
       kind the list is narrowed to, then a row to each item, its icon, its name, its kind with who made it and one
       line of what it does. A row pressed opens its details; an app's row carries the node's own state lines and
       controls, which the screen draws. -->
  <div class="flex flex-col gap-2" data-platform-items>
    <div class="flex flex-wrap items-center gap-2">
      <UInput
        v-model="query"
        class="min-w-60 flex-1"
        icon="i-material-symbols-search"
        :placeholder="$t('common.placeholder.search')"
        :aria-label="$t('common.placeholder.search')"
        autocomplete="off"
        data-platform-search
      >
        <template v-if="ready" #trailing>
          <span class="text-sm text-muted tabular-nums" data-platform-count>{{ countText(shown.length) }}</span>
        </template>
      </UInput>
      <ChoiceSelect v-model="kind" :items="kinds" value-key="value" class="w-36" :aria-label="$t('common.label.kind')" data-platform-kind />
    </div>

    <FailedRead v-if="props.failure !== ''" :message="props.failure" :reading="props.reading" @retry="emit('retry')" />
    <FailedRead v-if="itemsFailure !== ''" :message="itemsFailure" :reading="itemsReading" @retry="void read()" />

    <SettingsGroup>
      <ContentSkeleton v-if="!ready" :rows="3" listClass="flex flex-col divide-y divide-default" :label="$t('apps.status.loading')">
        <div class="flex items-center gap-3 py-3">
          <SkeletonBar class="size-5 shrink-0 rounded-md" />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-1/2" />
            <SkeletonLine width="w-2/3" />
          </div>
        </div>
      </ContentSkeleton>

      <template v-else-if="rows.length === 0">
        <EmptyState v-if="props.failure === '' && itemsFailure === ''" class="py-3" data-apps-none :text="$t('apps.label.none')" />
      </template>

      <EmptyState v-else-if="shown.length === 0" class="py-3" :text="$t('common.status.no_match')" />

      <MovingList v-else tag="div" class="flex flex-col divide-y divide-default">
        <div v-for="row in shown" :key="row.key" class="flex flex-col" :data-item-row="row.key" :data-app-row="row.item.kind === 'app' ? row.item.name : undefined">
          <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <!-- The press area and the row's own controls stand side by side, one button never inside another. -->
            <div
              role="button"
              tabindex="0"
              class="-mx-2 -my-1 flex min-w-0 grow basis-60 cursor-pointer select-none items-center gap-3 rounded-md px-2 py-1 text-start transition-colors hover:bg-elevated active:bg-accented focus-inset"
              data-item-open
              @click="openItem(row.key)"
              @keydown.enter.prevent="openItem(row.key)"
              @keydown.space.prevent="openItem(row.key)"
            >
              <UIcon :name="iconOf(row)" class="size-5 shrink-0 text-muted" />
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <SearchText :class="['block truncate text-sm text-highlighted', named(row) ? '' : 'font-mono']" :text="textsOf(row).title" :query="query" data-app-title />
                <div class="flex min-w-0 items-center gap-2">
                  <UBadge v-for="one in row.item.kinds" :key="one" color="neutral" variant="subtle" size="sm" class="shrink-0" data-item-kind><SearchText :text="$t(ITEM_KIND_WORDS[one])" :query="query" /></UBadge>
                  <SearchText class="min-w-0 truncate text-sm text-muted" :text="metaLine(t, row.item)" :query="query" data-item-meta />
                </div>
                <SearchText v-if="textsOf(row).description !== null" class="block truncate text-sm text-muted" :text="textsOf(row).description!" :query="query" data-item-description />
                <slot v-if="row.switch !== null" name="state" :row="row.switch" :query="query" />
                <SearchHit :match="matchFields(fieldsOf(row), query, locale)" :query="query" />
              </div>
            </div>

            <div v-if="row.switch !== null" class="ms-auto flex shrink-0 items-center gap-2">
              <slot name="controls" :row="row.switch" />
            </div>
          </div>

          <slot v-if="row.switch !== null" name="below" :row="row.switch" />
        </div>
      </MovingList>
    </SettingsGroup>

    <PlatformItemDialog v-model:open="detailOpen" :row="detail" :rows="rows" :readings="readings" @show="showItem">
      <template #state>
        <slot v-if="detail !== null && detail.switch !== null" name="state" :row="detail.switch" />
      </template>
    </PlatformItemDialog>
  </div>
</template>

<script setup lang="ts" generic="S extends AppName">
import { failureText } from "bmo-ui/app/domain/errors";
import { countLocale } from "bmo-ui/app/domain/numbers";
import { matchFields } from "bmo-ui/shared/search";

import { countText } from "~/domain/numbers";
import { filteredRows, ITEM_KIND_ICONS, ITEM_KIND_WORDS, itemOriginals, itemTexts, KIND_FILTERS, metaLine, platformRows, rowFields } from "~/domain/platform-items";
import { useOpenedReadings } from "~/domain/text-reading";

import type { KindFilter, PlatformRow } from "~/domain/platform-items";
import type { AppName } from "#shared/apps";
import type { PlatformItem, PlatformItems } from "#shared/platform-items";

const props = defineProps<{
  // The address the node's items are read from.
  path: string;
  // The node's switch of each app, null while unread, and its failed read.
  switches: readonly S[] | null;
  failure: string;
  reading: boolean;
  // A switch's state lines as words, for the search, and the icon an app stands under where no screen of it gives one.
  stateWords: (row: S) => string[];
  appIcon: (row: S) => string;
}>();
const emit = defineEmits<{ retry: [] }>();
defineSlots<{ state?: (props: { row: S; query?: string }) => unknown; controls?: (props: { row: S }) => unknown; below?: (props: { row: S }) => unknown }>();

const { t, locale: chosen } = useI18n();
const locale = computed(() => countLocale());

const items = ref<PlatformItem[] | null>(null);
const itemsFailure = ref("");
const itemsReading = ref(false);
const query = ref("");
const kind = ref<KindFilter>("all");
const route = useRoute();
const router = useRouter();
// The item opened stands in the address, so a shared link opens it.
const openKey = computed(() => (typeof route.query.item === "string" ? route.query.item : null));

const kinds = computed(() => KIND_FILTERS.map((value) => ({ value, label: t(ITEM_KIND_WORDS[value]) })));

// The items of the address now; a read for a node left behind changes nothing.
async function read(): Promise<void> {
  const asked = props.path;

  itemsReading.value = true;
  itemsFailure.value = "";

  try {
    const answer = await $fetch<PlatformItems>(asked);

    if (props.path === asked) items.value = answer.items;
  } catch (error) {
    if (props.path === asked) itemsFailure.value = failureText(error, t("apps.error.items_unread"));
  } finally {
    itemsReading.value = false;
  }
}

onMounted(() => void read());

watch(
  () => props.path,
  () => {
    items.value = null;
    void read();
  }
);

// Both reads are waited for, so no row comes in among rows already standing.
const ready = computed(() => (items.value !== null || itemsFailure.value !== "") && (props.switches !== null || props.failure !== ""));
const rows = computed(() => (ready.value ? platformRows(items.value ?? [], props.switches ?? []) : []));
const originals = computed(() => itemOriginals(items.value ?? [], chosen.value));
const readings = useOpenedReadings(() => originals.value);

const textsOf = (row: PlatformRow<S>) => itemTexts(row.item, chosen.value, readings.value);
const fieldsOf = (row: PlatformRow<S>) => rowFields(t, row, chosen.value, readings.value, row.switch === null ? [] : props.stateWords(row.switch));
const shown = computed(() => filteredRows(rows.value, { kind: kind.value, query: query.value }, fieldsOf, (row) => textsOf(row).title, locale.value));

// Whether a row's title is words rather than the key or path it is filed under.
const named = (row: PlatformRow<S>): boolean => row.item.title !== null || row.item.titles[chosen.value] !== undefined;
const iconOf = (row: PlatformRow<S>): string => (row.switch === null ? ITEM_KIND_ICONS[row.item.kinds[0]!] : props.appIcon(row.switch));

const detail = computed(() => rows.value.find((row) => row.key === openKey.value) ?? null);
const detailOpen = computed({
  get: () => detail.value !== null,
  set: (standing: boolean) => {
    if (!standing) closeItem();
  }
});

// Opening an item is a step of the history; one shown in its place takes that step's address.
function openItem(key: string): void {
  void router.push({ query: { ...route.query, item: key } });
}

function showItem(key: string): void {
  void router.replace({ query: { ...route.query, item: key } });
}

function closeItem(): void {
  const { item: _item, ...rest } = route.query;
  const back = window.history.state?.back;

  if (typeof back === "string" && router.resolve(back).fullPath === router.resolve({ query: rest }).fullPath) router.back();
  else void router.replace({ query: rest });
}
</script>
