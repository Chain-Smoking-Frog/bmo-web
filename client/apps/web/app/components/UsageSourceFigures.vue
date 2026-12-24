<template>
  <!-- One usage source of the reader's own (docs/web.md, 「Usage in the title bar」): its name with its menu, then
       each meter its last reading stated as what is left with a bar where it states a limit, what was used of it,
       and when it resets. A source switched off, never read yet or whose last read failed says so under its name;
       a failed read keeps the last figures standing. -->
  <div class="flex flex-col gap-1">
    <div class="flex min-w-0 items-center justify-between gap-2">
      <p class="min-w-0 truncate text-sm font-medium text-muted">{{ props.source.name }}</p>
      <div class="flex shrink-0 items-center gap-1">
      <UsagePinButton :name="props.source.name" :pinned="pins.includes(sourcePin(props.source))" @toggle="toggle(sourcePin(props.source))" />
      <UDropdownMenu :items="menu" :content="{ align: 'end' }">
        <UTooltip :text="$t('common.aria.menu_of', { name: props.source.name })">
          <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: props.source.name })" />
        </UTooltip>
      </UDropdownMenu>
      </div>
    </div>

    <p v-if="statusText !== ''" class="text-sm" :class="failed ? 'text-error' : 'text-muted'">{{ statusText }}</p>

    <dl v-if="props.source.meters.length > 0" class="flex flex-col gap-2 text-sm" :class="{ 'opacity-60': !props.source.enabled }">
      <div v-for="meter in props.source.meters" :key="meter.name" class="flex flex-col gap-1">
        <div class="flex min-w-0 items-baseline justify-between gap-2">
          <dt class="min-w-0 truncate text-muted">{{ meter.name }}</dt>
          <dd class="shrink-0 tabular-nums whitespace-nowrap" :class="figureClass(sourceMeterTone(meter))">{{ headText(meter) }}</dd>
        </div>
        <UProgress v-if="sourceMeterPercent(meter) !== null" :model-value="sourceMeterPercent(meter)" :max="100" size="sm" :color="barColor(sourceMeterTone(meter))" aria-hidden="true" />
        <dd v-if="meter.limit !== null || meter.resetsAt !== null" class="flex min-w-0 items-baseline justify-between gap-2 text-muted tabular-nums">
          <span class="min-w-0 truncate tabular-nums">{{ meter.limit === null ? "" : $t("usage.label.source_used_of", { used: amountText(meter.used), limit: amountWithUnit(meter.limit, meter.unit) }) }}</span>
          <HintTip v-if="meter.resetsAt !== null" as="span" :text="resetClock($t, meterWindow(meter))" class="shrink-0 tabular-nums whitespace-nowrap">
            {{ resetText($t, meterWindow(meter), props.now) }}<template v-if="resetDay($t, meterWindow(meter), props.now) !== ''"> · {{ resetDay($t, meterWindow(meter), props.now) }}</template>
          </HintTip>
        </dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { elapsedText } from "bmo-ui/app/domain/time";

import { resetClock, resetDay, resetText, toneClass } from "~/domain/usage";
import { sourcePin } from "~/domain/usage-pins";
import { useUsagePins } from "~/domain/usage-pins-read";
import { amountText, amountWithUnit, meterWindow, sourceMeterPercent, sourceMeterTone } from "~/domain/usage-sources";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { UsageTone } from "~/domain/usage";
import type { UsageSource, UsageSourceMeter } from "#shared/types";

const props = defineProps<{
  source: UsageSource;
  // The second the lengths are counted from.
  now: number;
}>();
const emit = defineEmits<{ edit: []; remove: [] }>();

const { t } = useI18n();
const { pins, toggle } = useUsagePins();

const failed = computed(() => props.source.enabled && props.source.failure !== null);

// Off first, since a source switched off is not read; then a failed read with how long ago; then one never read.
const statusText = computed(() => {
  if (!props.source.enabled) return t("usage.status.source_off");
  if (props.source.failure !== null && props.source.failedAt !== null) {
    return t("usage.status.source_failed", { ago: elapsedText(t, Math.max(0, props.now - props.source.failedAt / 1000)) });
  }

  return props.source.readAt === null ? t("usage.status.source_unread") : "";
});

const menu = computed<DropdownMenuItem[]>(() => [
  { label: t("common.action.edit"), icon: "i-material-symbols-edit", onSelect: () => emit("edit") },
  { label: t("common.action.delete"), icon: "i-material-symbols-delete", color: "error", onSelect: () => emit("remove") }
]);

// What is left where the meter states it, and what was used where it states nothing left.
function headText(meter: UsageSourceMeter): string {
  return meter.remaining === null
    ? t("usage.label.source_used", { amount: amountWithUnit(meter.used, meter.unit) })
    : t("usage.label.source_left", { amount: amountWithUnit(meter.remaining, meter.unit) });
}

// As the accounts' figures read: the body's colour while quiet, the share's own once it is worth a look.
function figureClass(tone: UsageTone): string {
  return tone === "muted" ? "text-default" : toneClass(tone);
}

function barColor(tone: UsageTone): "primary" | "warning" | "error" {
  return tone === "muted" ? "primary" : tone;
}
</script>
