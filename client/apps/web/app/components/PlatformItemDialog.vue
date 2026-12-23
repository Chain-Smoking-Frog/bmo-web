<template>
  <!-- One app, tool or skill in full (docs/web.md, 「System and organisation」, the apps tab): its kind, what it does, who
       made it, the app it belongs to and where it is used, the marketplace page of a plugin, and for an app what it
       holds; a held tool or skill, and the app itself from one of them, pressed to show in its place. -->
  <!-- The address holds what is open, so the dialog takes no history entry of its own. -->
  <UModal v-model:open="open" :title="title" :content="OFF" :ui="{ content: 'sm:max-w-xl', body: 'flex min-w-0 flex-col gap-4' }">
    <template #close="{ ui }">
      <ShellClose :class="ui.close()" />
    </template>

    <template #body>
      <dl v-if="shown !== null" class="pair-list gap-x-4 gap-y-1 text-sm" data-item-detail>
        <dt class="text-muted">{{ $t("common.label.kind") }}</dt>
        <dd data-item-detail-kind>{{ shown.item.kinds.map((kind) => $t(ITEM_KIND_WORDS[kind])).join(" · ") }}</dd>

        <dt class="text-muted">{{ $t("common.label.description") }}</dt>
        <dd class="min-w-0 break-words" data-item-detail-description>
          <template v-if="description === null">{{ $t("apps.label.no_description") }}</template>
          <MarkdownText v-else-if="description.own" :text="description.text" kind="words" class="text-sm text-highlighted" />
          <TranslatedText v-else :key="shown.key" :text="description.text" />
        </dd>

        <dt class="text-muted">{{ $t("apps.label.field_maker") }}</dt>
        <dd class="min-w-0 break-words" data-item-detail-maker>{{ makerLine(t, shown.item) }}</dd>

        <template v-if="belongsTo(shown.item) !== null">
          <dt class="text-muted">{{ $t("apps.label.field_app") }}</dt>
          <dd class="min-w-0 break-words" data-item-detail-app>
            <ULink v-if="appRow !== null" as="button" type="button" class="text-start text-primary hover:underline focus-inset" @click="emit('show', appRow.key)">{{ belongsTo(shown.item) }}</ULink>
            <template v-else>{{ belongsTo(shown.item) }}</template>
          </dd>
        </template>

        <template v-if="shown.switch !== null">
          <dt class="text-muted">{{ $t("apps.label.field_state") }}</dt>
          <dd class="flex min-w-0 flex-col"><slot name="state" /></dd>
        </template>

        <dt class="text-muted">{{ $t("apps.label.field_used") }}</dt>
        <dd class="flex min-w-0 flex-col break-words" data-item-detail-used>
          <span v-for="line in usedLines(t, shown.item)" :key="line">{{ line }}</span>
        </dd>
      </dl>

      <ULink v-if="shown !== null && pluginAddress(shown.item) !== null" :to="pluginAddress(shown.item)!" class="self-start text-sm text-primary hover:underline" data-item-detail-plugin>
        {{ $t("apps.action.open_marketplace") }}
      </ULink>

      <div v-if="held.length > 0 || parts.length > 0" class="flex flex-col gap-1">
        <p class="text-sm text-muted">{{ $t("apps.label.field_contents") }}</p>
        <ul class="flex flex-col divide-y divide-default">
          <li v-for="one in held" :key="one.key">
            <button type="button" class="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-center gap-2 rounded-md px-2 py-2 text-start text-sm transition-colors hover:bg-elevated active:bg-accented focus-inset" data-item-detail-held @click="emit('show', one.key)">
              <UIcon :name="ITEM_KIND_ICONS[one.item.kind]" class="size-4 shrink-0 text-muted" />
              <span class="min-w-0 flex-1 truncate text-highlighted">{{ itemTexts(one.item, locale, props.readings).title }}</span>
              <span class="shrink-0 text-muted">{{ $t(ITEM_KIND_WORDS[one.item.kind]) }}</span>
            </button>
          </li>
          <li v-for="part in parts" :key="`${part.kind}:${part.name}`" class="flex min-w-0 items-center gap-2 py-2 text-sm" data-item-detail-part>
            <span class="min-w-0 flex-1 truncate text-highlighted">{{ partName(part, locale) }}</span>
            <span class="shrink-0 text-muted">{{ $t(PART_KIND_WORDS[part.kind]) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts" generic="S extends AppName">
import { OFF_HISTORY } from "bmo-ui/app/domain/overlays";

import { belongsTo, detailDescription, heldBy, ITEM_KIND_ICONS, ITEM_KIND_WORDS, itemTexts, makerLine, PART_KIND_WORDS, partName, pluginAddress, unlistedParts, usedLines } from "~/domain/platform-items";

import type { ModalProps } from "@nuxt/ui";
import type { PlatformRow } from "~/domain/platform-items";
import type { AppName } from "#shared/apps";

const props = defineProps<{ row: PlatformRow<S> | null; rows: readonly PlatformRow<S>[]; readings: ReadonlyMap<string, string> }>();
const emit = defineEmits<{ show: [key: string] }>();
const open = defineModel<boolean>("open", { default: false });

const { t, locale } = useI18n();
const OFF = { [OFF_HISTORY]: "" } as ModalProps["content"];

// The row last shown stands while the dialog closes over it.
const shown = shallowRef<PlatformRow<S> | null>(null);

watch(
  () => props.row,
  (row) => {
    if (row !== null) shown.value = row;
  },
  { immediate: true }
);

const title = computed(() => (shown.value === null ? "" : itemTexts(shown.value.item, locale.value, props.readings).title));
const description = computed(() => (shown.value === null ? null : detailDescription(shown.value.item, locale.value)));
const held = computed(() => (shown.value?.item.kind === "app" ? heldBy(props.rows, shown.value.item.name) : []));
const parts = computed(() => (shown.value === null ? [] : unlistedParts(shown.value.item, held.value)));
// The row of the app a tool or skill belongs to.
const appRow = computed(() => {
  const app = shown.value === null || shown.value.item.kind === "app" ? null : shown.value.item.app;

  return app === null ? null : (props.rows.find((row) => row.item.kind === "app" && row.item.name === app.app) ?? null);
});
</script>
