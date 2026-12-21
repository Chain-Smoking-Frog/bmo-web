<template>
  <!-- The reader's automatic rest hours at each provider (docs/web.md, 「Settings」, the own-agents section): the
       provider's own hours until the reader writes a list of their own, which every change saves whole. -->
  <section class="flex min-w-0 flex-col" :aria-label="$t('own_agents.title.rest_hours')" data-own-rest-hours>
    <div class="flex h-12 shrink-0 items-center px-4">
      <h2 class="text-sm font-medium text-highlighted">{{ $t("own_agents.title.rest_hours") }}</h2>
    </div>

    <ContentSkeleton v-if="providers === null && failure === ''" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('own_agents.status.rest_loading')">
      <div class="flex flex-col gap-1 px-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonLine width="w-1/2" />
      </div>
    </ContentSkeleton>

    <div v-else-if="providers === null" class="flex flex-col items-end gap-3 px-4">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" @click="void read()" />
    </div>

    <ul v-else class="flex min-w-0 flex-col divide-y divide-default">
      <li v-for="provider in providers" :key="provider.name" class="flex min-w-0 flex-col gap-2 px-4 py-3" :data-rest-provider="provider.name">
        <div class="flex min-w-0 items-center gap-2">
          <span class="min-w-0 break-words text-sm font-medium text-highlighted">{{ provider.label }}</span>
          <span v-if="!provider.own" class="shrink-0 text-sm text-muted" data-rest-default>{{ $t("own_agents.label.rest_default") }}</span>
          <div class="ms-auto flex shrink-0 items-center gap-1">
            <UButton v-if="provider.own" size="sm" color="neutral" variant="ghost" :label="$t('own_agents.action.rest_back')" :loading="busy === provider.name" :disabled="busy !== ''" data-rest-back @click="void back(provider)" />
            <IconButton size="sm" icon="i-material-symbols-add" :label="$t('own_agents.aria.rest_add', { provider: provider.label })" :disabled="busy !== ''" data-peak-add @click="add(provider)" />
          </div>
        </div>
        <RestWindowList :windows="provider.windows" :remove="(at: number) => remove(provider, at)" :disabled="busy !== ''" @edit="(at: number) => edit(provider, at)" />
        <p v-if="refused?.provider === provider.name" role="alert" class="break-words text-sm text-error">{{ refused.text }}</p>
      </li>
    </ul>

    <PeakHoursDialog ref="dialog" :provider-label="target?.label ?? ''" :save="save" />
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { peakHoursForm } from "~/domain/peak-hours";

import type { PeakHoursAsk } from "#shared/axes";
import type { RestHoursView, RestWindowView } from "#shared/rest-hours";

const { t } = useI18n();

const providers = ref<RestHoursView[] | null>(null);
const failure = ref("");
// The provider whose return to the default is on its way, and the one whose return was refused.
const busy = ref("");
const refused = ref<{ provider: string; text: string } | null>(null);
// The provider the dialog writes to.
const target = ref<RestHoursView | null>(null);
const dialog = ref<{ openAdd: () => void; openEdit: (at: number, window: PeakHoursAsk) => void } | null>(null);

async function read(): Promise<void> {
  failure.value = "";
  try {
    providers.value = await $fetch<RestHoursView[]>("/api/account/rest-hours");
  } catch (error) {
    failure.value = failureText(error, t("own_agents.error.rest_read_failed"));
  }
}

onMounted(() => void read());

const pathOf = (provider: RestHoursView): string => `/api/account/rest-hours/${encodeURIComponent(provider.name)}`;

// The provider as the agency answered a write, and the agents' resting marks read again after it.
function took(answered: RestHoursView): void {
  providers.value = providers.value?.map((one) => (one.name === answered.name ? answered : one)) ?? null;
  refused.value = null;
  void refreshNuxtData("peak-rest");
}

async function write(provider: RestHoursView, windows: PeakHoursAsk[]): Promise<void> {
  took(await $fetch<RestHoursView>(pathOf(provider), { method: "PUT", body: { windows } }));
}

// A provider's list as it is written: the fields a window is made of alone.
const listOf = (windows: RestWindowView[]): PeakHoursAsk[] => windows.map(peakHoursForm);

function add(provider: RestHoursView): void {
  target.value = provider;
  dialog.value?.openAdd();
}

function edit(provider: RestHoursView, at: number): void {
  target.value = provider;
  dialog.value?.openEdit(at, provider.windows[at]!);
}

async function save(form: PeakHoursAsk, at: number | null): Promise<void> {
  const held = listOf(target.value!.windows);

  await write(target.value!, at === null ? [...held, form] : held.map((one, index) => (index === at ? form : one)));
}

async function remove(provider: RestHoursView, at: number): Promise<void> {
  await write(provider, listOf(provider.windows).filter((_, index) => index !== at));
}

async function back(provider: RestHoursView): Promise<void> {
  busy.value = provider.name;
  refused.value = null;
  try {
    took(await $fetch<RestHoursView>(pathOf(provider), { method: "DELETE" }));
  } catch (error) {
    refused.value = { provider: provider.name, text: failureText(error, t("common.error.save_failed")) };
  } finally {
    busy.value = "";
  }
}
</script>
