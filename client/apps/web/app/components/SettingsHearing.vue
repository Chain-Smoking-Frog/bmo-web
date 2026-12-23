<template>
  <!-- The hearing corrections (docs/web.md, 「Settings」, the hearing section): each word the transcriber mishears with
       what was said instead and how many hearings the row has corrected, deleted once asked; the add at the group's
       head writes one. -->
  <div class="flex flex-col gap-6" data-hearing>
    <ContentSkeleton v-if="rows === null && failure === ''" :rows="2" listClass="flex flex-col divide-y divide-default" :label="$t('hearing.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/4" />
        </div>
        <SkeletonBar class="h-8 w-8 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <FailedRead v-else-if="rows === null" :message="failure" :reading="reading" @retry="void read()" />

    <template v-else>
      <SettingsGroup>
        <template #aside>
          <IconButton size="sm" icon="i-material-symbols-add" :label="$t('hearing.action.add')" data-hearing-add @click="add" />
        </template>

        <EmptyState v-if="rows.length === 0" class="py-3" data-hearing-none :text="$t('hearing.message.none')" />

        <SettingsList v-if="rows.length > 0" :rows="rows" :columns="columns" :row-key="(one: HearingCorrection) => one.heard" :fields="fields" :empty="$t('hearing.message.none')" :loading-label="$t('hearing.status.loading')">
          <template #title="{ row }">
            <span class="flex min-w-0 flex-wrap items-center gap-x-2" data-hearing-row>
              <span class="min-w-0 break-words [overflow-wrap:anywhere]" data-hearing-heard>{{ row.heard }}</span>
              <UIcon name="i-material-symbols-arrow-forward" class="size-4 shrink-0 text-muted" />
              <span class="min-w-0 break-words [overflow-wrap:anywhere]" data-hearing-meant>{{ row.meant }}</span>
            </span>
          </template>
          <template #sub="{ row }"><span class="tabular-nums" data-hearing-hits>{{ $t("hearing.label.hits", { count: row.hitCount.toLocaleString(locale) }) }}</span></template>
          <template #heard-cell="{ row }"><span data-hearing-row><span data-hearing-heard>{{ row.original.heard }}</span></span></template>
          <template #meant-cell="{ row }"><span data-hearing-meant>{{ row.original.meant }}</span></template>
          <template #hits-cell="{ row }"><span class="tabular-nums" data-hearing-hits>{{ $t("hearing.label.hits", { count: row.original.hitCount.toLocaleString(locale) }) }}</span></template>
          <template #actions="{ row }">
            <IconButton size="sm" icon="i-material-symbols-delete-outline" color="error" :label="$t('common.action.delete')" :loading="dropping === row.heard" :disabled="dropping !== ''" data-hearing-delete @click="void remove(row)" />
          </template>
        </SettingsList>
      </SettingsGroup>

      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-hearing-failure>{{ failure }}</p>
    </template>

    <SettingsDialog v-model:open="adding" :title="$t('hearing.action.add')" :dirty="changes">
      <UForm id="hearing-form" :state="form" class="flex flex-col gap-4" autocomplete="off" @submit="void submit()">
        <UFormField :label="$t('hearing.label.heard')" name="heard" required>
          <UInput v-model="form.heard" class="w-full" :maxlength="MOST" autocomplete="off" data-hearing-input="heard" />
        </UFormField>

        <UFormField :label="$t('hearing.label.meant')" name="meant" required :error="same ? $t('hearing.error.same') : undefined">
          <UInput v-model="form.meant" class="w-full" :maxlength="MOST" autocomplete="off" data-hearing-input="meant" />
        </UFormField>

        <UAlert v-if="refusal !== ''" color="error" variant="subtle" :description="refusal" data-hearing-refusal />
      </UForm>

      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="hearing-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !ready" data-hearing-save />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { useConfirm } from "~/domain/confirm";

import type { HearingCorrection } from "#shared/types";

// The most characters the voice engine keeps on either side of a correction.
const MOST = 64;

const { t, locale } = useI18n();
const confirm = useConfirm();

const rows = ref<HearingCorrection[] | null>(null);
const failure = ref("");
const reading = ref(false);
// The misheard words of the row being deleted.
const dropping = ref("");

const adding = ref(false);
const form = reactive({ heard: "", meant: "" });
const busy = ref(false);
const refusal = ref("");
const changes = useOpenedWith(() => ({ ...form }), { open: adding, ready: computed(() => true) });

// The words as the engine keeps them: parted by single spaces.
const words = (side: string): string => side.trim().replace(/\s+/g, " ");
const same = computed(() => words(form.heard) !== "" && words(form.heard) === words(form.meant));
const ready = computed(() => words(form.heard) !== "" && words(form.meant) !== "" && !same.value);

async function read(): Promise<void> {
  reading.value = true;

  try {
    rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections");
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("hearing.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

function add(): void {
  Object.assign(form, { heard: "", meant: "" });
  refusal.value = "";
  adding.value = true;
}

async function submit(): Promise<void> {
  if (!ready.value || busy.value) return;

  busy.value = true;
  refusal.value = "";

  try {
    rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections", { method: "PUT", body: { heard: words(form.heard), meant: words(form.meant) } });
    adding.value = false;
  } catch (error) {
    refusal.value = failureText(error, t("hearing.error.save_failed"));
  } finally {
    busy.value = false;
  }
}

async function remove(row: HearingCorrection): Promise<void> {
  const asked = {
    title: t("hearing.message.delete_confirm"),
    item: `${row.heard} → ${row.meant}`,
    effect: t("hearing.message.delete_effect"),
    confirm: t("common.action.delete")
  };

  if (!(await confirm(asked))) return;

  dropping.value = row.heard;
  failure.value = "";

  try {
    rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections", { method: "DELETE", query: { heard: row.heard } });
  } catch (error) {
    failure.value = failureText(error, t("hearing.error.delete_failed"));
  } finally {
    dropping.value = "";
  }
}

onMounted(() => void read());

const columns = computed<SettingsColumn<HearingCorrection>[]>(() => [
  { id: "heard", header: t("hearing.label.heard"), ceiling: 220 },
  { id: "meant", header: t("hearing.label.meant"), ceiling: 220 },
  { id: "hits", header: t("settings.label.col_hits") }
]);
const fields = (row: HearingCorrection): SearchField[] => [row.heard, row.meant].map((text) => ({ label: "", text, shown: true }));
</script>
