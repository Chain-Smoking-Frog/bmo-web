<template>
  <!-- The BMO groups of the agents tab (docs/web.md, 「System and organisation」, the agents tab): the default for the people's
       BMOs at the node chosen — a company's, for the administrator and the company's own heads, its text parts changed in
       a form and its picture set in place, or the platform's own, its name and call names alone — and, at a unit, who
       may personalise their BMO: the unit's own row and each person standing in it, each a choice saved as it is made. -->
  <div class="flex flex-col gap-4" data-org-bmo>
    <template v-if="platform">
      <OrganizationSignupSupervisors
        :defaults="companyDefault"
        :failure="defaultFailure"
        :editable="true"
        :picture="null"
        :persona="props.persona"
        :persona-items="props.personaItems"
        :delegation-items="props.delegationItems"
        :persona-line="props.personaLine"
        :busy="props.personaBusy"
        :given="props.given"
        @edit="editing = true"
        @persona="(value: unknown) => emit('persona', value)"
        @persona-below="(value: unknown) => emit('personaBelow', value)"
        @given="(value: boolean) => emit('given', value)"
      />
      <BmoProfileForm
        v-if="companyDefault !== null"
        v-model:open="editing"
        :title="$t('bmo_profile.label.platform_default')"
        :parts="{ name: companyDefault.name, callNames: companyDefault.callNames }"
        :save="saveDefault"
      />
    </template>

    <!-- The supervisors a person here is given as they sign up, a row each with what is set of it at this node: the
         company's default where the reader heads the company, and at a unit what it sets of them. -->
    <OrganizationSignupSupervisors
      v-if="!platform && ((mayDefault && node === Number(company)) || props.persona !== null)"
      :defaults="mayDefault && node === Number(company) ? companyDefault : null"
      :failure="defaultFailure"
      :editable="mayDefault && node === Number(company)"
      :picture="mayDefault && node === Number(company) ? { kind: 'company-bmo', subject: company, avatar: defaultPicture } : null"
      :persona="props.persona"
      :persona-items="props.personaItems"
      :delegation-items="props.delegationItems"
      :persona-line="props.personaLine"
      :busy="props.personaBusy"
      :given="props.given"
      @edit="editing = true"
      @persona="(value: unknown) => emit('persona', value)"
      @persona-below="(value: unknown) => emit('personaBelow', value)"
      @given="(value: boolean) => emit('given', value)"
    />

    <ContentSkeleton v-if="!platform && units === null && unitsFailure === ''" :rows="2" listClass="flex flex-col divide-y divide-default" :label="$t('bmo_profile.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
      </div>
    </ContentSkeleton>

    <div v-else-if="!platform && units === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="unitsFailure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="unitsPending" @click="refreshUnits()" />
    </div>

    <template v-else-if="!platform && company !== ''">
      <SettingsGroup v-if="headsNode" :title="$t('bmo_profile.label.permission')">
        <p v-if="treeFailure !== ''" role="alert" class="py-3 text-sm text-error">{{ treeFailure }}</p>
        <ContentSkeleton v-else-if="tree === null" :rows="3" listClass="flex flex-col divide-y divide-default" :label="$t('bmo_profile.status.loading')">
          <div class="flex items-center gap-4 py-3">
            <SkeletonLine width="w-1/3" />
            <SkeletonBar class="ms-auto h-8 w-32 shrink-0 rounded-md" />
          </div>
        </ContentSkeleton>
        <ul v-else :aria-label="$t('bmo_profile.aria.tree')" class="flex flex-col divide-y divide-default" data-bmo-permissions>
          <li v-for="row in rows" :key="row.key" class="flex flex-col gap-1 py-2" :data-bmo-permission="row.key">
            <div class="flex min-w-0 items-center gap-2" :style="{ paddingInlineStart: `${row.depth * 16}px` }">
              <span class="flex size-8 shrink-0 items-center justify-center">
                <UAvatar v-if="rowPicture(row)" v-bind="rowPicture(row)" size="2xs" data-bmo-permission-picture />
                <UIcon v-else :name="row.kind === 'person' ? 'i-material-symbols-person-outline' : 'i-material-symbols-account-tree-outline'" class="size-5 text-muted" />
              </span>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm text-highlighted">{{ row.name }}</span>
                <span v-if="followsLine(t, row) !== null" class="text-sm text-muted">{{ followsLine(t, row) }}</span>
              </div>
              <ChoiceSelect
                :model-value="shownSetting(row)"
                :items="settingItems(t, row.company)"
                value-key="value"
                size="sm"
                class="w-36 shrink-0"
                :aria-label="row.name"
                :loading="saving === row.key"
                :disabled="saving !== null"
                @update:model-value="(value: PermissionSetting) => setPermission(row, value)"
              />
            </div>
            <p v-if="refusals[row.key]" role="alert" class="text-sm text-error" :style="{ paddingInlineStart: `${row.depth * 16 + 40}px` }">{{ refusals[row.key] }}</p>
          </li>
        </ul>
      </SettingsGroup>

      <BmoProfileForm
        v-if="companyDefault !== null && !platform"
        v-model:open="editing"
        :title="$t('bmo_profile.label.company_default')"
        :parts="{ name: companyDefault.name, callNames: companyDefault.callNames }"
        :save="saveDefault"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { followsLine, headsCompany, nameShown, nodeRows, settingItems, shownSetting } from "~/domain/bmo-profile";
