<template>
  <!-- A login or a key added to the logins-and-keys table (docs/web.md, the supply sections): its kind first, one the
       node cannot add standing disabled beside why. A subscription login goes on to the sign-in; a key is one of the
       reader's own secrets by name, a unit's key typed once, or a provider's key typed once. -->
  <SettingsDialog v-model:open="open" :title="$t('supply.title.credential_add')" :dirty="changes">
    <form id="supply-add-form" class="flex flex-col gap-4" data-supply-add @submit.prevent="void submit()">
      <UFormField :label="$t('supply.label.kind')" name="kind">
        <URadioGroup v-model="kind" :items="kinds" value-key="value" data-supply-add-kind />
      </UFormField>

      <template v-if="kind === 'key' && typeof props.node === 'number'">
        <UFormField :label="$t('supply.label.road')" name="road">
          <ChoiceSelect v-model="road" :items="roads" value-key="value" class="w-full" :aria-label="$t('supply.label.road')" />
        </UFormField>
        <UFormField required :label="$t('org_agents.label.name')" name="name" :help="$t('org_agents.label.name_note')">
          <UInput v-model="name" class="w-full" autocomplete="off" data-agent-key-name />
        </UFormField>
        <UFormField required :label="$t('org_agents.label.value')" name="value">
          <UInput v-model="value" class="w-full" type="password" autocomplete="off" data-agent-key-value />
        </UFormField>
      </template>

      <template v-else-if="kind === 'key' && props.node === 'me'">
        <UFormField :label="$t('supply.label.road')" name="road" :help="$t('supply.label.secret_note')">
          <ChoiceSelect v-model="road" :items="roads" value-key="value" class="w-full" :aria-label="$t('supply.label.road')" />
        </UFormField>
        <UFormField v-if="secretChoices.length > 0" required :label="$t('supply.label.secret')" name="secret">
          <ChoiceSelect v-model="secret" :items="secretChoices" value-key="value" class="w-full" :aria-label="$t('supply.label.secret')" />
        </UFormField>
        <SecretListFailure v-else-if="secretsFailure !== ''" :reason="secretsFailure" :reading="secretsReading" @retry="void loadSecrets()" />
        <!-- The field's own place is kept while the names are first read, so nothing jumps when the picker lands. -->
        <UFormField v-else-if="secretsReading && !secretsRead" :label="$t('supply.label.secret')" name="secret" data-supply-secrets-loading>
          <SkeletonStatus :label="$t('supply.status.secrets_loading')" class="flex">
            <SkeletonBar class="h-8 w-full rounded-md" />
          </SkeletonStatus>
        </UFormField>
        <UAlert v-else color="neutral" variant="subtle" :description="$t('supply.label.secrets_none')">
          <template #actions>
            <UButton size="xs" color="neutral" variant="link" :label="$t('supply.action.open_store')" @click="openStore" />
          </template>
        </UAlert>
      </template>

      <template v-else-if="kind === 'key'">
        <FailedRead v-if="providersFailure !== ''" :message="providersFailure" :reading="providersReading" @retry="void loadProviders()" />
        <SkeletonStatus v-else-if="providers === null" :label="$t('supply.status.loading')" class="flex">
          <SkeletonBar class="h-8 w-full rounded-md" />
        </SkeletonStatus>
        <UAlert v-else-if="providerChoices.length === 0" color="neutral" variant="subtle" :description="$t('supply.label.providers_keyed')" />
        <template v-else>
          <UFormField :label="$t('supply.label.road')" name="provider">
            <ChoiceSelect v-model="provider" :items="providerChoices" value-key="value" class="w-full" :aria-label="$t('supply.label.road')" />
          </UFormField>
          <UFormField required :label="$t('agents.label.provider_key')" name="value" :help="$t('agents.message.provider_key_hint')">
            <UInput v-model="value" class="w-full font-mono" type="password" autocomplete="off" spellcheck="false" data-provider-key-input />
          </UFormField>
        </template>
      </template>

      <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton v-if="kind === 'login'" :label="$t('supply.action.login_again')" :disabled="props.table.adds.login !== null" data-supply-add-login @click="signIn" />
      <UButton v-else type="submit" form="supply-add-form" :label="$t('common.action.add')" :loading="busy" :disabled="busy || props.table.adds.key !== null || !filled" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { useOwnSecretNames } from "~/domain/own-secret-names";
import { PERSON_NODE, organizationLinkAddress } from "~/domain/organization";
import { PROVIDER_KEYS_KEY } from "~/domain/provider-keys";
import { SUPPLY_ROADS } from "~/domain/supply";
import { addKeyRequest, providerWord } from "~/domain/supply-credentials";

import { secretNameIsPlain } from "#shared/secrets";

