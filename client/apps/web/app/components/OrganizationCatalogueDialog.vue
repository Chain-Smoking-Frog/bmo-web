<template>
  <!-- One of a company's own lists written whole (docs/web.md, 「System and organisation」, the roles and kinds tab): every entry a
       row of its key and its name, taken away by its mark, and added at the foot; a key saved before stands
       read-only, since other units name the entry by it. The rows stand in the layer's sortable list: a row is carried
       by its handle, lifted and following the pointer while the others slide to make room, or with the handle focused
       Space or Enter picks it up and sets it down, the arrows move it a place and Escape puts it back. Nothing is
       written until its one save. -->
  <SettingsDialog v-model:open="open" :title="props.title" :dirty="changes">
    <UForm id="catalogue-form" :state="rows" class="flex flex-col gap-4" @submit="save">
      <SortableList
        :items="rows"
        :item-key="(row: Row) => row.id"
        :item-label="(row: Row) => row.name || row.key"
        :disabled="busy"
        tag="div"
        item-tag="div"
        list-class="flex flex-col gap-2"
        data-catalogue-rows
        @move="(from: number, to: number) => moveRow(from, to)"
      >
        <template #row="{ item: row, index: at }">
          <div class="flex min-w-0 items-center gap-2" data-catalogue-row>
            <SortableHandle :index="at" />
            <UInput :model-value="row.key" class="w-24 min-w-0 shrink sm:w-32" :disabled="row.saved" :aria-label="$t('catalogue.label.key')" :placeholder="$t('catalogue.label.key')" data-catalogue-key @update:model-value="(key: string) => (row.key = key)" />
            <UInput :model-value="row.name" class="min-w-0 flex-1" :aria-label="$t('catalogue.label.name')" :placeholder="$t('catalogue.label.name')" data-catalogue-name @update:model-value="(name: string) => (row.name = name)" />
            <UTooltip :text="$t('catalogue.action.remove', { name: row.name || row.key })">
              <UButton color="neutral" variant="ghost" icon="i-material-symbols-close" :aria-label="$t('catalogue.action.remove', { name: row.name || row.key })" data-catalogue-remove @click="rows.splice(at, 1)" />
            </UTooltip>
          </div>
        </template>
      </SortableList>
      <div class="flex justify-end">
        <UButton color="neutral" variant="subtle" icon="i-material-symbols-add" :label="$t('catalogue.action.add')" data-catalogue-add @click="addRow" />
      </div>
      <UAlert v-if="failure !== ''" color="error" variant="subtle" :description="failure" class="whitespace-pre-line" />
    </UForm>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
      <UButton type="submit" form="catalogue-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value" data-catalogue-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { movedOrder } from "~/domain/agents";

/** One entry of a list as it is written: its key and its name. */
export interface CatalogueEntry {
  key: string;
  name: string;
}

interface Props {
  title: string;
  // The list as it is saved, in the order it is shown.
  saved: readonly CatalogueEntry[];
  // Writes the list in the order shown, answering it as it now stands.
  write: (entries: CatalogueEntry[]) => Promise<unknown>;
}

const props = defineProps<Props>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });

const { t } = useI18n();

// A row of the form: a lasting id of its own so a row carried keeps its fields, and whether its key was saved.
interface Row extends CatalogueEntry {
  id: number;
  saved: boolean;
}

const rows = ref<Row[]>([]);
const busy = ref(false);
const failure = ref("");
let made = 0;

const written = computed(() => rows.value.map((row) => ({ key: row.key.trim(), name: row.name.trim() })));
const changes = useOpenedWith(() => written.value, { open });

// Every opening starts from the list as saved.
watch(open, (now) => {
  if (!now) return;

  rows.value = props.saved.map((entry) => ({ ...entry, id: made++, saved: true }));
  failure.value = "";
});

function addRow(): void {
  rows.value.push({ key: "", name: "", id: made++, saved: false });
}

// The list's items are the rows themselves, so a move's places are the rows' own.
function moveRow(from: number, to: number): void {
  rows.value = movedOrder(rows.value, from, to);
}

// The list written whole; a refusal keeps every row as written, with the reason under it.
async function save(): Promise<void> {
  if (!changes.dirty.value) return;

  busy.value = true;
  failure.value = "";
  try {
    await props.write(written.value);
    open.value = false;
    emit("saved");
  } catch (error) {
    failure.value = failureText(error, t("organization.error.failed"));
  } finally {
    busy.value = false;
  }
}
</script>
