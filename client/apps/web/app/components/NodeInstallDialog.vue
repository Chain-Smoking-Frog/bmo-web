<template>
  <!-- A node added to the reader's own account by one install line (docs/web.md, 「Settings」, the machine section;
       docs/accounts.md, 「A node added by an install code」): opened, it asks the console for a fresh install, shows
       its Linux and Windows lines, each with its copy, and reads the install every few seconds until its machine is
       set as the reader's node. The lines carry the install's code alone; the credential stays on the server. -->
  <UModal v-model:open="open" :title="$t('machines.title.add_node')" :ui="{ content: 'sm:max-w-2xl' }">
    <template #close="{ ui }">
      <ShellClose :class="ui.close()" @close="open = false" />
    </template>

    <template #body>
      <div v-if="failure !== ''" class="flex flex-col gap-3">
        <p role="alert" class="text-sm text-error" data-node-install-failure>{{ failure }}</p>
      </div>
      <div v-else-if="install === null" class="flex flex-col gap-4" :aria-label="$t('machines.status.install_making')" aria-busy="true" data-node-install-loading>
        <p class="whitespace-pre-line text-sm text-toned">{{ $t("machines.message.add_node") }}</p>
        <section v-for="key in ['linux', 'windows']" :key="key" class="flex flex-col gap-2">
          <div class="flex h-8 items-center justify-between gap-2">
            <USkeleton class="h-4 w-24" />
            <USkeleton class="h-6 w-16" />
          </div>
          <USkeleton class="h-14 w-full rounded-md" />
        </section>
      </div>
      <div v-else class="flex flex-col gap-4">
        <p class="whitespace-pre-line text-sm text-toned">{{ $t("machines.message.add_node") }}</p>
        <section v-for="line in lines" :key="line.key" class="flex flex-col gap-2" :data-node-install-line="line.key">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-medium text-highlighted">{{ line.label }}</h3>
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              :icon="copied === line.key ? 'i-material-symbols-check' : 'i-material-symbols-content-copy-outline'"
              :label="copied === line.key ? $t('common.status.copied') : $t('common.action.copy')"
              :data-node-install-copy="line.key"
              @click="void copy(line.key, line.text)"
            />
          </div>
          <p class="rounded-md bg-elevated p-2 font-mono text-sm [overflow-wrap:anywhere]" :data-node-install-text="line.key">{{ line.text }}</p>
        </section>
        <p v-if="copyFailure" role="alert" class="text-sm text-error">{{ $t("common.error.copy_failed") }}</p>
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <UBadge :color="stageBadge.color" variant="subtle" size="sm" :label="$t(stageBadge.label)" :data-node-install-stage="stage" />
          <span v-if="stage === 'waiting'" class="text-muted tabular-nums">{{ remainingText(t, toUnixSeconds(install.closesAt), now) }}</span>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end">
        <UButton :label="$t('common.action.close')" color="neutral" variant="ghost" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { remainingText, toUnixSeconds, useNowSeconds } from "bmo-ui/app/domain/time";

import { copyText } from "~/domain/copy";

import type { NodeInstall } from "@web/server-client";

// The install as the console's server answers a poll of it.
interface InstallView {
  agent: string;
  closesAt: number;
  stage: "waiting" | "settled" | "closed";
}

const emit = defineEmits<{ settled: [] }>();
const open = defineModel<boolean>("open", { default: false });

const { t } = useI18n();
const { now } = useNowSeconds();

// How often the install is read while its machine has not been set as the reader's node.
const POLL_MS = 5_000;
// How long a copy mark stands as a check once its line is copied.
const COPIED_MS = 1_500;

const install = ref<NodeInstall | null>(null);
const stage = ref<InstallView["stage"]>("waiting");
const failure = ref("");
const copied = ref<string | null>(null);
const copyFailure = ref(false);
let pollTimer: ReturnType<typeof setTimeout> | undefined;

const lines = computed(() =>
  install.value === null
    ? []
    : [
        { key: "linux", label: t("machines.label.install_linux"), text: install.value.install.linux },
        { key: "windows", label: t("machines.label.install_windows"), text: install.value.install.windows }
      ]
);

const stageBadge = computed(() => {
  if (stage.value === "settled") return { color: "success" as const, label: "machines.status.install_settled" };
  if (stage.value === "closed") return { color: "neutral" as const, label: "common.label.expired" };

  return { color: "warning" as const, label: "machines.status.waiting" };
});

// A fresh install each time the dialog opens; what the last one showed stays until then, so a closing dialog keeps
// its lines while it slides away.
watch(open, (standing) => {
  clearTimeout(pollTimer);
  if (standing) void make();
});

async function make(): Promise<void> {
  install.value = null;
  stage.value = "waiting";
  failure.value = "";
  copyFailure.value = false;
  try {
    install.value = await $fetch<NodeInstall>("/api/me/machine/installs", { method: "POST" });
    pollTimer = setTimeout(() => void poll(), POLL_MS);
  } catch (error) {
    failure.value = failureText(error, t("machines.error.install_failed"));
  }
}

async function poll(): Promise<void> {
  const made = install.value;

  if (!open.value || made === null) return;

  try {
    const view = await $fetch<InstallView>(`/api/me/machine/installs/${encodeURIComponent(made.agent)}`);

    if (install.value !== made) return;
    stage.value = view.stage;
    if (view.stage === "settled") {
      emit("settled");

      return;
    }
    if (view.stage === "closed") return;
  } catch {
    // A poll that could not be read is tried again on the next beat.
  }
  if (open.value) pollTimer = setTimeout(() => void poll(), POLL_MS);
}

async function copy(key: string, text: string): Promise<void> {
  copyFailure.value = false;
  if (!(await copyText(text))) {
    copyFailure.value = true;

    return;
  }

  copied.value = key;
  setTimeout(() => {
    if (copied.value === key) copied.value = null;
  }, COPIED_MS);
}

onBeforeUnmount(() => clearTimeout(pollTimer));
</script>
