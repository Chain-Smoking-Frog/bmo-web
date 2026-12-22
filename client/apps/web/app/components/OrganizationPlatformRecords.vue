<template>
  <!-- The supply tab's credit records with the platform chosen (docs/web.md, 「System and organisation」, the supply tab): the
       ledger and the audit, one at a time by the switch at the group's head. They stand last on the tab, so the list
       shown runs on with the tab's own scroll and reads its next page as its end comes into view, with nothing under
       it; each keeps the pages it read while the other is shown. -->
  <section class="flex flex-col" data-credit-records>
    <div class="flex min-h-8 items-center">
      <TabSwitch v-model="record" :items="records" :label="$t('supply.aria.records')" :compact="narrow" />
    </div>

    <div v-show="record === 'ledger'" class="flex flex-col" data-credit-ledger>
      <SettingsList
        paged
        :rows="ledger === null ? null : ledger.entries"
        :columns="ledgerColumns"
        :row-key="(one: LedgerEntry) => String(one.id)"
        :fields="(one: LedgerEntry) => [{ label: '', text: ownerText(one), shown: true }]"
        :empty="$t('supply.label.ledger_none')"
        :loading-label="$t('supply.status.ledger_loading')"
        :failure="ledger === null ? ledgerFailure : ''"
        :reading="ledgerReading"
        @retry="void readLedger()"
      >
        <template #title="{ row }">{{ ownerText(row) }}</template>
        <template #sub="{ row }">
          <span class="flex min-w-0 flex-wrap items-center gap-x-2">
            <span class="tabular-nums" data-credit-amount>{{ amountText(row) }}</span>
            <span>{{ kindText(t, row.kind) }}</span>
            <span class="tabular-nums">{{ timeOf(row.at) }}</span>
            <span v-if="row.words !== null && row.words !== ''">{{ row.words }}</span>
          </span>
        </template>
        <template #owner-cell="{ row }">{{ ownerText(row.original) }}</template>
        <template #kind-cell="{ row }">{{ kindText(t, row.original.kind) }}</template>
        <template #at-cell="{ row }"><span class="tabular-nums">{{ timeOf(row.original.at) }}</span></template>
        <template #words-cell="{ row }">{{ row.original.words }}</template>
        <template #amount-cell="{ row }"><span class="tabular-nums" :class="row.original.amount < 0 ? 'text-toned' : 'text-highlighted'" data-credit-amount>{{ amountText(row.original) }}</span></template>
      </SettingsList>
      <NextPageFoot v-if="ledger !== null && ledger.entries.length > 0" inset="" :more="ledger.next !== null" :busy="ledgerReading" :next="moreLedger" :failed-words="$t('supply.error.ledger_failed')" :loading-label="$t('supply.status.ledger_loading')" list-class="flex flex-col">
        <div class="flex items-center gap-4 border-t border-default py-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-1/2" />
          </div>
          <SkeletonBar class="h-4 w-16 shrink-0 rounded-md" />
        </div>
      </NextPageFoot>
    </div>

    <div v-show="record === 'audit'" class="flex flex-col" data-credit-audit>
      <SettingsList
        paged
        :rows="audit === null ? null : audit.entries"
        :columns="auditColumns"
        :row-key="(one: AuditEntry) => String(one.id)"
        :fields="(one: AuditEntry) => [{ label: '', text: subjectText(one), shown: true }]"
        :empty="$t('supply.label.audit_none')"
        :loading-label="$t('supply.status.audit_loading')"
        :failure="audit === null ? auditFailure : ''"
        :reading="auditReading"
        @retry="void readAudit()"
      >
        <template #title="{ row }">{{ subjectText(row) }}</template>
        <template #sub="{ row }">
          <span class="flex min-w-0 flex-wrap items-center gap-x-2">
            <span class="tabular-nums">{{ timeOf(row.at) }}</span>
            <span>{{ row.byName }}</span>
            <span v-if="row.detail !== ''">{{ row.detail }}</span>
          </span>
        </template>
        <template #subject-cell="{ row }">{{ subjectText(row.original) }}</template>
        <template #at-cell="{ row }"><span class="tabular-nums">{{ timeOf(row.original.at) }}</span></template>
        <template #by-cell="{ row }">{{ row.original.byName }}</template>
        <template #detail-cell="{ row }">{{ row.original.detail }}</template>
      </SettingsList>
      <NextPageFoot v-if="audit !== null && audit.entries.length > 0" inset="" :more="audit.next !== null" :busy="auditReading" :next="moreAudit" :failed-words="$t('supply.error.audit_failed')" :loading-label="$t('supply.status.audit_loading')" list-class="flex flex-col">
        <div class="flex items-center gap-4 border-t border-default py-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-1/2" />
          </div>
        </div>
      </NextPageFoot>
    </div>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { formatStamp } from "bmo-ui/app/domain/time";

import { countText } from "~/domain/numbers";

import type { SwitchItem } from "bmo-ui/app/domain/tabs";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { SupplyAuditPage, SupplyLedgerPage } from "#shared/supply";
import type { Translate } from "#shared/wording";

