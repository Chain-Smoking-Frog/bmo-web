<template>
  <!-- The question before a plugin is installed or updated (docs/web.md, 「App catalogue」): what an update adds, takes
       away and asks more for, what is left out of the install, and every item it holds with what that asks for. -->
  <UModal
    v-model:open="open"
    :title="$t(props.update ? 'app_catalogue.title.update_plugin' : 'app_catalogue.title.install_plugin')"
    :description="props.item"
    :ui="{ content: 'sm:max-w-xl', description: 'line-clamp-3 break-words' }"
    @after:leave="emit('after:leave')"
  >
    <template #close="{ ui }">
      <ShellClose :class="ui.close()" @close="open = false" />
    </template>

    <template #body>
      <div class="flex min-w-0 flex-col gap-4" data-catalogue-ask>
        <p class="whitespace-pre-line break-keep text-sm text-toned">{{ $t(effect) }}</p>

        <!-- With the reader's version no longer listed nothing can be compared, and what it holds is all shown below. -->
        <p v-if="props.update && changes === null && props.grown" class="whitespace-pre-line break-keep text-sm text-warning" data-catalogue-ask-grown>{{ $t("app_catalogue.message.update_grown") }}</p>

        <div v-if="changes !== null" class="flex min-w-0 flex-col gap-2 text-sm" data-catalogue-ask-changes>
          <p v-if="changes.added.length === 0 && changes.removed.length === 0 && changes.grown.length === 0" class="text-muted">
            {{ $t(props.grown ? "app_catalogue.message.update_grown" : "app_catalogue.message.no_changes") }}
          </p>
          <div v-for="list in changed" :key="list.key" class="flex min-w-0 flex-col gap-1" :data-catalogue-ask-change="list.key">
            <span class="font-medium text-highlighted">{{ $t(list.word) }}</span>
            <ul class="flex min-w-0 flex-col gap-1">
              <li v-for="line in list.lines" :key="line" class="min-w-0 break-words">{{ line }}</li>
            </ul>
          </div>
        </div>

        <div v-if="props.leftOut.length > 0" class="flex min-w-0 flex-col gap-1 text-sm" data-catalogue-left-out>
          <span class="font-medium text-highlighted">{{ $t("app_catalogue.label.left_out") }}</span>
          <p v-if="props.leftOut.some((one) => one.kind === 'hook')" class="whitespace-pre-line break-keep text-warning" data-catalogue-hook-warning>{{ $t("app_catalogue.message.hook_warning") }}</p>
          <ul class="flex min-w-0 flex-col gap-1">
            <li v-for="one in props.leftOut" :key="`${one.kind}:${one.path}:${one.name}`" class="min-w-0 break-all">{{ leftOutLine(t, one) }}</li>
          </ul>
        </div>

        <CataloguePartList :parts="props.parts" :reach="props.reach" :language="props.language" :memories="props.memories" />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-2">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="emit('close', false)" />
        <UButton :label="$t(props.update ? 'app_catalogue.action.update' : 'app_catalogue.action.install')" color="error" data-catalogue-ask-confirm @click="emit('close', true)" />
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { KIND_WORDS, leftOutLine, partChanges } from "~/domain/app-catalogue";

import type { PermissionReach } from "#shared/app-permissions";
import type { CatalogueLeftOut, CatalogueLesson, CataloguePart } from "#shared/app-catalogue";

interface Props {
  item: string;
  update: boolean;
  parts: CataloguePart[];
  // What the reader's copy holds, for an update; null for an install and where that version is no longer listed.
  before: CataloguePart[] | null;
  leftOut: CatalogueLeftOut[];
  reach: PermissionReach;
  language?: string | null;
  memories?: CatalogueLesson[];
  // Whether the agency says the newer version asks for more.
  grown?: boolean;
}

const props = withDefaults(defineProps<Props>(), { language: null, memories: () => [], grown: false });
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ close: [taken: boolean]; "after:leave": [] }>();
const { t } = useI18n();

const changes = computed(() => (props.before === null ? null : partChanges(props.before, props.parts)));
const effect = computed(() => (props.update ? "app_catalogue.message.update_effect" : "app_catalogue.message.install_plugin_effect"));

const named = (part: CataloguePart) => `${t(KIND_WORDS[part.kind])} · ${part.name}`;

const changed = computed(() => {
  const held = changes.value;

  if (held === null) return [];

  return [
    { key: "added", word: "app_catalogue.label.added", lines: held.added.map(named) },
    { key: "removed", word: "app_catalogue.label.removed", lines: held.removed.map(named) },
    {
      key: "grown",
      word: "app_catalogue.label.grown",
      lines: held.grown.map((one) => `${named(one.part)}: ${[...one.network, ...one.secrets, ...one.hooks].join(", ")}`)
    }
  ].filter((list) => list.lines.length > 0);
});
</script>
