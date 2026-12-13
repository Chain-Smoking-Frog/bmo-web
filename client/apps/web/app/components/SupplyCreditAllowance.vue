<template>
  <!-- The monthly credit allowance at the platform, a unit or a person (docs/web.md, 「System and organisation」, the policy
       tab and the people tab's supply pane; docs/accounts.md, 「How an order is resolved」): the organisation credits one
       person may spend in a calendar month, `unlimited` or a whole number of credits, and what the links below may do
       with it. A link below only narrows what the links above leave, and it may follow them. Each change is written as
       it is chosen and answered with the allowance as it now stands. A reader refused the link sees nothing here; a read
       that fails says so and is tried again on asking. -->
  <SettingsGroup v-if="!hidden" :title="$t('supply.title.credit_allowance')" data-supply-credit-allowance>
    <ContentSkeleton v-if="view === null && readFailure === ''" :rows="1" list-class="flex flex-col" :label="$t('supply.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonBar class="ms-auto h-8 w-44 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <FailedRead v-else-if="view === null" class="py-3" :message="readFailure" :reading="reading" @retry="read" />

    <template v-else>
      <SettingsRow :label="$t('supply.label.credit_allowance')" :description="line" data-supply-allowance-row>
        <!-- The two choices stand one above the other: side by side they run past the narrow column the group shares. -->
        <div class="flex flex-col items-end gap-2">
          <ChoiceSelect
            :model-value="view.delegation"
            :items="delegations"
            value-key="value"
            class="w-40"
            :disabled="locked"
            :aria-label="$t('org_agents.aria.delegation', { name: $t('supply.label.credit_allowance') })"
            data-supply-allowance-delegation
            @update:model-value="(value: unknown) => void delegate(value)"
          />
          <ChoiceSelect
            :model-value="shown"
            :items="choices"
            value-key="value"
            class="w-44"
            :loading="busy"
            :disabled="locked"
            :aria-label="$t('supply.label.credit_allowance')"
            data-supply-allowance-choice
            @update:model-value="(value: unknown) => void choose(value)"
          />
        </div>
      </SettingsRow>
      <SettingsRow v-if="shown === AMOUNT" :label="$t('supply.label.allowance_amount')" data-supply-allowance-amount-row>
        <form class="flex items-center gap-2" novalidate @submit.prevent="saveAmount">
          <NumberInput
            v-model="draft"
            :min="0"
            :step="100"
            :step-snapping="false"
            locale="en-US"
            :digits="9"
            :aria-label="$t('supply.label.allowance_amount')"
            :disabled="locked"
            data-supply-allowance-amount
            @input="typed"
          />
          <UTooltip :text="$t('common.action.save')">
            <UButton type="submit" icon="i-material-symbols-check" color="primary" variant="soft" :loading="busy" :disabled="locked || draft === null || draft === view.own" :aria-label="$t('common.action.save')" data-supply-allowance-save />
          </UTooltip>
        </form>
      </SettingsRow>
    </template>
    <p v-if="failure !== ''" role="alert" class="break-words py-3 text-sm text-error" data-supply-allowance-failure>{{ failure }}</p>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine, delegationChoices } from "~/domain/chain-decided";
import { creditsText } from "~/domain/supply";

import type { ChainDelegation, CreditAllowance, CreditAllowanceView } from "#shared/organisation-supply";

interface Props {
  // The console's route of the allowance: the platform's, a unit's or a person's.
  path: string;
  // Whether the link stands at the top, the platform, with nothing above it to follow.
  top?: boolean;
}

const props = withDefaults(defineProps<Props>(), { top: false });

const { t } = useI18n();

const view = ref<CreditAllowanceView | null>(null);
const busy = ref(false);
const failure = ref("");
// A read that failed, said in place of the row; whether one is under way; and whether the reader is refused the link.
const readFailure = ref("");
const reading = ref(false);
const hidden = ref(false);
// The amount typed, and whether the reader chose to give one before it is written.
const draft = ref<number | null>(null);
const amounting = ref(false);

// The choice standing for following above, for no limit, and for a limit of a number of credits.
const FOLLOW = "follow";
const UNLIMITED = "unlimited";
const AMOUNT = "amount";

const locked = computed(() => busy.value || view.value === null || !view.value.writable || view.value.lockedBy !== null);

const delegations = computed(() => delegationChoices(t));

function allowanceText(allowance: CreditAllowance): string {
  return allowance === UNLIMITED ? t("supply.label.allowance_unlimited") : creditsText(t, allowance);
}

// What the link's own word is, as a choice: a unit or a person without one follows above, the platform without one
// leaves no limit.
const chosen = computed(() => {
  const own = view.value?.own ?? null;

  if (own === null) return props.top ? UNLIMITED : FOLLOW;

  return own === UNLIMITED ? UNLIMITED : AMOUNT;
});

const shown = computed(() => (amounting.value ? AMOUNT : chosen.value));

const choices = computed(() => {
  const own = [
    { value: UNLIMITED, label: t("supply.label.allowance_unlimited") },
    { value: AMOUNT, label: t("supply.label.allowance_amount") }
  ];

  return props.top ? own : [{ value: FOLLOW, label: t("supply.label.allowance_follow", { limit: allowanceText(view.value?.above ?? UNLIMITED) }) }, ...own];
});

// What the row says under its name: the lock above that holds it, or what stands for the link.
const line = computed(() => {
  if (view.value === null) return "";
  if (view.value.lockedBy !== null) return decidedLine(t, view.value.locker) ?? t("org_agents.label.decided_unit");

  return t("supply.label.allowance_line", { limit: allowanceText(view.value.stands) });
});

function settle(): void {
  amounting.value = false;
  draft.value = typeof view.value?.own === "number" ? view.value.own : null;
}

async function read(): Promise<void> {
  reading.value = true;
  try {
    view.value = await $fetch<CreditAllowanceView>(props.path);
    readFailure.value = "";
    hidden.value = false;
    settle();
  } catch (error) {
    if ((error as { statusCode?: number } | null)?.statusCode === 403) hidden.value = true;
    else if (view.value === null) readFailure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

async function write(body: { allowance?: CreditAllowance | null; delegation?: ChainDelegation }): Promise<void> {
  busy.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<CreditAllowanceView>(props.path, { method: "PUT", body });
    settle();
  } catch (error) {
    failure.value = failureText(error, t("org_agents.error.forbidden"));
    await read();
  } finally {
    busy.value = false;
  }
}

async function choose(value: unknown): Promise<void> {
  if (typeof value !== "string" || value === shown.value) return;

  if (value === AMOUNT) {
    amounting.value = true;
    draft.value ??= typeof view.value?.stands === "number" ? view.value.stands : null;

    return;
  }

  amounting.value = false;
  await write({ allowance: value === FOLLOW ? null : UNLIMITED });
}

// The box commits its value on leaving it, so the amount is read off what is typed, as the save button follows every key.
function typed(event: Event): void {
  const text = (event.target as HTMLInputElement).value.replaceAll(",", "").trim();
  const amount = Number(text);

  draft.value = text !== "" && Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

async function saveAmount(): Promise<void> {
  if (draft.value === null || draft.value === view.value?.own) return;

  await write({ allowance: draft.value });
}

async function delegate(value: unknown): Promise<void> {
  if (typeof value !== "string" || value === view.value?.delegation) return;

  await write({ delegation: value as ChainDelegation });
}

watch(() => props.path, read, { immediate: true });
</script>
