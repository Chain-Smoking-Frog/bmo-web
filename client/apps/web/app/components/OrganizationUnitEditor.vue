<template>
  <!-- The unit tree section of the chart page (docs/web.md, 「System and organisation」, the chart): the node chosen in
       the scope tree and every unit under it the reader reaches, each indented under its parent. A row's menu adds a
       unit under it, renames, moves and deletes it, where the reader may; a row whose opening the reader holds carries
       the switch that lets the unit's own heads edit under it. -->
  <div class="flex min-w-0 flex-col gap-2" data-unit-tree>
    <div v-if="failure !== '' && rows === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>

    <ContentSkeleton v-else-if="rows === null" class="w-full" :label="$t('organization.status.loading')">
      <div class="flex flex-col divide-y divide-default">
        <div v-for="row in 3" :key="row" class="flex h-12 items-center"><SkeletonBar class="h-4 w-1/3" /></div>
      </div>
    </ContentSkeleton>

    <EmptyState v-else-if="shown.length === 0" :text="$t('organization.label.tree_none')" />

    <div v-else class="flex min-w-0 flex-col">
      <!-- The switches' one heading, standing over their column at every width. -->
      <div v-if="shown.some((row) => row.unit.mayOpen || row.unit.open)" class="flex justify-end gap-2 border-b border-default pb-1" data-unit-tree-head>
        <span class="text-sm text-muted">{{ $t("organization.label.tree_edit_open") }}</span>
        <span class="w-8 shrink-0" />
      </div>
      <ul class="flex flex-col divide-y divide-default" :aria-label="$t('organization.label.unit_tree')">
        <li
          v-for="row in shown"
          :key="row.unit.id"
          class="flex min-h-12 min-w-0 items-center gap-2 py-1 select-none"
          :style="{ paddingInlineStart: `${row.depth * INDENT_REM}rem` }"
          :data-unit-tree-row="row.unit.id"
        >
          <UAvatar v-bind="unitAvatar(row.unit)" size="sm" class="shrink-0" />
          <span class="min-w-0 flex-1 text-sm break-keep text-highlighted [overflow-wrap:anywhere]">{{ row.unit.name }}</span>
          <span class="flex w-12 shrink-0 justify-end">
            <UTooltip v-if="row.unit.mayOpen" :text="$t('organization.label.tree_edit_open')">
              <USwitch
                :model-value="row.unit.open"
                :aria-label="$t('organization.label.tree_edit_open_of', { name: row.unit.name })"
                :loading="working === `open:${row.unit.id}`"
                :disabled="busy"
                data-unit-tree-open
                @update:model-value="(open: boolean) => setOpen(row.unit, open)"
              />
            </UTooltip>
            <UTooltip v-else-if="row.unit.open" :text="$t('organization.label.tree_open_mark')">
              <UIcon name="i-material-symbols-lock-open-outline" class="size-5 shrink-0 text-muted" role="img" :aria-label="$t('organization.label.tree_open_mark')" data-unit-tree-open-mark />
            </UTooltip>
          </span>
          <span class="flex w-8 shrink-0 justify-end">
            <UDropdownMenu v-if="actionsOf(row.unit).length > 0" :items="actionsOf(row.unit)" :content="{ align: 'end' }">
              <UButton
                class="shrink-0"
                color="neutral"
                variant="ghost"
                icon="i-material-symbols-more-vert"
                :aria-label="$t('organization.label.unit_actions', { name: row.unit.name })"
                :disabled="busy"
                data-unit-tree-actions
              />
            </UDropdownMenu>
          </span>
        </li>
      </ul>
    </div>

    <p v-if="failure !== '' && rows !== null" role="alert" class="text-sm text-error">{{ failure }}</p>

    <!-- A unit's name: a new unit under the one pressed, or the one pressed renamed. -->
    <SettingsDialog v-model:open="naming" :title="namingTitle" :dirty="nameChanges">
      <UForm id="unit-tree-name-form" :state="draft" class="flex flex-col gap-4" @submit="saveName">
        <UFormField :label="$t('organization.label.name')" name="name" required>
          <UInput v-model="draft.name" class="w-full" autofocus data-unit-tree-name />
        </UFormField>
        <UAlert v-if="formFailure !== ''" color="error" variant="subtle" :description="formFailure" />
      </UForm>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="unit-tree-name-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || draft.name.trim() === '' || draft.name.trim() === namingFrom" />
      </template>
    </SettingsDialog>

    <!-- A unit moved under another the reader may edit under, never under itself or a unit below it. -->
    <SettingsDialog v-model:open="moving" :title="$t('organization.action.move_unit_of', { name: movingUnit?.name ?? '' })" :dirty="moveChanges">
      <UForm id="unit-tree-move-form" :state="moveDraft" class="flex flex-col gap-4" @submit="saveMove">
        <UFormField :label="$t('organization.label.parent')" name="parent" required>
          <ChoiceSelect v-model="moveDraft.parent" :items="parentItems" v-bind="chosenLead(parentItems, moveDraft.parent)" value-key="value" class="w-full" data-unit-tree-parent />
        </UFormField>
        <UAlert v-if="formFailure !== ''" color="error" variant="subtle" :description="formFailure" />
      </UForm>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="unit-tree-move-form" :label="$t('organization.action.move_unit')" :loading="busy" :disabled="busy || moveDraft.parent === '' || moveDraft.parent === String(movingUnit?.parent ?? '')" />
      </template>
    </SettingsDialog>

    <PermanentDeleteDialog v-if="removal !== null" v-model:open="removalOpen" kind="unit" :subject="removal.id" :name="removal.name" @removed="removed" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { ORGANIZATION_KEY, ORGANIZATION_UNITS_KEY, UNIT_KEY, chosenLead, organizationNodeAddress, unitAvatar, unitLead } from "~/domain/organization";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { Organization, UnitChoiceItem } from "~/domain/organization";
