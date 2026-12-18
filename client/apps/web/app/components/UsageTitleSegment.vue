<template>
  <!-- One pinned thing as the title bar says it (docs/web.md, 「Usage in the title bar」): a login or a provider by its
       name and what it has left, a usage source by its name and its first meters. The name is the caller's, which
       knows how the console calls a provider. -->
  <span class="flex items-center gap-x-1.5" data-usage-pinned>
    <span class="max-w-32 truncate text-sm text-muted">{{ props.name }}</span>

    <template v-if="props.item.group !== null">
      <template v-if="props.item.group.name !== null">
        <span class="text-muted">·</span>
        <span class="max-w-32 truncate text-sm text-muted">{{ loginText($t, props.item.group.name, props.item.group.loginNumber, false) }}</span>
      </template>
      <span class="text-muted">·</span>
      <template v-if="props.item.group.windows.length > 0">
        <template v-for="(window, index) in props.item.group.windows" :key="window.name">
          <span v-if="index > 0" class="text-muted">·</span>
          <span :class="toneClass(shareTone(liveWindow(window, props.now)))">
            <span class="text-sm text-muted">{{ windowLabel($t, window) }}</span> {{ shareText(liveWindow(window, props.now)) }}
          </span>
        </template>
      </template>
      <span v-else-if="props.item.group.balance !== null" class="text-muted">
        <span class="text-sm text-muted">{{ $t("usage.label.balance") }}</span> {{ moneyText(props.item.group.balance) }}
      </span>
      <span v-else class="text-muted"><span class="text-sm text-muted">{{ $t("usage.title.remaining") }}</span> —</span>
    </template>

    <template v-else>
      <span class="text-muted">·</span>
      <span v-if="!props.item.source.enabled" class="text-sm text-muted">{{ $t("usage.status.source_off") }}</span>
      <span v-else-if="props.item.source.meters.length === 0" class="text-sm text-muted">{{ $t("usage.status.source_unread") }}</span>
      <template v-else>
        <template v-for="(meter, index) in props.item.source.meters.slice(0, 2)" :key="meter.name">
          <span v-if="index > 0" class="text-muted">·</span>
          <span :class="toneClass(sourceMeterTone(meter))">
            <span class="text-sm text-muted">{{ meter.name }}</span> {{ sourceMeterFigure($t, meter) }}
          </span>
        </template>
      </template>
    </template>
  </span>
</template>

<script setup lang="ts">
import { liveWindow, moneyText, shareText, shareTone, toneClass, windowLabel } from "~/domain/usage";
import { sourceMeterFigure, sourceMeterTone } from "~/domain/usage-sources";

import { loginText } from "#shared/claude-logins";
import type { PinnedItem } from "~/domain/usage-pins";

const props = defineProps<{
  item: PinnedItem;
  // How the console calls what it stands for: a provider under its name for it, a source under the one it was given.
  name: string;
  // The second the lengths are counted from.
  now: number;
}>();
</script>
