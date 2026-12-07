<template>
  <!-- What an item injects into the platform, point by point (docs/web.md, 「App catalogue」): what such a thing is, what
       an install puts there, and the values themselves — the bundle's paths or a built-in's names, each with what it
       is, the lessons a memory pack leaves, how an MCP server connects — so a reader knows it all before installing. -->
  <div class="flex min-w-0 flex-col gap-6" data-catalogue-injections>
    <section v-for="one in props.injections" :key="one.point" class="flex min-w-0 flex-col gap-2" :data-catalogue-injection="one.point">
      <h3 class="flex min-w-0 items-center gap-2 text-base font-medium text-highlighted">
        <UIcon :name="POINT_TEXTS[one.point].icon" class="size-5 shrink-0 text-muted" />
        <span class="min-w-0 break-keep">{{ $t(POINT_TEXTS[one.point].word) }}</span>
        <UBadge v-if="one.values.length > 0" color="neutral" variant="subtle" size="sm" class="tabular-nums" :label="one.values.length.toLocaleString()" />
      </h3>
      <p class="break-keep text-sm text-default" data-catalogue-injection-what>{{ $t(POINT_TEXTS[one.point].what) }}</p>
      <p class="whitespace-pre-line break-keep text-sm text-muted" data-catalogue-injection-injects>{{ $t(POINT_TEXTS[one.point].injects) }}</p>

      <!-- Each value with what it is, where anything tells it: one list read as the maker or the service wrote it,
           through the translator where it is in another language; else the names alone. -->
      <div v-if="one.values.length > 0" class="flex min-w-0 flex-col gap-1">
        <span class="text-sm text-muted">{{ $t("app_catalogue.label.injected_values") }}</span>
        <div v-if="valuesTold(one.values)" class="min-w-0" data-catalogue-injection-values data-catalogue-injection-told>
          <TranslatedText :text="valuesText(one.values)" kind="document" text-class="break-words text-sm" />
        </div>
        <ul v-else class="flex min-w-0 flex-wrap gap-1" data-catalogue-injection-values>
          <li v-for="value in one.values" :key="value.name" class="min-w-0 break-all rounded-sm bg-elevated px-2 py-0.5 font-mono text-sm text-default">{{ value.name }}</li>
        </ul>
      </div>

      <!-- The lessons no value tells, read as the maker wrote them, through the translator where they are in another
           language. -->
      <div v-if="one.point === 'memory_packs' && untold.length > 0" class="min-w-0" data-catalogue-memories>
        <TranslatedText :text="lessonsText(untold)" kind="document" text-class="break-words text-sm" data-catalogue-memories-text />
      </div>

      <!-- How an MCP server connects: an address reached with the secret the reader's own secret space holds by its
           name, or a program run on the reader's PC. -->
      <div v-if="one.point === 'mcp_servers' && props.kind === 'mcp' && props.server !== undefined" class="flex min-w-0 flex-col gap-1" data-catalogue-connection>
        <span class="text-sm text-muted">{{ $t("app_catalogue.label.connection") }}</span>
        <p v-if="props.server === null" class="text-sm text-muted" data-catalogue-connection-none>{{ $t("app_catalogue.label.connection_unread") }}</p>
        <PropertyList v-else :rows="connectionRows" />
        <p v-if="props.missingSecret !== null" class="text-sm text-warning" data-catalogue-connection-missing>
          {{ $t("app_permissions.label.secrets_missing") }}
          <span class="ms-1 font-mono">{{ props.missingSecret }}</span>
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { POINT_TEXTS, lessonsText, untoldLessons, valuesText, valuesTold } from "~/domain/app-catalogue";

import type { Injection } from "~/domain/app-catalogue";
import type { CatalogueKind, CatalogueLesson, CatalogueServer } from "#shared/app-catalogue";

interface Props {
  injections: Injection[];
  kind: CatalogueKind;
  memories?: CatalogueLesson[];
  // How an MCP item connects, as the agency read it off its newest version; null where it could not be read, and left
  // out where nothing was read for it, as of an item not yet kept.
  server?: CatalogueServer | null;
  // The secret a remote MCP item reads that the reader's own secret space does not hold.
  missingSecret?: string | null;
}

const props = withDefaults(defineProps<Props>(), { memories: () => [], server: undefined, missingSecret: null });
const { t } = useI18n();
const untold = computed(() => untoldLessons(props.injections, props.memories));

const AUTH_WORDS: Readonly<Record<"none" | "bearer" | "header", string>> = {
  none: "app_catalogue.label.auth_none",
  bearer: "app_catalogue.label.auth_bearer",
  header: "app_catalogue.label.auth_header"
};

const connectionRows = computed(() => {
  const held = props.server;

  if (held === null || held === undefined) return [];
  if (held.transport === "local") {
    return [
      { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_local") },
      { label: t("app_catalogue.label.command"), value: held.command.join(" "), mono: true }
    ];
  }

  return [
    { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_remote") },
    { label: t("app_catalogue.label.address"), value: held.url, mono: true },
    { label: t("app_catalogue.label.auth"), value: t(AUTH_WORDS[held.auth], { header: held.header ?? "" }) },
    ...(held.secret === null ? [] : [{ label: t("app_catalogue.label.secret"), value: held.secret, mono: true }])
  ];
});
</script>
