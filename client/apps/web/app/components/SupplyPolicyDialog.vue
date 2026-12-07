<template>
  <!-- One supply policy written whole: the sources it allows, in the order a run falls through them, and the
       monthly cap on personal credits where the policy kind carries one (docs/web.md, 「System and organisation」, the
       supply tab; the settings' supply section). The allowed sources stand first in the layer's sortable list, each
       carried by the handle at its row's left: lifted and following the pointer while the others slide to make room,
       or with the handle focused Space or Enter picks it up and sets it down, the arrows move it a place and Escape
       puts it back. A source switched off and the end of the fall stand after them with only the handle's room. The
       order waits for the form's one save like everything else in it. The platform's form carries beside each source a second switch, whether a
       person's own setting may change it, and under the sources one more of it for the order (「System and
       organisation」, the
       credits tab). An organisation's form is handed what the platform makes available, and a source out of it
       stands with its switch off and disabled and the words saying the platform has it off; a source a layer above keeps
       open stands on and disabled, with the words saying so. Beside each allowed source stands one more switch,
       whether the policy keeps it open for every layer below it. One save at the foot
       sends the whole form, open only while it differs from what opened; the writer answers every refusal, which
       stands in the dialog. The person's own supply carries neither its own switch nor the one keeping it open, since
       the personal-account rule alone opens or closes it (docs/accounts.md, 「The personal-account rule」): it stands
       allowed in every policy, and the form only places it in the order. -->
  <SettingsDialog v-model:open="open" :title="props.title" :dirty="changes">
    <div class="flex flex-col divide-y divide-default">
      <SortableList
        :items="placed"
        :item-key="(one: PlacedRow) => one.source"
        :item-label="(one: PlacedRow) => sourceLabel(t, one.source)"
        :movable="(one: PlacedRow) => one.place !== null"
        :disabled="busy"
        tag="div"
        item-tag="div"
        list-class="flex flex-col divide-y divide-default"
        @move="(from: number, to: number) => movePlace(from, to)"
      >
        <template #row="{ item: one, index }">
          <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 py-3" :data-supply-policy-row="one.source">
            <SortableHandle :index="index" />
            <span class="flex min-w-0 grow basis-40 flex-col">
              <span class="text-sm" :class="isAllowed(one.source) ? 'text-highlighted' : 'text-muted'">{{ sourceLabel(t, one.source) }}</span>
              <span v-if="!isAvailable(one.source)" class="text-sm text-muted" data-supply-policy-platform-off>{{ $t("supply.label.platform_off") }}</span>
              <span v-else-if="isRequired(one.source)" class="text-sm text-muted" data-supply-policy-kept-above>{{ $t("supply.label.kept_open_above") }}</span>
            </span>
            <USwitch
              v-if="governed(one.source)"
              :model-value="bound.includes(one.source)"
              :disabled="!isAllowed(one.source)"
              :label="$t('supply.label.keep_open')"
              :aria-label="$t('supply.aria.source_keep_open', { name: sourceLabel(t, one.source) })"
              class="shrink-0"
              data-supply-policy-keep-open
              @update:model-value="(on: boolean) => setBound(one.source, on)"
            />
            <span v-if="governed(one.source)" class="flex shrink-0 items-center gap-2">
              <USwitch :model-value="isAllowed(one.source)" :disabled="!isAvailable(one.source) || isRequired(one.source)" :aria-label="$t('supply.aria.source_switch', { name: sourceLabel(t, one.source) })" @update:model-value="(on: boolean) => void toggle(one.source, on)" />
            </span>
            <USwitch
              v-if="props.overrides && one.source !== 'stop'"
              :model-value="overridable.includes(one.source)"
              :label="$t('supply.label.overridable')"
              :aria-label="$t('supply.aria.source_overridable', { name: sourceLabel(t, one.source) })"
              class="shrink-0"
              data-supply-policy-overridable
              @update:model-value="(on: boolean) => setOverridable(one.source, on)"
            />
          </div>
        </template>
      </SortableList>
      <div v-if="props.overrides" class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 py-3" data-supply-policy-row="order">
        <SortableHandle />
        <span class="flex min-w-0 grow basis-40 flex-col">
          <span class="text-sm text-highlighted">{{ $t("supply.label.order") }}</span>
        </span>
        <USwitch v-model="orderOverridable" :label="$t('supply.label.overridable')" :aria-label="$t('supply.aria.order_overridable')" class="shrink-0" data-supply-policy-overridable />
      </div>
    </div>

    <UFormField v-if="props.cap" :label="$t('supply.label.member_credit_cap')" name="cap">
      <UInput v-model="capWords" class="w-40 text-end tabular-nums" inputmode="numeric" :placeholder="$t('supply.label.cap_none')" :aria-label="$t('supply.label.member_credit_cap')" />
    </UFormField>

    <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || capBad" @click="void save()" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { POLICY_SOURCES, draftRows, sourceLabel } from "~/domain/supply";

