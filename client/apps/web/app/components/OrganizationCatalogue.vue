<template>
  <!-- The roles and kinds tab (docs/web.md, 「System and organisation」, its roles and kinds tab; docs/accounts.md, 「Roles and unit
       kinds」): the organisation chosen's roles, the highest first, and its unit kinds in its order, each a tab of its
       own and written whole in its form. -->
  <div class="flex flex-col gap-4">
    <div v-for="list in LISTS.filter((one) => one.kind === part)" :key="list.kind" class="flex min-w-0 flex-col gap-2" :data-catalogue-list="list.kind">
      <UButton class="self-end" color="neutral" variant="subtle" icon="i-material-symbols-edit-outline" :label="$t('catalogue.action.edit')" :disabled="read[list.kind] === null" data-catalogue-edit @click="editing = list.kind" />
      <SettingsList
        :rows="read[list.kind] === null ? null : shown(list.kind)"
        :columns="columns"
        :row-key="(entry: CatalogueEntry) => entry.key"
        :fields="fields"
        :empty="$t(list.none)"
        :loading-label="$t('catalogue.status.loading')"
        :failure="read[list.kind] === null ? failures[list.kind] : ''"
        :reading="reading"
        @retry="readLists"
      >
        <template #title="{ row }"><span data-catalogue-entry>{{ row.name }}</span></template>
        <template #sub="{ row }"><span class="font-mono">{{ row.key }}</span></template>
        <template #name-cell="{ row, query }"><SearchText data-catalogue-entry :text="row.original.name" :query="query" /></template>
        <template #key-cell="{ row, query }"><SearchText class="font-mono" :text="row.original.key" :query="query" /></template>
      </SettingsList>
    </div>

    <OrganizationCatalogueDialog
      :open="editing !== null"
      :title="editing === null ? '' : $t(LIST_OF[editing].title)"
      :saved="editing === null ? [] : shown(editing)"
      :write="writeOpen"
      @update:open="(now: boolean) => !now && (editing = null)"
      @saved="readLists"
    />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import type { SearchField } from "bmo-ui/shared/search";
import type { CatalogueEntry } from "~/components/OrganizationCatalogueDialog.vue";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { Organization } from "~/domain/organization";

interface Props {
  // The organisation chosen, whose lists the tab holds.
  company: Organization;
  part: ListKind;
}

const props = defineProps<Props>();

type ListKind = "roles" | "unit-kinds";

interface ListFace {
  kind: ListKind;
  title: string;
  none: string;
}

const LISTS: readonly ListFace[] = [
  { kind: "roles", title: "catalogue.label.roles", none: "catalogue.label.no_roles" },
  { kind: "unit-kinds", title: "catalogue.label.kinds", none: "catalogue.label.no_kinds" }
];
const LIST_OF = Object.fromEntries(LISTS.map((list) => [list.kind, list])) as Record<ListKind, ListFace>;

const { t } = useI18n();
const company = computed(() => String(props.company.id));

const columns = computed<SettingsColumn<CatalogueEntry>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 320 },
  { id: "key", header: t("catalogue.label.key"), ceiling: 240 }
]);

const fields = (entry: CatalogueEntry): SearchField[] => [
  { label: "", text: entry.name, shown: true },
  { label: "", text: entry.key, shown: true }
];

// Each list as the company keeps it, lowest first for the roles; none while it is read.
const read = reactive<Record<ListKind, CatalogueEntry[] | null>>({ roles: null, "unit-kinds": null });
const failures = reactive<Record<ListKind, string>>({ roles: "", "unit-kinds": "" });
const reading = ref(false);

// A list as it is shown and edited: the roles the highest first, the kinds in the company's order.
function shown(kind: ListKind): CatalogueEntry[] {
  const entries = (read[kind] ?? []).map((entry) => ({ key: entry.key, name: entry.name }));

  return kind === "roles" ? entries.reverse() : entries;
}

async function readLists(): Promise<void> {
  const at = company.value;

  reading.value = true;
  await Promise.all(
    LISTS.map(async ({ kind }) => {
      try {
        read[kind] = await $fetch<CatalogueEntry[]>(`/api/organization/companies/${at}/${kind}`);
        failures[kind] = "";
      } catch (error) {
        failures[kind] = failureText(error, t("catalogue.error.read_failed"));
      }
    })
  );
  reading.value = false;
}

onMounted(() => void readLists());

// The list open in its form, written in the order shown: the roles back to lowest first.
const editing = ref<ListKind | null>(null);

async function writeOpen(entries: CatalogueEntry[]): Promise<unknown> {
  const kind = editing.value;

  if (kind === null) return null;

  const body = kind === "roles" ? { roles: [...entries].reverse() } : { kinds: entries };

  return $fetch(`/api/organization/companies/${company.value}/${kind}`, { method: "PUT", body });
}
</script>
