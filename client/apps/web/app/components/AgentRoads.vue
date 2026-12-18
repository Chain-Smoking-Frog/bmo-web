<template>
  <!-- A supervisor's or a role agent's roads (docs/web.md, 「Agent management screen」, the supervisors; the agency's
       docs/role-agents.md, 「An agent's roads」, and its docs/provider-order.md, 「A row's roads, in their order」): the
       roads by rank, its own road first, each carried to another place by its drag handle, its credential chosen beside
       it where the owner may name one of its provider, its advisor chosen beside it on a provider that takes one, its
       model and the fields beside it changed in its row by its edit button, the provider fixed and the rest of the list
       held until that row is saved or cancelled, and taken away by its remove button; a road added at the end under
       them. A list that puts a road in use, a supervisor's, marks that road and carries on every other a use-now
       button, which leaves the rank as it is and which the next run then goes out on. A road names the credential it
       goes out on — a Claude account, a subscription login or an API key, on Claude Code, or a gateway road's key —
       from those the agency answers the row's owner may name (the agency's docs/supply.md, 「A road naming a
       credential」), so a list may run one subscription, one key, another subscription, another key. Each change is the
       agency's at once, one road at a time, and the list as it answers stands; the dialog's own save does not wait on
       it. A list that takes no change stands with its controls disabled, with no drag handle and no road to add. -->
  <section class="flex min-w-0 flex-col gap-2" data-agent-roads :aria-busy="busy">
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.label.roads") }}</h3>
    <p class="whitespace-pre-line break-keep text-sm text-muted">{{ props.inUse === null ? $t("agents.message.agent_roads_hint") : $t("agents.message.roads_hint") }}</p>

    <SortableList
      v-if="roads.length > 0"
      :items="roads"
      :item-key="keyOf"
      :item-label="(road: unknown) => wordsOf(road as AgentRoadView)"
      :movable="() => !props.disabled && editing === null"
      :disabled="busy"
      class="rounded-md border border-default"
      data-agent-road-list
      @move="(from: number, to: number) => void moved(from, to)"
    >
      <template #item="{ item, index }">
        <div class="flex min-h-12 min-w-0 flex-wrap items-center gap-2 py-1 pe-1" :data-agent-road="index">
          <span class="text-sm tabular-nums text-muted">{{ index + 1 }}</span>
          <span class="min-w-0 flex-1 truncate text-sm text-highlighted" data-agent-road-words>{{ wordsOf(item as AgentRoadView) }}</span>
          <!-- The road's choices: under the words from the small breakpoint up, so the words are not cut; on a phone before the buttons. -->
          <div v-if="editing !== null && editing.index === index" class="flex w-full min-w-0 flex-col gap-2 py-1 pe-2 sm:order-last sm:ps-4" data-agent-road-editor>
            <RoadField v-model="editing.road" :line="props.line" whole provider-fixed :disabled="busy" :runs-as-owner="props.runsAsOwner" :supply="props.supply" />
            <div class="flex justify-end gap-2">
              <UButton size="sm" color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="busy" data-agent-road-cancel @click="closed()" />
              <UButton size="sm" :label="$t('common.action.save')" :loading="busy" data-agent-road-save @click="void saved()" />
            </div>
          </div>
          <div v-else-if="takesAdvisor(item as AgentRoadView) || namesCredential(item as AgentRoadView)" class="flex w-full min-w-0 flex-col gap-2 sm:order-last sm:flex-row sm:items-center sm:ps-4">
            <div v-if="takesAdvisor(item as AgentRoadView)" class="flex min-w-0 items-center gap-2" data-agent-road-advisor>
              <span class="shrink-0 text-sm text-muted">{{ $t("agents.label.advisor") }}</span>
              <ChoiceSelect
                :model-value="advisorShown((item as AgentRoadView).advisor)"
                :items="advisorItems(item as AgentRoadView)"
                value-key="value"
                class="min-w-0 flex-1 sm:w-56 sm:flex-initial"
                :loading="held.stateOf((item as AgentRoadView).provider).value.reading"
                :disabled="locked"
                :aria-label="$t('agents.aria.road_advisor', { road: wordsOf(item as AgentRoadView) })"
                @update:model-value="(value: string) => void roadPatched(index, { advisor: advisorPicked(value) })"
              />
            </div>
            <ChoiceSelect
              v-if="namesCredential(item as AgentRoadView)"
              :model-value="(item as AgentRoadView).account ?? NONE"
              :items="credentialItems((item as AgentRoadView).provider, (item as AgentRoadView).account)"
              value-key="value"
              class="w-full min-w-0 sm:w-56"
              :disabled="locked"
              :aria-label="$t('agents.aria.road_account', { road: wordsOf(item as AgentRoadView) })"
              data-agent-road-account
              @update:model-value="(value: string) => void roadPatched(index, { account: picked(value) })"
            />
          </div>
          <UBadge v-if="index === inUse" class="ms-auto" color="primary" variant="soft" :label="$t('agents.label.road_in_use')" data-agent-road-in-use />
          <UButton
            v-else-if="inUse !== null"
            class="ms-auto"
            size="sm"
            color="neutral"
            variant="soft"
            icon="i-material-symbols-bolt-outline"
            :label="$t('agents.action.road_use_now')"
            :aria-label="$t('agents.aria.road_use_now', { road: wordsOf(item as AgentRoadView) })"
            :disabled="locked"
            data-agent-road-use-now
            @click="void used(index)"
          />
          <!-- The button's tooltip box takes no class of the button's, so the room before it is its holder's. -->
          <span class="inline-flex" :class="{ 'ms-auto': inUse === null }">
            <IconButton
              v-if="!props.disabled"
              size="sm"
              icon="i-material-symbols-edit-outline"
              :label="$t('agents.aria.road_edit', { road: wordsOf(item as AgentRoadView) })"
              :disabled="locked"
              data-agent-road-edit
              @click="opened(index)"
            />
            <IconButton
              size="sm"
              icon="i-material-symbols-close"
              :label="$t('agents.aria.road_remove', { road: wordsOf(item as AgentRoadView) })"
              :disabled="locked"
              data-agent-road-remove
              @click="void removed(index)"
            />
          </span>
        </div>
      </template>
    </SortableList>
    <EmptyState v-else data-agent-roads-none :text="props.emptyText ?? $t('agents.message.roads_none')" />

    <!-- A supervisor that runs as the owner's own user, holding a road on a provider whose engine is not the owner's:
         any road of the list may answer its sends. -->
    <p v-for="outside in outsideProviders" :key="outside" role="note" class="whitespace-pre-line break-words break-keep text-sm text-warning">{{ $t("agents.message.road_outside_owner", { provider: outside }) }}</p>

    <div v-if="!props.disabled" class="flex min-w-0 flex-col gap-2 rounded-md border border-dashed border-default p-2" data-agent-road-new>
      <span class="text-sm text-muted">{{ $t("agents.label.road_new") }}</span>
      <RoadField v-model="draft" :line="props.line" :disabled="busy" :runs-as-owner="props.runsAsOwner" :supply="props.supply" />
      <UFormField v-if="credentialsOf(draft.provider).length > 0" :label="$t('agents.label.road_account')" name="account">
        <ChoiceSelect v-model="draftAccount" :items="credentialItems(draft.provider, null)" value-key="value" class="w-full min-w-0" :disabled="busy" :aria-label="$t('agents.label.road_account')" data-agent-road-new-account />
      </UFormField>
      <div class="flex justify-end">
        <UButton size="sm" color="neutral" variant="soft" icon="i-material-symbols-add" :label="$t('agents.action.road_add')" :disabled="locked || draft.provider === '' || draft.model === ''" data-agent-road-add @click="void added()" />
      </div>
    </div>

    <p v-if="modelsFailure !== null" role="alert" class="break-words text-sm text-error">{{ modelsFailure }}</p>
    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error" data-agent-road-failed>{{ failed }}</p>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { advisorChoices, advisorPicked, advisorShown, useProviderModels, useProviders } from "~/domain/axes";