import type { PolicyDraft, PolicyWrite } from "~/domain/supply";
import type { SupplySource } from "#shared/supply";

interface Props {
  title: string;
  // What the form opens with: the standing policy, or what is in force above where none stands.
  draft: PolicyDraft;
  // Whether this policy kind carries the per-person monthly cap on organisation credits.
  cap?: boolean;
  // Whether this policy kind says what a person's own setting may change: the platform's alone.
  overrides?: boolean;
  // Who writes the policy: the unit's, the person's or the platform's own route, as the caller holds it.
  send: (policy: PolicyWrite) => Promise<unknown>;
  // The sources the platform makes available to this policy, where the form is handed them: a source out of them is
  // off for every layer, and the form neither opens it nor keeps it. None handed, every source stands open.
  available?: readonly SupplySource[] | null;
  // The sources a layer above keeps open for this policy: each stands allowed, and its switch cannot close it.
  required?: readonly SupplySource[];
}

const props = withDefaults(defineProps<Props>(), { cap: true, overrides: false, available: null, required: () => [] });
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ saved: [] }>();

const { t } = useI18n();

const allowed = ref<SupplySource[]>([]);
const order = ref<SupplySource[]>([]);
const capWords = ref("");
const overridable = ref<SupplySource[]>([]);
const bound = ref<SupplySource[]>([]);
const orderOverridable = ref(false);
const busy = ref(false);
const failure = ref("");

// The form stands filled at each opening, and its opened-with values are read then, not before.
watch(open, (standing) => {
  if (!standing) return;

  allowed.value = props.draft.allowed.filter(isAvailable);
  order.value = props.draft.order.filter((one) => one === "stop" || isAvailable(one));
  for (const kept of props.required.filter((one) => isAvailable(one) && !allowed.value.includes(one))) toggle(kept, true);
  bound.value = props.draft.bound.filter((one) => governed(one) && allowed.value.includes(one));
  capWords.value = props.draft.memberCreditCredits === null ? "" : String(props.draft.memberCreditCredits);
  overridable.value = [...props.draft.overridable];
  orderOverridable.value = props.draft.orderOverridable;
  failure.value = "";
});

// Which sources a person may change is a set, compared whatever order its switches were thrown in.
const changes = useOpenedWith(
  () => ({ allowed: allowed.value.join(","), order: order.value.join(","), cap: capWords.value.trim(), overridable: [...overridable.value].sort().join(","), bound: [...bound.value].sort().join(","), orderOverridable: orderOverridable.value }),
  { open }
);

const rows = computed<SupplySource[]>(() => draftRows({ allowed: allowed.value, order: order.value }));

// A row of the form and the place it holds in the order the reader carries, or null where it holds none.
interface PlacedRow {
  source: SupplySource;
  place: number | null;
}

