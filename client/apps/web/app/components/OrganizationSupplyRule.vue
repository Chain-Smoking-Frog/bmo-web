<template>
  <!-- A unit's supply policy (docs/web.md, 「System and organisation」, the policies page): of the unit chosen in the tree,
       the company where none is — its policy or what it follows and the monthly cap on organisation credits — for a
       reader holding its policy and credits, written in a dialog and taken away to follow above again. -->
  <div class="flex flex-col gap-4" data-supply-rule>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="4" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-6 w-20 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>

    <template v-else-if="view.wallet !== null">
      <SettingsGroup :title="$t('supply.title.policy')">
        <template #aside>
          <UButton v-if="view.inherits" size="sm" color="neutral" variant="outline" :label="$t('supply.action.policy_set')" :disabled="busy" @click="editing = true" />
          <template v-else>
            <IconButton size="sm" icon="i-material-symbols-edit" :label="$t('common.action.edit')" :disabled="busy" @click="editing = true" />
            <IconButton size="sm" icon="i-material-symbols-delete-outline" color="error" :label="$t('supply.action.policy_delete')" :disabled="busy" @click="removePolicy" />
          </template>
        </template>

        <SettingsRow :label="$t('supply.label.policy')" :description="view.inherits ? forceLine : ''" :data-supply-policy="view.inherits ? 'inherits' : 'own'">
          <span class="text-sm" :class="view.inherits ? 'text-muted' : 'text-highlighted'">{{ view.inherits ? fromLine : allowedLine }}</span>
        </SettingsRow>
        <SettingsRow :label="$t('supply.label.member_credit_cap')" :description="view.inherits ? $t('supply.label.cap_follows') : ''" data-supply-cap>
          <span class="text-sm tabular-nums text-highlighted">{{ view.policy?.memberCreditCredits === null || view.policy?.memberCreditCredits === undefined ? $t('supply.label.cap_none') : creditsText(t, view.policy.memberCreditCredits) }}</span>
        </SettingsRow>
      </SettingsGroup>


      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>
    </template>

    <SupplyPolicyDialog v-model:open="editing" :title="$t('supply.title.policy_set')" :draft="draft" :available="view?.available ?? []" :required="view?.required ?? []" :send="writePolicy" @saved="void read()" />

  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { useChosenUnit } from "~/domain/organization";
import { creditsText, policyDraft, sourceLabel, useSupplyUnits } from "~/domain/supply";

import type { Organization } from "~/domain/organization";
import type { PolicyDraft } from "~/domain/supply";
import type { SupplyOrgView, SupplyPolicy } from "#shared/supply";

interface Props {
  // The organisation chosen, the unit the group reads and writes.
  company: Organization;
}

const props = defineProps<Props>();

// The units the reader manages supply for name the unit a followed policy comes from where the reader can see it.
const { t } = useI18n();
const confirm = useConfirm();
const managed = useSupplyUnits();

const unit = useChosenUnit(() => props.company.id);
const view = ref<SupplyOrgView | null>(null);
const failure = ref("");
const reading = ref(false);
const editing = ref(false);
const busy = computed(() => reading.value);

const draft = computed<PolicyDraft>(() => policyDraft(view.value?.policy ?? null));

// The sources a policy allows, in order, each one line of the sources' words. Where the unit inherits, the read
// carries the row standing for it from all the way above, named by the unit whose it is; the follower line names
// that unit where the reader can see it.
function policyLine(policy: SupplyPolicy | null): string {
  if (policy === null) return "";

  return [...policy.order].filter((one) => one !== "stop" && policy.allowed.includes(one)).map((one) => sourceLabel(t, one)).join(", ");
}

const forceLine = computed(() => (view.value === null ? "" : policyLine(view.value.policy)));
const allowedLine = computed(() => (view.value === null ? "" : policyLine(view.value.policy)));
const fromLine = computed(() => {
  const standing = view.value?.policy;
  const from = standing?.from;

  if (from === null || from === undefined) return t("supply.label.follows_above");
  const unit = managed.value.find((one) => one.id === from);

  return unit === undefined ? t("supply.label.follows_above") : `${t("supply.label.follows_above")} · ${unit.name}`;
});

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<SupplyOrgView>(`/api/supply/org/${unit.value}`);
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

async function writePolicy(policy: SupplyPolicy): Promise<void> {
  await $fetch(`/api/supply/org/${unit.value}`, { method: "PUT", body: policy });
}

async function removePolicy(): Promise<void> {
  const taken = await confirm({ title: t("supply.message.policy_delete"), effect: t("supply.message.policy_delete_effect"), confirm: t("supply.action.policy_delete") });

  if (!taken) return;

  reading.value = true;
  failure.value = "";
  try {
    // The taking-away is answered with the unit as it now stands, inheriting again.
    view.value = await $fetch<SupplyOrgView>(`/api/supply/org/${unit.value}`, { method: "DELETE" });
  } catch (error) {
    failure.value = failureText(error, t("supply.error.policy_failed"));
  } finally {
    reading.value = false;
  }
}

watch(unit, () => void read());
onMounted(() => void read());
</script>