import type { ProviderFormView } from "#shared/axes";
import type { SupplyAddRefusal, SupplyKind, SupplyTable } from "#shared/supply-credentials";

interface Props {
  // Where the table stands: the reader's own node, the platform's or a unit's.
  node: "me" | "platform" | number;
  table: SupplyTable;
}

const props = defineProps<Props>();
const emit = defineEmits<{ saved: []; signIn: [] }>();

const { t } = useI18n();
const { names: secrets, reading: secretsReading, failure: secretsFailure, read: secretsRead, load: loadSecrets } = useOwnSecretNames("supply.error.secrets_read_failed");

const open = ref(false);
const busy = ref(false);
const failed = ref("");
const kind = ref<SupplyKind>("login");
const road = ref("claude");
const secret = ref("");
const name = ref("");
const value = ref("");
const provider = ref("");
const providers = ref<ProviderFormView[] | null>(null);
const providersReading = ref(false);
const providersFailure = ref("");

// The kind picked loses nothing when thrown away, so the question is asked over what was typed or picked under it.
const changes = useOpenedWith(() => ({ road: road.value, secret: secret.value, name: name.value, value: value.value, provider: provider.value }), { open });

const REFUSALS: Readonly<Record<SupplyAddRefusal, string>> = {
  "unit-login": "supply.label.add_own_login",
  "platform-login": "supply.label.add_own_login",
  "organisation-closed": "supply.label.add_closed",
  "read-only": "supply.label.add_read_only"
};

const kinds = computed(() =>
  (["login", "key"] as const).map((one) => {
    const refusal = props.table.adds[one];

    return {
      value: one,
      label: t(one === "login" ? "supply.label.kind_login" : "supply.label.kind_api_key"),
      description: refusal === null ? undefined : t(REFUSALS[refusal]),
      disabled: refusal !== null
    };
  })
);

const roads = computed(() => SUPPLY_ROADS.map((one) => ({ value: one.value, label: t(one.value === "claude" ? "supply.label.road_claude_key" : one.label) })));
const secretChoices = computed(() => secrets.value.map((one) => ({ value: one, label: one })));

// The providers reading a plain key file whose key is not kept yet, so no row of the table stands for them.
const unkeyed = computed(() =>
  (providers.value ?? []).filter((one) => one.keyFile !== null && secretNameIsPlain(one.keyFile) && !props.table.rows.some((row) => row.reference === `provider:${one.name}`))
);
const providerChoices = computed(() => unkeyed.value.map((one) => ({ value: one.name, label: providerWord(t, one.name) })));
const keyFile = computed(() => unkeyed.value.find((one) => one.name === provider.value)?.keyFile ?? "");

const filled = computed(() => {
  if (props.node === "me") return secret.value !== "";
  if (props.node === "platform") return keyFile.value !== "" && value.value.trim() !== "";

  // A secret's name is one plain file name, as the secret store takes it.
  return secretNameIsPlain(name.value.trim()) && value.value.trim() !== "";
});

async function loadProviders(): Promise<void> {
  providersReading.value = true;
  try {
    providers.value = await $fetch<ProviderFormView[]>("/api/provider-forms");
    providersFailure.value = "";
    provider.value = providerChoices.value[0]?.value ?? "";
    await changes.take();
  } catch (error) {
    providersFailure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    providersReading.value = false;
  }
}

function start(): void {
  kind.value = kinds.value.find((one) => !one.disabled)?.value ?? "login";
  road.value = "claude";
  secret.value = "";
  name.value = "";
  value.value = "";
  provider.value = "";
  providers.value = null;
  providersFailure.value = "";
  failed.value = "";
  open.value = true;
  if (props.node === "me") void loadSecrets();
  if (props.node === "platform") void loadProviders();
}

function signIn(): void {
  open.value = false;
  emit("signIn");
}

// The form with nothing to pick points at the secret store, the secrets tab at the reader's own link of the chain.
function openStore(): void {
  open.value = false;
  void navigateTo(organizationLinkAddress(PERSON_NODE, {}, "secrets"));
}

async function submit(): Promise<void> {
  if (busy.value || kind.value !== "key" || !filled.value) return;

  const { url, method, body } = addKeyRequest(props.node, { road: road.value, secret: secret.value, name: name.value, value: value.value, keyFile: keyFile.value });

  busy.value = true;
  failed.value = "";
  try {
    await $fetch(url, { method, body });
    value.value = "";
    open.value = false;
    if (props.node === "platform") await refreshNuxtData(PROVIDER_KEYS_KEY);
    emit("saved");
  } catch (error) {
    failed.value = failureText(error, t("supply.error.key_failed"));
  } finally {
    busy.value = false;
  }
}

defineExpose({ start });
</script>
