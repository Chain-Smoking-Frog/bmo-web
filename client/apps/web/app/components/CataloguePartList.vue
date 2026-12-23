<template>
  <!-- What a plugin holds, kind by kind (docs/web.md, 「App catalogue」): what installing a thing of the kind does, and
       each item with what it is, what it asks for, the tools it serves, how an MCP server connects and what a skill
       runs, so a reader knows it all before installing. -->
  <div class="flex min-w-0 flex-col gap-6" data-catalogue-parts>
    <section v-for="group in groups" :key="group.kind" class="flex min-w-0 flex-col gap-2" :data-catalogue-injection="KIND_POINTS[group.kind]">
      <h3 class="flex min-w-0 items-center gap-2 text-base font-medium text-highlighted">
        <UIcon :name="KIND_ICONS[group.kind]" class="size-5 shrink-0 text-muted" />
        <span class="min-w-0 break-keep">{{ $t(KIND_WORDS[group.kind]) }}</span>
        <UBadge v-if="group.parts.length > 0" color="neutral" variant="subtle" size="sm" class="tabular-nums" :label="group.parts.length.toLocaleString()" />
      </h3>
      <p v-if="!props.builtIn" class="whitespace-pre-line break-keep text-sm text-muted" data-catalogue-injection-injects>{{ $t(POINT_TEXTS[KIND_POINTS[group.kind]]) }}</p>

      <ul class="flex min-w-0 flex-col gap-2">
        <li v-for="part in group.parts" :key="part.name" class="flex min-w-0 flex-col gap-2 rounded-lg bg-elevated/40 p-3" :data-catalogue-part="part.name">
          <p class="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span class="min-w-0 break-words text-sm font-medium text-highlighted">{{ titleOf(part) }}</span>
            <span v-if="titleOf(part) !== part.name" class="min-w-0 break-all font-mono text-sm text-muted">{{ part.name }}</span>
          </p>

          <template v-for="text in [localized(part.descriptions, locale, props.language)]" :key="part.name">
            <p v-if="text.text !== '' && text.own" class="break-keep break-words text-sm text-default">{{ text.text }}</p>
            <TranslatedText v-else-if="text.text !== ''" :text="text.text" kind="document" text-class="break-words text-sm" />
          </template>

          <ul v-if="part.kind === 'skill' && asksNothing(part)" class="flex min-w-0 flex-col gap-1 text-sm" data-app-permissions>
            <li class="text-default" data-app-permission="none">{{ $t("app_catalogue.label.skill_permissions") }}</li>
            <li class="break-keep text-muted" data-app-permission="none-note">{{ $t("app_catalogue.label.skill_permissions_note") }}</li>
          </ul>
          <AppPermissionList v-else-if="part.kind === 'app' || part.kind === 'mcp' || !asksNothing(part)" :permissions="part.permissions" :reach="props.reach" />

          <p v-if="part.hooks.length > 0" class="break-keep text-sm text-warning" data-catalogue-part-hooks>
            {{ $t("app_catalogue.message.skill_hooks") }}
            <span class="ms-1 break-words font-mono">{{ part.hooks.join(", ") }}</span>
          </p>

          <div v-if="part.tools.length > 0" class="flex min-w-0 flex-col gap-1 text-sm" data-catalogue-part-tools>
            <span class="text-muted">{{ $t("app_catalogue.label.part_tools") }}</span>
            <ul class="flex min-w-0 flex-col gap-1">
              <li v-for="tool in part.tools" :key="tool.name" class="min-w-0 break-words">
                <span class="font-mono text-highlighted">{{ tool.title ?? tool.name }}</span>
                <span v-if="tool.description !== ''" class="ms-2 text-muted">{{ tool.description }}</span>
              </li>
            </ul>
          </div>
          <!-- A built-in's tools are told by its service's own files rather than listed one by one. -->
          <div v-else-if="told(part) !== ''" class="flex min-w-0 flex-col gap-1 text-sm" data-catalogue-part-tools>
            <span class="text-muted">{{ $t("app_catalogue.label.part_tools") }}</span>
            <TranslatedText :text="told(part)" kind="document" text-class="break-words text-sm" />
          </div>

          <div v-if="part.kind === 'mcp' && !props.unread" class="flex min-w-0 flex-col gap-1" data-catalogue-connection>
            <span class="text-sm text-muted">{{ $t("app_catalogue.label.connection") }}</span>
            <p v-if="part.server === null" class="text-sm text-muted" data-catalogue-connection-none>{{ $t("app_catalogue.label.connection_unread") }}</p>
            <PropertyList v-else :rows="connectionRows(t, part.server)" />
            <p v-if="missingSecret(part) !== null" class="text-sm text-warning" data-catalogue-connection-missing>
              {{ $t("app_permissions.label.secrets_missing") }}
              <span class="ms-1 font-mono">{{ missingSecret(part) }}</span>
            </p>
          </div>
        </li>
      </ul>

      <!-- The lessons stand under the memory packs, once, whatever kind of item carries them. -->
      <div v-if="group.kind === 'memory-pack' && props.memories.length > 0" class="min-w-0 rounded-lg bg-elevated/40 p-3" data-catalogue-memories>
        <TranslatedText :text="lessonsText(props.memories)" kind="document" text-class="break-words text-sm" data-catalogue-memories-text />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { KIND_ICONS, KIND_POINTS, KIND_WORDS, POINT_TEXTS, connectionRows, lessonsText, localized } from "~/domain/app-catalogue";

import type { PermissionReach } from "#shared/app-permissions";
import type { CatalogueLesson, CataloguePart } from "#shared/app-catalogue";

interface Props {
  parts: readonly CataloguePart[];
  reach: PermissionReach;
  // The language the plugin's maker wrote its texts in.
  language?: string | null;
  memories?: CatalogueLesson[];
  // A built-in is installed by nobody, and tells of its tools by name.
  builtIn?: boolean;
  // Nothing was read of how a server connects, as of an item not yet kept.
  unread?: boolean;
  tools?: Record<string, string>;
}

const props = withDefaults(defineProps<Props>(), { language: null, memories: () => [], builtIn: false, unread: false, tools: () => ({}) });
const { t, locale } = useI18n();

const groups = computed(() => {
  const kinds = [...new Set(props.parts.map((part) => part.kind))];

  if (props.memories.length > 0 && !kinds.includes("memory-pack")) kinds.push("memory-pack");

  return kinds.map((kind) => ({ kind, parts: props.parts.filter((part) => part.kind === kind) }));
});

const titleOf = (part: CataloguePart) => localized(part.titles, locale.value, props.language).text || part.name;
const asksNothing = (part: CataloguePart) => part.permissions.network.length === 0 && part.permissions.secrets.length === 0;
const told = (part: CataloguePart) => (part.kind === "app" ? (props.tools[part.name] ?? "") : "");

// The secret a remote MCP server reads that the reader's own secret space does not hold.
function missingSecret(part: CataloguePart): string | null {
  const server = part.server;

  return server?.transport === "remote" && server.secret !== null && !props.reach.held.includes(server.secret) ? server.secret : null;
}
</script>