import { useAdministrator } from "~/domain/access";
import { inviteCompanies } from "~/domain/invites";
import { unitPicture } from "~/domain/organization";

import type { PermissionRow } from "~/domain/bmo-profile";
import type { Organization } from "~/domain/organization";
import type { CompanyBmoView, OwnBmoParts, PermissionSetting, PermissionTree } from "#shared/bmo-profile";
import type { PersonaChoice, UnitChainSetting } from "#shared/organisation-agents";
import type { InviteUnit } from "@web/server-client";
import type { AvatarProps } from "@nuxt/ui";

interface Props {
  // The organisation chosen, and the node chosen in its tree, the company itself where none is; none for the platform.
  company?: Organization;
  unit?: number;
  // Whether the groups stand for the platform's own link, the administrator's.
  platform?: boolean;
  // The persona's choice at the node, a cell of the supervisors' row, with its choices and the line under it, as the
  // agents tab reads and writes it.
  persona?: UnitChainSetting<PersonaChoice> | null;
  personaItems?: { value: string; label: string }[];
  delegationItems?: { value: string; label: string }[];
  personaLine?: string;
  personaBusy?: boolean;
  // Whether a person here is given the supervisor as they sign up, the table's row standing or taken out.
  given?: UnitChainSetting<boolean> | null;
}

const props = withDefaults(defineProps<Props>(), {
  company: undefined,
  unit: undefined,
  platform: false,
  persona: null,
  personaItems: () => [],
  delegationItems: () => [],
  personaLine: "",
  personaBusy: false,
  given: null
});
const emit = defineEmits<{ persona: [value: unknown]; personaBelow: [value: unknown]; given: [value: boolean] }>();
const administrator = useAdministrator();

const { t } = useI18n();

// The same read the shell's invitations entry makes, so the tab opens on what it already holds.
const { data: unitData, status: unitsStatus, error: unitsError, pending: unitsPending, refresh: refreshUnits } = useFetch<InviteUnit[]>("/api/invites/units", { key: "invite-units", server: false, lazy: true, default: () => [] });

// The units the reader heads, or null until the first read has answered.
const units = computed(() => (unitsStatus.value === "success" ? unitData.value : null));
const unitsFailure = computed(() => (unitsError.value ? failureText(unitsError.value, t("bmo_profile.error.read_failed")) : ""));
// The organisation chosen, where the reader heads a unit of it; none where they head none there.
const company = computed(() => (props.company !== undefined && inviteCompanies(units.value ?? []).some((one) => one.id === props.company!.id) ? String(props.company.id) : ""));
const mayDefault = computed(() => company.value !== "" && headsCompany(units.value ?? [], Number(company.value)));
// The node chosen, and whether the reader heads it: the administrator, or a head of it or of a unit above it.
const node = computed(() => props.unit ?? props.company?.id ?? 0);
const headsNode = computed(() => administrator.value || (units.value ?? []).some((one) => one.id === node.value));

