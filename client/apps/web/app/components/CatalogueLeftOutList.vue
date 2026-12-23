<template>
  <!-- What a plugin's bundle holds that is neither installed nor run (docs/web.md, 「App catalogue」), a hook warned of
       since the plugin may behave differently without it. -->
  <div class="flex min-w-0 flex-col gap-1 text-sm" data-catalogue-left-out>
    <p v-if="props.leftOut.some((one) => one.kind === 'hook')" class="whitespace-pre-line break-keep text-warning" data-catalogue-hook-warning>{{ $t("app_catalogue.message.hook_warning") }}</p>
    <ul class="flex min-w-0 flex-col gap-1">
      <li v-for="one in props.leftOut" :key="`${one.kind}:${one.path}:${one.name}`" class="min-w-0 break-all">{{ leftOutLine(t, one) }}</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { leftOutLine } from "~/domain/app-catalogue";

import type { CatalogueLeftOut } from "#shared/app-catalogue";

const props = defineProps<{ leftOut: readonly CatalogueLeftOut[] }>();
const { t } = useI18n();
</script>