import type { UnitTreeRow } from "@web/server-client";

interface Props {
  // The company chosen, whose units alone the section stands for.
  company: Organization;
}

const props = defineProps<Props>();

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

// How far each level of the tree stands in from the one above it.
const INDENT_REM = 1.5;

const rows = ref<UnitTreeRow[] | null>(null);
const failure = ref("");
const formFailure = ref("");
const reading = ref(false);
const busy = ref(false);
const working = ref<string | null>(null);

function unitOf(id: number): UnitTreeRow | null {
  return rows.value?.find((one) => one.id === id) ?? null;
}

// The units under one, itself among them.
function subtree(id: number): Set<number> {
  const below = new Set<number>([id]);

  for (const one of rows.value ?? []) if (one.parent !== null && one.parent !== undefined && below.has(one.parent)) below.add(one.id);

  return below;
}

// The node the scope tree chooses, where the reader reaches it; the company itself otherwise.
const root = computed<number | null>(() => {
  const asked = Number(route.query[UNIT_KEY]);

  if (unitOf(asked) !== null) return asked;
  if (unitOf(props.company.id) !== null) return props.company.id;

  // A head who reaches only units under the company stands on the highest of them.
  return rows.value?.find((one) => one.parent === null || one.parent === undefined || unitOf(one.parent) === null)?.id ?? null;
});

// The rows drawn: the root and every unit under it, each after its parent, with its depth below the root.
const shown = computed(() => {
  const start = root.value;

  if (start === null || rows.value === null) return [];

  const list: { unit: UnitTreeRow; depth: number }[] = [];
  const walk = (id: number, depth: number) => {
    const unit = unitOf(id);

    if (unit === null) return;

    list.push({ unit, depth });
    for (const child of rows.value!.filter((one) => one.parent === id)) walk(child.id, depth + 1);
  };

  walk(start, 0);

  return list;
});

async function read(): Promise<void> {
  reading.value = true;
  try {
    rows.value = await $fetch<UnitTreeRow[]>(`/api/organization/companies/${props.company.id}/unit-tree`);
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("organization.error.failed"));
  } finally {
    reading.value = false;
  }
}

// Every list the scope tree stands on is read again after a change, so a unit made, renamed, moved or deleted stands
// there as it does here.
async function settled(): Promise<void> {
  await Promise.all([read(), refreshNuxtData([ORGANIZATION_UNITS_KEY, "invite-units"])]);
}

// One change, its control spinning meanwhile; a refusal is said in the place given.
async function acting(key: string, change: () => Promise<unknown>, said: Ref<string>): Promise<boolean> {
  busy.value = true;
  working.value = key;
  said.value = "";
  try {
    await change();
    await settled();

    return true;
  } catch (error) {
    said.value = failureText(error, t("organization.error.failed"));

    return false;
  } finally {
    busy.value = false;
    working.value = null;
  }
}

function actionsOf(unit: UnitTreeRow): DropdownMenuItem[][] {
  const edits: DropdownMenuItem[] = [];

  if (unit.mayEditUnder) edits.push({ label: t("organization.action.add_child"), icon: "i-material-symbols-add", onSelect: () => openName(unit, "add") });
  if (unit.mayEdit) {
    edits.push({ label: t("organization.action.rename"), icon: "i-material-symbols-edit-outline", onSelect: () => openName(unit, "rename") });
    if (unit.parent !== null && unit.parent !== undefined) edits.push({ label: t("organization.action.move_unit"), icon: "i-material-symbols-drive-file-move-outline", onSelect: () => openMove(unit) });
  }

  const removals: DropdownMenuItem[] = unit.mayEdit ? [{ label: t("removal.action.delete"), icon: "i-material-symbols-delete-forever-outline", color: "error", onSelect: () => openRemoval(unit) }] : [];

  return [edits, removals].filter((group) => group.length > 0);
}