// The platform's ledger and audit, the administrator's (docs/web.md, 「System and organisation」, the supply tab with the platform
// chosen). Each is read when the tab opens and keeps what it read while the other is shown.

type CreditRecord = "ledger" | "audit";

const { t } = useI18n();

// On a phone the switch shows its icons alone, each named by its tooltip.
const narrow = useNarrow();
const record = ref<CreditRecord>("ledger");
const records = computed<SwitchItem<CreditRecord>[]>(() => [
  { value: "ledger", label: t("supply.title.ledger"), icon: "i-material-symbols-receipt-long-outline" },
  { value: "audit", label: t("supply.title.audit"), icon: "i-material-symbols-manage-history" }
]);

const ledger = ref<SupplyLedgerPage | null>(null);
const ledgerFailure = ref("");
const ledgerReading = ref(false);
const audit = ref<SupplyAuditPage | null>(null);
const auditFailure = ref("");
const auditReading = ref(false);

// The kinds the two records answer, in the console's words where they are known and named by their code where they
// are not: sumida's ledger kinds beside the audited acts the supply routes keep.
function kindText(t: Translate, kind: string): string {
  const keys: Record<string, string> = {
    grant: "supply.label.kind_grant",
    consume: "supply.label.kind_consume",
    reserve: "supply.label.kind_reserve",
    capture: "supply.label.kind_capture",
    refund: "supply.label.kind_refund",
    debit: "supply.label.kind_debit",
    policy: "supply.label.kind_policy",
    settings: "supply.label.kind_settings",
    plan: "supply.label.kind_plan"
  };
  const key = keys[kind];

  return key === undefined ? t("supply.label.kind_named", { kind }) : t(key);
}

type LedgerEntry = SupplyLedgerPage["entries"][number];
type AuditEntry = SupplyAuditPage["entries"][number];

const timeOf = (at: number): string => formatStamp(Math.floor(at / 1000));
const ownerText = (one: LedgerEntry): string => `${t(one.ownerKind === "organisation" ? "supply.label.owner_organisation" : "supply.label.owner_user")} ${one.ownerId}`;
const amountText = (one: LedgerEntry): string => (one.amount < 0 ? "" : "+") + countText(one.amount);
const subjectText = (one: AuditEntry): string => (one.subject === "" ? kindText(t, one.kind) : `${kindText(t, one.kind)} · ${one.subject}`);

const ledgerColumns = computed<SettingsColumn<LedgerEntry>[]>(() => [
  { id: "owner", header: t("common.label.target"), ceiling: 200 },
  { id: "kind", header: t("common.label.kind") },
  { id: "amount", header: t("supply.label.amount") },
  { id: "at", header: t("common.label.time") },
  { id: "words", header: t("common.label.description"), ceiling: 280 }
]);
const auditColumns = computed<SettingsColumn<AuditEntry>[]>(() => [
  { id: "subject", header: t("common.label.target"), ceiling: 280 },
  { id: "at", header: t("common.label.time") },
  { id: "by", header: t("supply.label.by"), ceiling: 160 },
  { id: "detail", header: t("common.label.description"), ceiling: 320 }
]);

async function readLedger(): Promise<void> {
  ledgerReading.value = true;
  ledgerFailure.value = "";
  try {
    ledger.value = await $fetch<SupplyLedgerPage>("/api/supply/credits/ledger");
  } catch (error) {
    ledgerFailure.value = failureText(error, t("supply.error.ledger_failed"));
  } finally {
    ledgerReading.value = false;
  }
}

// One page more of the ledger, read as its foot comes into view; a failure is thrown to the foot, which keeps the
// rows already read and offers the retry in the failed page's place.
async function moreLedger(): Promise<void> {
  const after = ledger.value?.next;

  if (after === null || after === undefined) return;

  ledgerReading.value = true;
  try {
    const page = await $fetch<SupplyLedgerPage>("/api/supply/credits/ledger", { query: { after } });

    ledger.value = { entries: [...(ledger.value?.entries ?? []), ...page.entries], next: page.next };
  } finally {
    ledgerReading.value = false;
  }
}

async function readAudit(): Promise<void> {
  auditReading.value = true;
  auditFailure.value = "";
  try {
    audit.value = await $fetch<SupplyAuditPage>("/api/supply/credits/audit");
  } catch (error) {
    auditFailure.value = failureText(error, t("supply.error.audit_failed"));
  } finally {
    auditReading.value = false;
  }
}

// One page more of the audit, read as its foot comes into view; a failure is thrown to the foot, which keeps the
// rows already read and offers the retry in the failed page's place.
async function moreAudit(): Promise<void> {
  const after = audit.value?.next;

  if (after === null || after === undefined) return;

  auditReading.value = true;
  try {
    const page = await $fetch<SupplyAuditPage>("/api/supply/credits/audit", { query: { after } });

    audit.value = { entries: [...(audit.value?.entries ?? []), ...page.entries], next: page.next };
  } finally {
    auditReading.value = false;
  }
}

onMounted(() => {
  void readLedger();
  void readAudit();
});
</script>
