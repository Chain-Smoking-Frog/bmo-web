<template>
  <!-- A row's roads, an agent's or a supervisor's (docs/web.md, 「Agent management screen」; the agency's
       docs/role-agents.md, 「An agent's roads」, and its docs/provider-order.md, 「A row's roads, in their order」): the
       roads in the order a run asks them, its own road first, each carried to another place by its drag handle or put
       first at once by its use-now button, which the next run then goes out on, its account chosen beside it where its
       provider holds logins, and taken away by its remove button; a road added at the end under them. A Claude Code road names the account it goes out on — a subscription login or an API key —
       so a list may run one subscription, one key, another subscription, another key. Each change is the agency's at
       once, one road at a time, and the list as it answers stands; the dialog's own save does not wait on it. -->
  <section class="flex min-w-0 flex-col gap-2" data-agent-roads :aria-busy="busy">
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.label.roads") }}</h3>
    <p class="text-sm text-muted">{{ $t("agents.message.roads_hint") }}</p>

    <SortableList
      v-if="roads.length > 0"
      :items="roads"
      :item-key="keyOf"
      :item-label="(road: unknown) => wordsOf(road as AgentRoadView)"
      class="rounded-md border border-default"
      data-agent-road-list
      @move="(from: number, to: number) => void moved(from, to)"
    >
      <template #item="{ item, index }">
        <div class="flex min-h-12 min-w-0 flex-wrap items-center gap-2 py-1 pe-1" :data-agent-road="index">
          <span class="text-sm tabular-nums text-muted">{{ index + 1 }}</span>
          <span class="min-w-0 flex-1 truncate text-sm text-highlighted" data-agent-road-words>{{ wordsOf(item as AgentRoadView) }}</span>
          <ChoiceSelect
            v-if="holdsAccounts((item as AgentRoadView).provider)"
            :model-value="(item as AgentRoadView).account ?? NONE"
            :items="accountItems"
            value-key="value"
            class="w-full min-w-0 sm:w-56"
            :disabled="busy"
            :aria-label="$t('agents.aria.road_account', { road: wordsOf(item as AgentRoadView) })"
            data-agent-road-account
            @update:model-value="(value: string) => void accountPicked(index, value)"
          />
          <UButton
            v-if="index > 0"
            size="sm"
            color="neutral"
            variant="soft"
            icon="i-material-symbols-bolt-outline"
            :label="$t('agents.action.road_use_now')"
            :aria-label="$t('agents.aria.road_use_now', { road: wordsOf(item as AgentRoadView) })"
            :disabled="busy"
            data-agent-road-use-now
            @click="void moved(index, 0)"
          />
          <IconButton
            size="sm"
            icon="i-material-symbols-close"
            :label="$t('agents.aria.road_remove', { road: wordsOf(item as AgentRoadView) })"
            :disabled="busy"
            data-agent-road-remove
            @click="void removed(index)"
          />
        </div>
      </template>
    </SortableList>
    <EmptyState v-else data-agent-roads-none :text="$t('agents.message.roads_none')" />

    <div class="flex min-w-0 flex-col gap-2 rounded-md border border-dashed border-default p-2" data-agent-road-new>
      <span class="text-sm text-muted">{{ $t("agents.label.road_new") }}</span>
      <RoadField v-model="draft" :line="props.line" :disabled="busy" />
      <UFormField v-if="holdsAccounts(draft.provider)" :label="$t('agents.label.road_account')" name="account">
        <ChoiceSelect v-model="draftAccount" :items="accountItems" value-key="value" class="w-full min-w-0" :disabled="busy" :aria-label="$t('agents.label.road_account')" data-agent-road-new-account />
      </UFormField>
      <div class="flex justify-end">
        <UButton size="sm" color="neutral" variant="soft" icon="i-material-symbols-add" :label="$t('agents.action.road_add')" :disabled="busy || draft.provider === '' || draft.model === ''" data-agent-road-add @click="void added()" />
      </div>
    </div>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error" data-agent-road-failed>{{ failed }}</p>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { emptyFallbackView } from "~/domain/agent-settings";
import { loginNumbers, loginText } from "#shared/claude-logins";

import type { AgentRoadView, RoadView } from "#shared/axes";
import type { FallbackView } from "#shared/types";

interface Props {
  // Whose roads these are: an agent's or a supervisor's, by its name.
  holder: "agent" | "supervisor";
  name: string;
  // The line the row's runs go out on, which a road must carry.
  line: string;
  roads: AgentRoadView[];
}