const companyDefault = ref<CompanyBmoView | null>(null);
const defaultFailure = ref("");
const editing = ref(false);
const pictureAt = ref(Date.now());

const tree = ref<PermissionTree | null>(null);
const treeFailure = ref("");
const saving = ref<string | null>(null);
const refusals = ref<Record<string, string>>({});
// A unit row's picture, where the unit keeps one; it leads the row in place of the unit's mark.
function rowPicture(row: PermissionRow): AvatarProps | undefined {
  return row.kind === "unit" ? unitPicture(row) : undefined;
}
const rows = computed<PermissionRow[]>(() => (tree.value === null ? [] : nodeRows(tree.value, node.value)));

const defaultPicture = computed<AvatarProps>(() => ({
  src: companyDefault.value?.picture === true ? `/api/organization/companies/${company.value}/agent/picture?at=${pictureAt.value}` : undefined,
  alt: nameShown(t, companyDefault.value?.name ?? null)
}));

watch([company, node], () => void (props.platform ? readPlatform() : readCompany()), { immediate: true });

// The platform's own default, the administrator's.
async function readPlatform(): Promise<void> {
  defaultFailure.value = "";
  try {
    companyDefault.value = await $fetch<CompanyBmoView>("/api/organization/platform/agent");
  } catch (error) {
    defaultFailure.value = failureText(error, t("bmo_profile.error.read_failed"));
  }
}

async function readCompany(): Promise<void> {
  const chosen = company.value;

  companyDefault.value = null;
  defaultFailure.value = "";
  tree.value = null;
  treeFailure.value = "";
  refusals.value = {};

  if (chosen === "") return;

  if (mayDefault.value && node.value === Number(chosen)) {
    $fetch<CompanyBmoView>(`/api/organization/companies/${chosen}/agent`)
      .then((answer) => {
        if (company.value === chosen) companyDefault.value = answer;
      })
      .catch((error: unknown) => {
        if (company.value === chosen) defaultFailure.value = failureText(error, t("bmo_profile.error.read_failed"));
      });
  }

  if (headsNode.value) await readTree();
}

// The node's own row and its people, read from the node down.
async function readTree(): Promise<void> {
  const asked = node.value;

  try {
    const read = await $fetch<PermissionTree>(`/api/organization/units/${asked}/agent-permissions`);

    if (node.value === asked) tree.value = read;
  } catch (error) {
    if (node.value === asked) treeFailure.value = failureText(error, t("bmo_profile.error.read_failed"));
  }
}

// A choice saved as it is made; the tree is read again, since a unit's choice moves what every row under it resolves
// to. A refusal is said under the row, which goes back to what stood.
async function setPermission(row: PermissionRow, setting: PermissionSetting): Promise<void> {
  if (setting === shownSetting(row)) return;

  const path = row.kind === "unit" ? `/api/organization/units/${row.subject}/agent-permission` : `/api/organization/users/${row.subject}/agent-permission`;

  saving.value = row.key;
  refusals.value = { ...refusals.value, [row.key]: "" };

  try {
    await $fetch(path, { method: "PUT", body: { setting } });
    await readTree();
  } catch (error) {
    refusals.value = { ...refusals.value, [row.key]: failureText(error, t("bmo_profile.error.failed")) };
  } finally {
    saving.value = null;
  }
}

async function saveDefault(parts: OwnBmoParts): Promise<void> {
  const path = props.platform ? "/api/organization/platform/agent" : `/api/organization/companies/${company.value}/agent`;

  companyDefault.value = await $fetch<CompanyBmoView>(path, { method: "PUT", body: { name: parts.name, callNames: parts.callNames } });
  pictureAt.value = Date.now();
}
</script>