// Each row and its place: the sources switched on stand first, in that order, and hold the places a carry moves
// among; one switched off, the end of the fall and a source the platform keeps off stand after them and hold none,
// so the rows a carry moves stand as one run.
const placed = computed<PlacedRow[]>(() => {
  const carried = openRows();
  const rowsOf = rows.value.map((source) => {
    const at = carried.indexOf(source);

    return { source, place: at < 0 ? null : at };
  });

  return [...rowsOf.filter((one) => one.place !== null), ...rowsOf.filter((one) => one.place === null)];
});

// The form holds the order until its one save sends it, so a move is answered here and nowhere else: the rows the
// list moved between, by their places in the order, with one source set down on another's place; `stop` stays the
// end of the fall it is.
function movePlace(fromRow: number, toRow: number): void {
  const from = placed.value[fromRow]?.place ?? null;
  const to = placed.value[toRow]?.place ?? null;

  if (from === null || to === null) return;

  const next = openRows();
  const [taken] = next.splice(from, 1);

  if (taken === undefined) return;

  next.splice(to, 0, taken);
  order.value = [...next, "stop"];
}

function setOverridable(source: SupplySource, on: boolean): void {
  overridable.value = on ? [...overridable.value.filter((one) => one !== source), source] : overridable.value.filter((one) => one !== source);
}

function setBound(source: SupplySource, on: boolean): void {
  if (!governed(source)) return;

  bound.value = on ? [...bound.value.filter((one) => one !== source), source] : bound.value.filter((one) => one !== source);
}

function isRequired(source: SupplySource): boolean {
  return props.required.includes(source);
}

function isAvailable(source: SupplySource): boolean {
  return !governed(source) || props.available === null || props.available.includes(source);
}

// Whether the policy opens and closes the source and keeps it open: every source but the end of the fall and the
// person's own supply, which every policy allows.
function governed(source: SupplySource): boolean {
  return source !== "stop" && source !== "personal";
}

function isAllowed(source: SupplySource): boolean {
  return !governed(source) || allowed.value.includes(source);
}

function openRows(): SupplySource[] {
  return rows.value.filter((one) => one !== "stop" && isAllowed(one));
}

// A source switched on takes the last place among the allowed ones; switched off, it drops out of the order and
// its place is kept where it was for the time it comes back.
function toggle(source: SupplySource, on: boolean): void {
  if (!governed(source)) return;

  if (on) {
    allowed.value = [...allowed.value, source];
    order.value = [...openRows().filter((one) => one !== source), source, "stop"];
  } else {
    allowed.value = allowed.value.filter((one) => one !== source);
    bound.value = bound.value.filter((one) => one !== source);
    order.value = order.value.filter((one) => one !== source && one !== "stop").concat("stop");
  }
}

const capOk = computed(() => capWords.value.trim() === "" || /^[1-9][0-9]*$/.test(capWords.value.trim()));
const capBad = computed(() => props.cap === true && !capOk.value);

// The order a save writes: the sources switched on, in their order; for the platform's form the sources a person may
// switch on as well, after them, since a person's own order may hold any of them.
function writtenOrder(): SupplySource[] {
  return props.overrides ? rows.value.filter((one) => one !== "stop" && (isAllowed(one) || overridable.value.includes(one))) : openRows();
}

// A save that went through closes the form at once: what it held is saved, so closing asks nothing.
async function save(): Promise<void> {
  if (busy.value || !changes.dirty.value || capBad.value) return;

  busy.value = true;
  failure.value = "";
  try {
    await props.send({
      allowed: openRows(),
      order: [...writtenOrder(), "stop"],
      memberCreditCredits: capWords.value.trim() === "" ? null : Number(capWords.value.trim()),
      bound: POLICY_SOURCES.map((one) => one.value).filter((one) => governed(one) && bound.value.includes(one) && isAllowed(one)),
      overridable: POLICY_SOURCES.map((one) => one.value).filter((one) => overridable.value.includes(one)),
      orderOverridable: orderOverridable.value
    });

    emit("saved");
    open.value = false;
  } catch (error) {
    failure.value = failureText(error, t("supply.error.policy_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