// --- Opening a unit to its own heads' edits ---

async function setOpen(unit: UnitTreeRow, open: boolean): Promise<void> {
  await acting(`open:${unit.id}`, () => $fetch(`/api/organization/units/${unit.id}/tree-edit`, { method: "PUT", body: { open } }), failure);
}

// --- A unit's name: a new one under a unit, or a rename ---

const naming = ref(false);
const namingMode = ref<"add" | "rename">("add");
const namingUnit = ref<UnitTreeRow | null>(null);
const draft = reactive({ name: "" });
const nameChanges = useOpenedWith(() => draft, { open: naming });
const namingFrom = computed(() => (namingMode.value === "rename" ? (namingUnit.value?.name ?? "") : ""));
const namingTitle = computed(() =>
  namingMode.value === "add" ? t("organization.action.add_child_of", { name: namingUnit.value?.name ?? "" }) : t("organization.action.rename_of", { name: namingUnit.value?.name ?? "" })
);

function openName(unit: UnitTreeRow, mode: "add" | "rename"): void {
  namingUnit.value = unit;
  namingMode.value = mode;
  draft.name = mode === "rename" ? unit.name : "";
  formFailure.value = "";
  naming.value = true;
}

async function saveName(): Promise<void> {
  const unit = namingUnit.value;
  const name = draft.name.trim();

  if (unit === null || name === "") return;

  const done =
    namingMode.value === "add"
      ? await acting("name", () => $fetch("/api/organization/units", { method: "POST", body: { name, parent: unit.id } }), formFailure)
      : await acting("name", () => $fetch(`/api/organization/units/${unit.id}`, { method: "PATCH", body: { name } }), formFailure);

  if (done) naming.value = false;
}

// --- A unit moved ---

const moving = ref(false);
const movingUnit = ref<UnitTreeRow | null>(null);
const moveDraft = reactive({ parent: "" });
const moveChanges = useOpenedWith(() => moveDraft, { open: moving });

// The units the one moving may stand under: those the reader edits under, outside its own subtree, each by its path.
const parentItems = computed<UnitChoiceItem[]>(() => {
  const unit = movingUnit.value;

  if (unit === null) return [];

  const below = subtree(unit.id);

  return (rows.value ?? []).filter((one) => one.mayEditUnder && !below.has(one.id)).map((one) => ({ label: pathText(one.id), value: String(one.id), ...unitLead(one) }));
});

// A unit's path from the highest unit the reader reaches.
function pathText(id: number): string {
  const path: string[] = [];
  let at = unitOf(id);

  while (at !== null) {
    path.unshift(at.name);
    at = at.parent === null || at.parent === undefined ? null : unitOf(at.parent);
  }

  return path.join(" › ");
}

function openMove(unit: UnitTreeRow): void {
  movingUnit.value = unit;
  moveDraft.parent = String(unit.parent ?? "");
  formFailure.value = "";
  moving.value = true;
}

async function saveMove(): Promise<void> {
  const unit = movingUnit.value;

  if (unit === null || moveDraft.parent === "") return;

  if (await acting("move", () => $fetch(`/api/organization/units/${unit.id}`, { method: "PATCH", body: { parent: Number(moveDraft.parent) } }), formFailure)) moving.value = false;
}

// --- A unit deleted ---

const removal = ref<{ id: number; name: string; parent: number | null } | null>(null);
const removalOpen = ref(false);

function openRemoval(unit: UnitTreeRow): void {
  removal.value = { id: unit.id, name: unit.name, parent: unit.parent ?? null };
  removalOpen.value = true;
}

// A unit gone hands the scope tree's choice to its parent where it stood chosen or above the one chosen, and a company
// gone to the screen's first organisation.
async function removed(): Promise<void> {
  const gone = removal.value;

  if (gone !== null && gone.parent === null) {
    await router.replace({ query: { ...route.query, [ORGANIZATION_KEY]: undefined, [UNIT_KEY]: undefined } });
  } else if (gone !== null && root.value !== null && subtree(gone.id).has(root.value)) {
    await router.replace(organizationNodeAddress(props.company.id, gone.parent === props.company.id ? null : gone.parent, route.query));
  }

  await settled();
}

onMounted(() => void read());
</script>