const props = defineProps<Props>();

// The roads as the agency answers them after each change.
const emit = defineEmits<{ changed: [roads: AgentRoadView[]] }>();

// The provider whose roads each name an account; every other provider names none.
const ACCOUNTS_PROVIDER = "claude-code";

// The choice that names no account and leaves it to a person's supply. A select takes no empty value, and no
// account's id holds a colon.
const NONE = ":none";

const { t } = useI18n();
const { data: fallback } = useFetch<FallbackView>("/api/fallback", { key: "fallback", lazy: true, server: false, default: emptyFallbackView });

const busy = ref(false);
const failed = ref("");
const roads = ref<AgentRoadView[]>([...props.roads]);
const draft = ref<RoadView>(emptyRoad());
const draftAccount = ref(NONE);

watch(
  () => props.roads,
  (next) => (roads.value = [...next])
);

// Every account the caller may name, each by the name the accounts list gives it; one that is off stands disabled.
const accountItems = computed(() => {
  const accounts = fallback.value?.accounts ?? [];
  const numbers = loginNumbers(accounts);

  return [
    { value: NONE, label: t("agents.label.road_account_none") },
    ...accounts.map((one) => ({ value: one.id, label: loginText(t, one.name, numbers.get(one.id)), disabled: !one.enabled }))
  ];
});

function holdsAccounts(provider: string): boolean {
  return provider === ACCOUNTS_PROVIDER;
}

function emptyRoad(): RoadView {
  return { provider: "", model: "", effort: null, thinking: null, answerTokens: null, advisor: null };
}

// A road's account by the name the accounts list gives it, its id where the list does not hold it.
function accountWords(account: string | null): string | null {
  if (account === null) return null;

  return accountItems.value.find((one) => one.value === account)?.label ?? account;
}

// A road by its provider, model, effort and account, which tell it from every other the row holds.
function wordsOf(road: AgentRoadView): string {
  return [road.provider, road.model, road.effort, road.advisor === null ? null : t("agents.label.road_advisor", { advisor: road.advisor }), accountWords(road.account)]
    .filter((part) => part !== null && part !== "")
    .join(" · ");
}

function keyOf(road: unknown): string {
  const held = road as AgentRoadView;

  return `${held.provider}/${held.account ?? ""}/${held.model}/${held.effort ?? ""}`;
}

async function changed(call: () => Promise<{ roads: AgentRoadView[] }>): Promise<void> {
  busy.value = true;
  failed.value = "";

  try {
    const answer = await call();

    roads.value = [...answer.roads];
    emit("changed", answer.roads);
  } catch (error) {
    failed.value = failureText(error, t("agents.error.road_failed"));
  } finally {
    busy.value = false;
  }
}

const at = (path = ""): string => `/api/${props.holder === "agent" ? "role-agents" : "supervisors"}/${encodeURIComponent(props.name)}/roads${path}`;

const picked = (value: string): string | null => (value === NONE ? null : value);

async function added(): Promise<void> {
  const road = draft.value;
  const account = holdsAccounts(road.provider) ? picked(draftAccount.value) : null;

  await changed(() =>
    $fetch<{ roads: AgentRoadView[] }>(at(), {
      method: "POST",
      body: { provider: road.provider, account, model: road.model, effort: road.effort, thinking: road.thinking, answerTokens: road.answerTokens, advisor: road.advisor }
    })
  );
  if (failed.value === "") {
    draft.value = emptyRoad();
    draftAccount.value = NONE;
  }
}

async function accountPicked(index: number, value: string): Promise<void> {
  await changed(() => $fetch<{ roads: AgentRoadView[] }>(at(`/${index}`), { method: "PATCH", body: { account: picked(value) } }));
  if (failed.value !== "") roads.value = [...props.roads];
}

async function removed(index: number): Promise<void> {
  await changed(() => $fetch<{ roads: AgentRoadView[] }>(at(`/${index}`), { method: "DELETE" }));
}

// The list stands in its new order at once, and goes back to the agency's where the move is refused.
async function moved(from: number, to: number): Promise<void> {
  const next = [...roads.value];
  const [road] = next.splice(from, 1);

  next.splice(to, 0, road!);
  roads.value = next;
  await changed(() => $fetch<{ roads: AgentRoadView[] }>(at(`/${from}/move`), { method: "POST", body: { to } }));
  if (failed.value !== "") roads.value = [...props.roads];
}
</script>
