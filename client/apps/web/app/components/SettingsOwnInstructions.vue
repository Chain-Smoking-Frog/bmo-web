<template>
  <!-- The instructions the reader's agents are given (docs/web.md, 「Settings」, the own-agents section): the
       organisation's, read only, then the reader's own for every agent, changed in a form. The one to each agent stands
       in that agent's own settings on the agents tab. -->
  <div class="flex flex-col gap-4" data-own-instructions-tab>
    <SettingsGroup :title="$t('own_agents.title.organisation_instructions')" data-own-org-instructions>
      <FailedRead v-if="instructions === null && failure !== ''" class="py-3" :message="failure" :reading="reading" @retry="void read()" />
      <ContentSkeleton v-else-if="instructions === null" :rows="1" list-class="flex flex-col" :label="$t('own_agents.status.loading')">
        <div class="flex items-center py-3"><SkeletonLine width="w-1/2" /></div>
      </ContentSkeleton>
      <EmptyState v-else-if="instructions.organisation.length === 0" :text="$t('own_agents.label.organisation_none')" />
      <template v-else>
        <SettingsRow v-for="(one, index) in instructions.organisation" :key="index" :label="decidedLine(t, one.by) ?? $t('org_agents.label.decided_unit')">
          <template #description>
            <span class="line-clamp-4 whitespace-pre-wrap text-sm text-default wrap-anywhere">{{ one.text }}</span>
          </template>
        </SettingsRow>
        <p class="py-2 text-sm text-muted">{{ $t("own_agents.label.organisation_first") }}</p>
      </template>
    </SettingsGroup>

    <SettingsGroup v-if="instructions !== null" :title="$t('own_agents.title.instructions')" data-own-instructions>
      <p v-if="decided !== null" class="py-2 text-sm text-muted" data-own-instructions-decided>{{ decided }}</p>
      <SettingsRow :label="$t('own_agents.label.all_agents')" data-own-instruction="all">
        <template #description>
          <span class="line-clamp-3 whitespace-pre-wrap text-sm wrap-anywhere" :class="instructions.all === null ? 'text-muted' : 'text-default'">{{ instructions.all ?? $t("org_agents.label.instructions_none") }}</span>
        </template>
        <UButton color="neutral" variant="outline" :label="$t('account.action.change')" :disabled="!instructions.allowed.allowed || saving" data-own-instruction-change @click="open" />
      </SettingsRow>
    </SettingsGroup>

    <!-- Every agent's instruction, typed as one text; an empty text leaves none. -->
    <SettingsDialog v-model:open="editing" :title="$t('own_agents.label.all_agents')" :description="$t('own_agents.label.instructions_note')" :dirty="changed">
      <form id="own-instruction-form" class="flex flex-col gap-2" @submit.prevent="void save()">
        <UTextarea v-model="draft" class="w-full" :rows="8" autoresize :maxlength="instructions?.mostCharacters || undefined" :aria-label="$t('own_agents.label.all_agents')" data-own-instruction-text />
        <p class="text-end text-xs text-muted tabular-nums">{{ $t("own_agents.label.characters", { count: draft.length, most: instructions?.mostCharacters ?? 0 }) }}</p>
        <p v-if="saveFailure !== ''" role="alert" class="break-words text-sm text-error">{{ saveFailure }}</p>
      </form>
      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="saving" @click="close()" />
        <UButton type="submit" form="own-instruction-form" :label="$t('common.action.save')" :loading="saving" :disabled="saving || !changed" data-own-instruction-save />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";

import type { OwnInstructionsView } from "#shared/own-agents";

const { t } = useI18n();

const instructions = ref<OwnInstructionsView | null>(null);
const failure = ref("");
const reading = ref(false);
const editing = ref(false);
const draft = ref("");
const saveFailure = ref("");
const saving = ref(false);

const decided = computed(() =>
  instructions.value === null || instructions.value.allowed.allowed ? null : t("own_agents.label.instructions_decided", { decided: decidedLine(t, instructions.value.allowed.decided) ?? "" })
);
const changed = computed(() => draft.value.trim() !== (instructions.value?.all ?? "").trim());

async function read(): Promise<void> {
  reading.value = true;
  try {
    instructions.value = await $fetch<OwnInstructionsView>("/api/account/own-instructions");
    failure.value = "";
  } catch (error) {
    instructions.value = null;
    failure.value = failureText(error, t("own_agents.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

function open(): void {
  draft.value = instructions.value?.all ?? "";
  saveFailure.value = "";
  editing.value = true;
}

// The instructions written whole, every agent's replaced.
async function save(): Promise<void> {
  const held = instructions.value;

  if (held === null) return;

  const text = draft.value.trim();

  saving.value = true;
  saveFailure.value = "";
  try {
    instructions.value = await $fetch<OwnInstructionsView>("/api/account/own-instructions", { method: "PUT", body: { all: text === "" ? null : text, agents: held.agents } });
    editing.value = false;
  } catch (error) {
    saveFailure.value = failureText(error, t("own_agents.error.read_failed"));
  } finally {
    saving.value = false;
  }
}

onMounted(() => void read());
</script>
