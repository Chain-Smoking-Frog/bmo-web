<template>
  <article class="rounded-md border p-3" :class="report.kind === 'final' ? 'border-success/30 bg-success/5' : 'border-default bg-elevated/40'" data-report :data-report-kind="report.kind">
    <p class="flex flex-wrap items-center gap-x-2 text-sm">
      <span class="font-medium" :class="report.kind === 'final' ? 'text-success' : 'text-highlighted'">{{ receivedWord($t, REPORT_KIND_LABELS, report.kind) }}</span>
      <span class="text-muted tabular-nums">{{ formatStamp(report.at) }}</span>
      <span v-if="report.actor !== ''" class="break-all text-muted">{{ report.actor }}</span>
    </p>
    <TranslatedText :text="report.body" class="mt-1" />
  </article>
</template>

<script setup lang="ts">
import { formatStamp } from "bmo-ui/app/domain/time";
import { receivedWord } from "~/domain/received-word";
import { REPORT_KIND_LABELS } from "~/domain/todos";
import type { TodoReport } from "#shared/types";

defineProps<{ report: TodoReport }>();
</script>