import { credentialLabel, credentialNumbers, credentialOwner, credentialReason } from "~/domain/credentials";

import type { AgentRoadView, RoadView } from "#shared/axes";
import type { CredentialView, CredentialsView } from "#shared/credentials";
import type { RoadSupply } from "~/domain/own-agents";

interface Props {
  // Where the changes of this list go: the roads of its supervisor or of its agent.
  url: string;
  // The line the row's runs go out on, which a road must carry.
  line: string;
  roads: AgentRoadView[];
  // The place in `roads` of the road in use, null for a list that puts no road in use.
  inUse?: number | null;
  // Whether the supervisor runs as the owner's own user on this machine.
  runsAsOwner?: boolean;
  // The person the row is filed under, whose credentials its roads may name where an administrator reads another
  // person's row; none for the reader's own rows and the platform's.
  account?: number | null;
  // Whether the list takes no change.
  disabled?: boolean;
  // What an empty list says, where it stands for something else than no road.
  emptyText?: string;
  // What the reader's supply allows the road added, for their own agent's list.
  supply?: RoadSupply | null;
}

const props = withDefaults(defineProps<Props>(), { inUse: null, runsAsOwner: false, account: null, disabled: false, emptyText: undefined, supply: null });

// The roads, and the place of the one in use, as the agency answers them after each change; and whether the open row
// holds a change not saved, which the form around the list asks about before it closes.
const emit = defineEmits<{ changed: [roads: AgentRoadView[], roadInUse: number | null]; unsaved: [held: boolean] }>();

