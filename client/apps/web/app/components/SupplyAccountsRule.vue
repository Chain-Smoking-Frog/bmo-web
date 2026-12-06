<template>
  <!-- The personal-account rule at the platform or a unit (docs/web.md, 「System and organisation」, the supply tab;
       docs/accounts.md, 「The personal-account rule」): whether the people below may run on their own AI accounts and
       keys beside the shared ones, on the shared ones alone, or on their own alone, and what the links below may do
       with it. A unit's choices are only those that narrow what the links above leave, and it may follow them. Each
       change is written as it is chosen and answered with the rule as it now stands. A reader refused the link sees
       nothing here; a read that fails says so and is tried again on asking. -->
  <SettingsGroup v-if="!hidden" :title="$t('supply.title.accounts_rule')" data-supply-accounts-rule>
    <ContentSkeleton v-if="view === null && readFailure === ''" :rows="1" list-class="flex flex-col" :label="$t('supply.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonBar class="ms-auto h-8 w-44 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <FailedRead v-else-if="view === null" class="py-3" :message="readFailure" :reading="reading" @retry="read" />

    <SettingsRow v-else :label="$t('supply.label.accounts_rule')" :description="line" data-supply-accounts-row>
      <!-- The two choices stand one above the other: side by side they run past the narrow column the group shares. -->
      <div class="flex flex-col items-end gap-2">
        <ChoiceSelect
          :model-value="view.delegation"
          :items="delegations"
          value-key="value"
          class="w-40"
          :disabled="busy || !view.writable || view.lockedBy !== null"
          :aria-label="$t('org_agents.aria.delegation', { name: $t('supply.label.accounts_rule') })"
          data-supply-accounts-delegation
          @update:model-value="(value: unknown) => void delegate(value)"
        />
        <ChoiceSelect
          :model-value="chosen"
          :items="choices"
          value-key="value"
          class="w-44"
          :loading="busy"
          :disabled="busy || !view.writable || view.lockedBy !== null"
          :aria-label="$t('supply.label.accounts_rule')"
          data-supply-accounts-choice
          @update:model-value="(value: unknown) => void choose(value)"
        />
      </div>
    </SettingsRow>
    <p v-if="failure !== ''" role="alert" class="break-words py-3 text-sm text-error" data-supply-accounts-failure>{{ failure }}</p>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";

import type { AccountsRule, AccountsRuleView, ChainDelegation } from "#shared/organisation-supply";

interface Props {
  // The console's route of the rule: the platform's, or a unit's.
  path: string;
  // Whether the link stands at the top, the platform, with nothing above it to follow.
  top?: boolean;
}

const props = withDefaults(defineProps<Props>(), { top: false });

const { t } = useI18n();

const view = ref<AccountsRuleView | null>(null);
const busy = ref(false);
const failure = ref("");
// A read that failed, said in place of the row; whether one is under way; and whether the reader is refused the link.
const readFailure = ref("");
const reading = ref(false);
const hidden = ref(false);

// The choice standing for following above.
const FOLLOW = "follow";

const RULE_WORDS: Readonly<Record<AccountsRule, string>> = {
  both: "supply.label.accounts_both",
  shared: "supply.label.accounts_shared",
  personal: "supply.label.accounts_personal",
  none: "supply.label.accounts_none"
};

// What each rule leaves the people below, said under the row's name.
const RULE_LINES: Readonly<Record<AccountsRule, string>> = {
  both: "supply.label.accounts_both_line",
  shared: "supply.label.accounts_shared_line",
  personal: "supply.label.accounts_personal_line",
  none: "supply.label.accounts_none_line"
};

const delegations = computed(() => [
  { value: "inherit", label: t("org_agents.label.delegation_inherit") },
  { value: "allow", label: t("org_agents.label.delegation_allow") },
  { value: "lock", label: t("org_agents.label.delegation_lock") }
]);

const chosen = computed(() => (view.value === null ? FOLLOW : props.top ? view.value.stands : (view.value.own ?? FOLLOW)));

// The rules that narrow what the links above leave, and for a unit following them, named by what they leave.
const choices = computed(() => {
  const above = view.value?.above ?? "both";
  const narrowing: AccountsRule[] = above === "both" ? ["both", "shared", "personal"] : [above];
  const rules = narrowing.map((rule) => ({ value: rule, label: t(RULE_WORDS[rule]) }));

  return props.top ? rules : [{ value: FOLLOW, label: t("supply.label.accounts_follow", { rule: t(RULE_WORDS[above]) }) }, ...rules];
});

// What the row says under its name: the lock above that holds it, or what stands where the link follows above.
const line = computed(() => {
  if (view.value === null) return "";
  if (view.value.lockedBy !== null) return decidedLine(t, view.value.locker) ?? t("org_agents.label.decided_unit");

  return t(RULE_LINES[view.value.stands]);
});

async function read(): Promise<void> {
  reading.value = true;
  try {
    view.value = await $fetch<AccountsRuleView>(props.path);
    readFailure.value = "";
    hidden.value = false;
  } catch (error) {
    if ((error as { statusCode?: number } | null)?.statusCode === 403) hidden.value = true;
    else if (view.value === null) readFailure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

async function write(body: { rule?: string | null; delegation?: ChainDelegation }): Promise<void> {
  busy.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<AccountsRuleView>(props.path, { method: "PUT", body });
  } catch (error) {
    failure.value = failureText(error, t("org_agents.error.forbidden"));
    await read();
  } finally {
    busy.value = false;
  }
}

async function choose(value: unknown): Promise<void> {
  if (typeof value !== "string" || value === chosen.value) return;

  await write({ rule: value === FOLLOW ? null : value });
}

async function delegate(value: unknown): Promise<void> {
  if (typeof value !== "string" || value === view.value?.delegation) return;

  await write({ delegation: value as ChainDelegation });
}

watch(() => props.path, read, { immediate: true });
</script>
