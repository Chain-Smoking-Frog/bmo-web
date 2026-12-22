<template>
  <!-- The supervisors a supervisor shares its memories with, as a block of its settings form (docs/web.md, 「Agent
       management screen」, the supervisors tab): partners chosen among its owner's other supervisors. It stands nowhere
       while there is none to choose and none chosen. The choice waits for the form's one save. -->
  <section v-if="failed || items.length > 0" class="flex min-w-0 flex-col gap-3" data-share-fields>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.memory_share") }}</h3>
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.memory_share_read_failed") }}</p>
    <template v-else>
      <UFormField :label="$t('agents.label.memory_share_with')" name="with" :error="refusal ?? undefined">
        <ChoiceSelect v-model="chosen" :items="items" value-key="value" multiple class="w-full" :placeholder="$t('agents.placeholder.memory_share_none')" :disabled="busy" :aria-label="$t('agents.label.memory_share_with')" />
      </UFormField>
      <p class="whitespace-pre-line text-sm text-muted">{{ $t("agents.message.memory_share_help") }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";

import type { SupervisorMemorySharesView } from "#shared/agency";
import type { SupervisorView } from "#shared/axes";

// `owner` is the account the supervisor is filed under, whose other supervisors alone are offered.
const props = defineProps<{ name: string; owner: number | null }>();

const { t } = useI18n();

const held = ref<SupervisorMemorySharesView | null>(null);
const candidates = ref<SupervisorView[]>([]);
const draft = ref<string[] | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<string | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/memory-shares`);

// The save replaces the whole list, so a partner already chosen stands among the choices even where it is no candidate.
const items = computed(() => {
  if (held.value === null) return [];

  const labels = new Map(candidates.value.map((one) => [one.name, one.label]));

  for (const partner of held.value.with) {
    if (!labels.has(partner)) labels.set(partner, held.value.reads.find((one) => one.name === partner)?.label ?? partner);
  }

  return Array.from(labels, ([value, label]) => ({ value, label }));
});

// Kept in one order, so choosing the same partners again is no change.
const chosen = computed<string[]>({
  get: () => draft.value ?? [],
  set: (names) => {
    draft.value = [...names].sort();
  }
});

function draftOf(view: SupervisorMemorySharesView): string[] {
  return [...view.with].sort();
}

async function read(): Promise<void> {
  try {
    const [view, supervisors] = await Promise.all([$fetch<SupervisorMemorySharesView>(address.value), $fetch<SupervisorView[]>("/api/supervisors")]);

    candidates.value = supervisors.filter((one) => one.name !== props.name && one.ownerAccount === props.owner);
    held.value = view;
    draft.value = draftOf(view);
    failed.value = false;
  } catch {
    failed.value = true;
  }
}

const changes = useOpenedWith(() => draft.value, { ready: () => draft.value !== null });

async function save(): Promise<boolean> {
  if (draft.value === null) return true;

  busy.value = true;
  refusal.value = null;

  try {
    const view = await $fetch<SupervisorMemorySharesView>(address.value, { method: "PUT", body: { with: draft.value } });

    held.value = view;
    draft.value = draftOf(view);

    return true;
  } catch (failure) {
    refusal.value = refusalOf(t, failure).text;

    return false;
  } finally {
    busy.value = false;
  }
}

useFormPart({
  dirty: changes,
  save,
  discard: () => {
    draft.value = held.value === null ? null : draftOf(held.value);
    refusal.value = null;
  }
});

onMounted(() => void read());
</script>