// The choice that names no credential and leaves it to the supply. No credential's reference starts with a colon: an
// account's id holds none, and a key's starts with `key:`.
const NONE = ":none";

// The fields of a standing road its open row changes.
const EDITABLE = ["model", "effort", "thinking", "answerTokens", "advisor"] as const;

// The owners a credential's group stands under, in the order the groups stand.
const OWNER_ORDER: readonly CredentialView["owner"][] = ["person", "unit", "none"];

const ownerAccount = computed(() => props.account ?? null);
const { t } = useI18n();
const { data: credentials } = useFetch<CredentialsView>("/api/credentials", {
  key: computed(() => (ownerAccount.value !== null ? `credentials-account-${ownerAccount.value}` : "credentials-own")),
  query: computed(() => (ownerAccount.value !== null ? { account: ownerAccount.value } : {})),
  lazy: true,
  server: false,
  default: () => ({ holder: "person" as const, items: [] })
});

const { data: providers } = useProviders();
const held = useProviderModels();
const busy = ref(false);
// The road whose row is open for a change, by its place, with the copy its fields hold.
const editing = ref<{ index: number; road: RoadView } | null>(null);
const locked = computed(() => busy.value || props.disabled || editing.value !== null);
const failed = ref("");
const roads = ref<AgentRoadView[]>([...props.roads]);
const inUse = ref(props.inUse);
const draft = ref<RoadView>(emptyRoad());
const draftAccount = ref(NONE);

// The fields of the open row that differ from the standing road, a field let go as null.
const moves = computed(() => {
  const open = editing.value;

  if (open === null) return {};

  const standing = roads.value[open.index]!;

  return Object.fromEntries(EDITABLE.filter((field) => open.road[field] !== standing[field]).map((field) => [field, open.road[field]]));
});

watch(
  () => Object.keys(moves.value).length > 0,
  (held) => emit("unsaved", held)
);

onBeforeUnmount(() => emit("unsaved", false));

// An open row is held by its place, so it closes where the list arrives with another road there.
watch(
  () => props.roads,
  (next) => {
    const place = editing.value?.index;

    if (place !== undefined && (next[place] === undefined || keyOf(next[place]) !== keyOf(roads.value[place]))) editing.value = null;
    roads.value = [...next];
  }
);

watch(
  () => props.inUse,
  (next) => (inUse.value = next)
);

// The words of the listed roads' providers whose engine is not the owner's own, for a supervisor that runs as the
// owner's user; none otherwise, and none while the provider list is not read.
const outsideProviders = computed(() =>
  props.runsAsOwner ? (providers.value ?? []).filter((one) => !one.ownersEngine && roads.value.some((road) => road.provider === one.name)).map((one) => one.label) : []
);

// A credential chosen for the new road is its provider's alone, so another provider chosen lets it go.
watch(
  () => draft.value.provider,
  () => (draftAccount.value = NONE)
);

// The models of each provider the list holds are read once, for its roads' advisor choices.
watch(
  () => roads.value.map((road) => road.provider),
  (names) => names.forEach((name) => void held.read(name, (error) => failureText(error, t("agents.error.provider_models_read_failed")))),
  { immediate: true }
);

const modelsFailure = computed(() => roads.value.map((road) => held.stateOf(road.provider).value.failure).find((failure) => failure !== null) ?? null);

const providerOf = (name: string) => providers.value?.find((one) => one.name === name);

function takesAdvisor(road: AgentRoadView): boolean {
  return providerOf(road.provider)?.takesAdvisor === true;
}

function advisorItems(road: AgentRoadView) {
  return advisorChoices(t, providerOf(road.provider), held.stateOf(road.provider).value.view, road.advisor);
}

const numbers = computed(() => credentialNumbers(credentials.value.items, credentials.value.holder));

// The credentials of one provider the row's owner may name.
function credentialsOf(provider: string): CredentialView[] {
  return credentials.value.items.filter((one) => one.provider === provider);
}

// Whether a road carries the select of its credential: its provider has one the owner may name, or it names one the
// read no longer holds.
function namesCredential(road: AgentRoadView): boolean {
  return credentialsOf(road.provider).length > 0 || road.account !== null;
}

