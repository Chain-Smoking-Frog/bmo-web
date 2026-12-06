<template>
  <!-- A member's usage mark on the title bar (docs/web.md, 「Usage in the title bar」): the accounts' figures are the
       administrator's, so a member's mark stands for their own usage sources alone, an icon in the loudest tone any
       of them reads in, and opens them. -->
  <UPopover :content="{ align: 'end' }" :ui="{ content: 'w-96 max-w-[calc(100vw-1rem)] flex flex-col gap-3 p-3' }">
    <UTooltip :text="$t('usage.title.remaining')">
      <UButton color="neutral" variant="ghost" square class="shrink-0" :aria-label="$t('usage.title.remaining')" data-usage-sources-mark>
        <UIcon name="i-material-symbols-speed" class="size-5 shrink-0" :class="toneClass(sourcesLoudest(sources))" />
      </UButton>
    </UTooltip>

    <template #content>
      <UsageSourcesSection />
    </template>
  </UPopover>
</template>

<script setup lang="ts">
import { toneClass } from "~/domain/usage";
import { sourcesLoudest } from "~/domain/usage-sources";
import { useUsageSourcesRead } from "~/domain/usage-sources-read";

const { sources } = useUsageSourcesRead();
</script>