// The choices of a road's credential: the leave-it-to-supply choice first, then those of its provider under their
// owner's group, each by its label; one a road may not go out on now stands disabled with its reason in its label,
// which a phone reads as well as a desk, at full strength so the reason reads. One the road names that the read no
// longer holds stands by its reference.
function credentialItems(provider: string, named: string | null) {
  const own = credentialsOf(provider);
  const groups = OWNER_ORDER.flatMap((owner) => {
    const ofOwner = own.filter((one) => one.owner === owner);
    const units = [...new Set(ofOwner.map((one) => one.ownerUnit))];

    return units.map((unit) => ofOwner.filter((one) => one.ownerUnit === unit));
  }).filter((group) => group.length > 0);
  const missing = named !== null && !own.some((one) => one.reference === named);

  return [
    [{ value: NONE, label: t("agents.label.road_account_none") }, ...(missing ? [{ value: named, label: named }] : [])],
    ...groups.map((group) => [
      { type: "label" as const, label: credentialOwner(t, group[0]!) },
      ...group.map((one) => {
        const label = credentialLabel(t, one, numbers.value, false);
        const reason = credentialReason(t, one);

        return reason === null ? { value: one.reference, label } : { value: one.reference, label: `${label} · ${reason}`, disabled: true, class: "data-disabled:opacity-100 text-muted" };
      })
    ])
  ];
}

function emptyRoad(): RoadView {
  return { provider: "", model: "", effort: null, thinking: null, answerTokens: null, advisor: null };
}

// A road's credential by its label, its reference where the read does not hold it.
function accountWords(account: string | null): string | null {
  if (account === null) return null;

  const held = credentials.value.items.find((one) => one.reference === account);

  return held === undefined ? account : credentialLabel(t, held, numbers.value, false);
}

// A road by its provider, model, effort and account, which tell it from every other the row holds, and its advisor where
// no select beside them shows it.
function wordsOf(road: AgentRoadView): string {
  const advisor = road.advisor === null || takesAdvisor(road) ? null : t("agents.label.road_advisor", { advisor: road.advisor });

  return [road.provider, road.model, road.effort, advisor, accountWords(road.account)]
    .filter((part) => part !== null && part !== "")
    .join(" · ");
}

function keyOf(road: unknown): string {
  const held = road as AgentRoadView;

  return `${held.provider}/${held.account ?? ""}/${held.model}/${held.effort ?? ""}`;
}

interface RoadsAnswer {
  roads: AgentRoadView[];
  roadInUse: number | null;
}

async function changed(call: () => Promise<RoadsAnswer>): Promise<void> {
  busy.value = true;
  failed.value = "";

  try {
    const answer = await call();

    roads.value = [...answer.roads];
    inUse.value = answer.roadInUse;
    emit("changed", answer.roads, answer.roadInUse);
  } catch (error) {
    failed.value = failureText(error, t("agents.error.road_failed"));
  } finally {
    busy.value = false;
  }
}

const at = (path = ""): string => `${props.url}${path}`;

const picked = (value: string): string | null => (value === NONE ? null : value);

async function added(): Promise<void> {
  const road = draft.value;
  const account = credentialsOf(road.provider).length > 0 ? picked(draftAccount.value) : null;

  await changed(() =>
    $fetch<RoadsAnswer>(at(), {
      method: "POST",
      body: { provider: road.provider, account, model: road.model, effort: road.effort, thinking: road.thinking, answerTokens: road.answerTokens, advisor: road.advisor }
    })
  );
  if (failed.value === "") {
    draft.value = emptyRoad();
    draftAccount.value = NONE;
  }
}

async function roadPatched(index: number, part: { account: string | null } | { advisor: string | null }): Promise<void> {
  await changed(() => $fetch<RoadsAnswer>(at(`/${index}`), { method: "PATCH", body: part }));
  if (failed.value !== "") roads.value = [...props.roads];
}

function opened(index: number): void {
  failed.value = "";
  editing.value = { index, road: { ...roads.value[index]! } };
}

function closed(): void {
  failed.value = "";
  editing.value = null;
}

// The change names the fields that moved alone; the route refuses one that names none.
async function saved(): Promise<void> {
  const { index } = editing.value!;
  const part = moves.value;

  if (Object.keys(part).length > 0) {
    await changed(() => $fetch<RoadsAnswer>(at(`/${index}`), { method: "PATCH", body: part }));
    if (failed.value !== "") return;
  }

  closed();
}

async function used(index: number): Promise<void> {
  await changed(() => $fetch<RoadsAnswer>(at(`/${index}/use`), { method: "POST" }));
}

async function removed(index: number): Promise<void> {
  await changed(() => $fetch<RoadsAnswer>(at(`/${index}`), { method: "DELETE" }));
}

// The list stands in its new order at once, and goes back to the agency's where the move is refused.
async function moved(from: number, to: number): Promise<void> {
  const next = [...roads.value];
  const held = inUse.value === null ? null : next[inUse.value]!;
  const [road] = next.splice(from, 1);

  next.splice(to, 0, road!);
  roads.value = next;
  if (held !== null) inUse.value = next.indexOf(held);
  await changed(() => $fetch<RoadsAnswer>(at(`/${from}/move`), { method: "POST", body: { to } }));
  if (failed.value !== "") {
    roads.value = [...props.roads];
    inUse.value = props.inUse;
  }
}
</script>
