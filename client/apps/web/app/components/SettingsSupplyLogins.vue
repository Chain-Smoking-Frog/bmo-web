<template>
  <!-- The reader's own supply logins and keys (docs/web.md, 「System and organisation」, the supply page with the reader's
       own node chosen): their own Claude logins and keys, each with its switch and what it can do now. No credential
       and no secret value stands on this screen: what a row says of a key is its name. -->
  <div class="flex flex-col gap-6">
    <p class="text-sm text-muted">{{ $t("supply.label.note") }}</p>

    <div v-if="logins === null && failure === ''" class="flex flex-col gap-6" aria-busy="true">
      <ContentSkeleton v-for="group in 2" :key="group" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
        <div class="flex items-center gap-4 py-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-1/2" />
          </div>
          <SkeletonBar class="h-5 w-9 shrink-0 rounded-full" />
        </div>
      </ContentSkeleton>
    </div>

    <div v-else-if="logins === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="load" />
    </div>

    <template v-else>
      <SettingsGroup :title="$t('supply.title.logins')">
        <template #aside>
          <UTooltip :text="$t('supply.action.login_add')">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-add" :aria-label="$t('supply.action.login_add')" :disabled="busy !== ''" @click="openSignIn(null)" />
          </UTooltip>
        </template>

        <EmptyState v-if="shownLogins.length === 0" :text="$t('supply.label.logins_none')" />
        <div v-else class="flex flex-col divide-y divide-default">
          <div v-for="one in shownLogins" :key="one.id" class="flex min-w-0 items-center gap-x-2">
            <SettingsRow class="min-w-0 flex-1" :label="labelOf(one)" :data-supply-login="one.id">
              <template #description>
                <span class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                  <span :class="loginStatus(t, one, now).tone">{{ loginStatus(t, one, now).label }}</span>
                </span>
              </template>
              <UDropdownMenu :items="loginMenu(one)" :content="{ align: 'end' }">
                <UTooltip :text="$t('common.aria.menu_of', { name: labelOf(one) })">
                  <UButton color="neutral" variant="ghost" size="xs" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: labelOf(one) })" />
                </UTooltip>
              </UDropdownMenu>
              <USwitch :model-value="one.enabled" :loading="busy === `login:${one.id}`" :disabled="busy !== ''" :aria-label="$t('supply.aria.login_switch', { name: labelOf(one) })" @update:model-value="(on: boolean) => void setLogin(one, on)" />
            </SettingsRow>
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup :title="$t('supply.title.keys')">
        <template #aside>
          <UTooltip :text="$t('supply.action.key_add')">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-add" :aria-label="$t('supply.action.key_add')" :disabled="busy !== ''" @click="openKeyAdd" />
          </UTooltip>
        </template>

        <!-- The reader's Anthropic API keys stand first, each a Claude account of theirs at the agency that holds no
             login and no place among the keys, so it carries no handle, only the room one takes. The gateway keys
             follow grouped by provider in the layer's sortable list, and a key moves among its own provider's
             keys alone: carried by its handle, lifted and following the pointer while the others slide to make room,
             or with the handle focused Space or Enter picks it up and sets it down, the arrows move it a place and
             Escape puts it back. Where it lands is written at once. -->
        <EmptyState v-if="shownKeys.length === 0 && claudeKeys.length === 0" :text="$t('supply.label.keys_none')" />
        <div v-else class="flex flex-col divide-y divide-default">
          <div v-for="one in claudeKeys" :key="one.id" class="flex min-w-0 items-center gap-x-2">
            <SortableHandle v-if="shownKeys.length > 0" />
            <SettingsRow class="min-w-0 flex-1" :label="claudeKeyLabel(one)" :data-supply-key="claudeKeyLabel(one)" data-supply-claude-key>
              <template #description>
                <span class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                  <span class="text-muted">{{ roadLabel(t, CLAUDE_KEY_ROAD) }}</span>
                  <span :class="accountKeyStatus(t, one, now).tone">{{ accountKeyStatus(t, one, now).label }}</span>
                </span>
              </template>
              <IconButton size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy !== ''" @click="removeClaudeKey(one)" />
              <USwitch :model-value="one.enabled" :loading="busy === `login:${one.id}`" :disabled="busy !== ''" :aria-label="$t('supply.aria.key_switch', { name: claudeKeyLabel(one) })" @update:model-value="(on: boolean) => void setLogin(one, on, 'supply.error.key_failed')" />
            </SettingsRow>
          </div>
          <SortableList
            v-if="shownKeys.length > 0"
            :items="shownKeys"
          :item-key="(one: PersonalSupplyKey) => one.id"
          :item-label="(one: PersonalSupplyKey) => one.secret"
          :group-of="(one: PersonalSupplyKey) => one.road"
          :disabled="busy !== ''"
          tag="div"
          item-tag="div"
          list-class="flex flex-col divide-y divide-default"
          @move="(from: number, to: number) => moveKeyPlace(from, to)"
        >
          <template #row="{ item: one, index }">
            <div class="flex min-w-0 items-center gap-x-2">
              <SortableHandle :index="index" />
              <SettingsRow class="min-w-0 flex-1" :label="one.secret" :data-supply-key="one.secret">
                <template #description>
                  <span class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                    <span class="text-muted">{{ roadLabel(t, one.road) }}</span>
                    <span :class="keyStatus(t, one).tone">{{ keyStatus(t, one).label }}</span>
                  </span>
                </template>
                <IconButton size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy !== ''" @click="removeKey(one)" />
                <USwitch :model-value="one.enabled" :loading="busy === `key:${one.id}`" :disabled="busy !== ''" :aria-label="$t('supply.aria.key_switch', { name: one.secret })" @update:model-value="(on: boolean) => void setKey(one, on)" />
              </SettingsRow>
            </div>
          </template>
          </SortableList>
        </div>
      </SettingsGroup>

      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-supply-failure>{{ failure }}</p>
    </template>

    <!-- The sign-in the agency runs on the reader's own node (docs/web.md, 「Settings」, the supply section): the
         address opens in the reader's browser, the code that page shows comes back, and closing gives it up. -->
    <SettingsDialog v-model:open="signingIn" :title="$t('agents.title.sign_in', { name: signInName })" :dirty="signInChanges" @update:open="(standing: boolean) => { if (!standing) void giveUpSignIn(); }">
      <p class="text-sm text-toned">{{ $t("agents.message.sign_in_steps") }}</p>
      <!-- The reader's server space still being prepared: the start is asked again on its own, and goes on once it answers. -->
      <p v-if="signInPreparing" role="status" class="flex items-center gap-2 break-keep text-sm text-toned" data-sign-in-space-preparing>
        <UIcon name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
        <span>{{ $t("supply.status.space_preparing") }}</span>
      </p>
      <UButton v-if="signInUrl !== ''" :to="signInUrl" target="_blank" rel="noopener noreferrer" external color="neutral" variant="outline" icon="i-material-symbols-open-in-new" class="self-start" :label="$t('agents.action.open_sign_in')" data-sign-in-open />
      <UFormField required v-if="signInId !== ''" :label="$t('agents.label.sign_in_code')" name="code">
        <UInput v-model="signInCode" class="w-full font-mono" autocomplete="off" spellcheck="false" :placeholder="$t('agents.placeholder.sign_in_code')" :aria-label="$t('agents.label.sign_in_code')" data-sign-in-code />
      </UFormField>
      <p v-if="signInFailed !== ''" role="alert" class="break-words text-sm text-error">{{ signInFailed }}</p>

      <template #footer="{ close }">
        <UButton :label="$t('common.action.close')" color="neutral" variant="ghost" @click="close()" />
        <UButton v-if="signInId !== ''" :label="$t('agents.action.sign_in_finish')" :loading="busy === 'sign-in'" :disabled="busy !== '' || signInCode.trim() === ''" @click="finishSignIn" />
      </template>
    </SettingsDialog>

    <!-- A login's name: the one the screens call it by, which the reader chooses. -->
    <SettingsDialog v-model:open="renaming" :title="$t('supply.title.login_rename')" :dirty="renameChanges">
      <form id="supply-login-rename-form" class="flex flex-col gap-4" @submit.prevent="void saveRename()">
        <UFormField :label="$t('common.label.name')" name="name" required>
          <UInput v-model="renameName" class="w-full" autofocus autocomplete="off" :maxlength="NAME_LIMIT" :aria-label="$t('common.label.name')" data-supply-login-name />
        </UFormField>
        <p v-if="renameTaken" role="alert" class="break-words text-sm text-error" data-supply-login-name-taken>{{ $t("supply.error.login_name_taken") }}</p>
        <p v-if="renameFailed !== ''" role="alert" class="break-words text-sm text-error">{{ renameFailed }}</p>
      </form>

      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
        <UButton type="submit" form="supply-login-rename-form" :label="$t('common.action.save')" :loading="busy === 'login-rename'" :disabled="busy !== '' || !renameSavable" />
      </template>
    </SettingsDialog>

    <!-- A key added: the provider, and one of the reader's own secrets picked by name — the reason the list
         cannot be read in its place, or the way to the secret store where their space holds none yet. The
         value never passes through this form. -->
    <SettingsDialog v-model:open="addingKey" :title="$t('supply.title.key_add')" :dirty="keyChanges">
      <form id="supply-key-form" class="flex flex-col gap-4" @submit.prevent="void addKey()">
        <UFormField :label="$t('supply.label.road')" name="road" :help="$t('supply.label.secret_note')">
          <ChoiceSelect v-model="keyRoad" :items="roadItems" value-key="value" class="w-full" :aria-label="$t('supply.label.road')" />
        </UFormField>

        <UFormField required v-if="secretChoices.length > 0" :label="$t('supply.label.secret')" name="secret">
          <ChoiceSelect v-model="keySecret" :items="secretChoices" value-key="value" class="w-full" :aria-label="$t('supply.label.secret')" />
        </UFormField>
        <SecretListFailure v-else-if="secretsFailure !== ''" :reason="secretsFailure" :reading="secretsReading" @retry="void loadSecrets()" />
        <!-- The names are still on their way for the first time: the field's own place is kept by the shared
             busy status, so nothing jumps when the picker lands. A re-read keeps what stands and spins on the
             control that asked for it. -->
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

        <p v-if="keyFailed !== ''" role="alert" class="break-words text-sm text-error">{{ keyFailed }}</p>
      </form>

      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
        <UButton type="submit" form="supply-key-form" :label="$t('common.action.add')" :loading="busy === 'key-add'" :disabled="busy !== '' || keySecret === '' || secretChoices.length === 0 || !keyChanges.dirty.value" />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { useConfirm } from "~/domain/confirm";
import { startWhenReady } from "~/domain/sign-in-wait";
import { movedOrder } from "~/domain/agents";
import { PERSON_NODE, organizationLinkAddress } from "~/domain/organization";
import { useOwnSecretNames } from "~/domain/own-secret-names";
import { accountKeyStatus, keyStatus, loginStatus, roadLabel, SUPPLY_ROADS } from "~/domain/supply";

import { loginNumbers, loginText, nextLoginNumber } from "#shared/claude-logins";

import type { PersonalSupplyKey } from "#shared/supply";
import type { ClaudeAccountView, ClaudeLoginStarted, FallbackView } from "#shared/types";
import type { DropdownMenuItem } from "@nuxt/ui";

// The reader's own logins and keys, read as the section opens and written one at a time (docs/web.md,
// 「System and organisation」, the supply page with the reader's own node chosen): the logins and the keys are read
// together, while the secret names a key is picked from are read apart, a failure there standing only where a name
// would be picked. Every refusal is the agency's, said by the pack's sentence for its code; nothing is decided here.

const { t } = useI18n();
const confirm = useConfirm();

const logins = ref<ClaudeAccountView[] | null>(null);
const keys = ref<PersonalSupplyKey[] | null>(null);
const { names: secrets, reading: secretsReading, failure: secretsFailure, read: secretsRead, load: loadSecrets } = useOwnSecretNames("supply.error.secrets_read_failed");
const failure = ref("");
const reading = ref(false);
const busy = ref("");
// The minute the section opened, counted from for a login resting under its window's reset; the section is read
// afresh every time it opens, so it never needs to tick.
const now = Math.floor(Date.now() / 1000);

// Logins walk in their own order; keys stand grouped by provider, each in its provider's order. An Anthropic API key of
// the reader's is a Claude account at the agency with no login, so it stands among the keys rather than the logins.
const shownLogins = computed(() => (logins.value ?? []).filter((one) => one.credentialKind !== "api-key").sort((one, other) => one.place - other.place));
const claudeKeys = computed(() => (logins.value ?? []).filter((one) => one.credentialKind === "api-key"));
const shownKeys = computed(() => (keys.value ?? []).slice().sort((one, other) => (one.road === other.road ? one.place - other.place : one.road.localeCompare(other.road))));

// What the screen calls one of the reader's logins: its number counted once over their own list, so no two rows read
// alike, never the number the agency put in its name, which counts every other account's logins among them
// (docs/web.md, 「System and organisation」, the supply tab).
const ownNumbers = computed(() => loginNumbers(shownLogins.value));

function labelOf(login: ClaudeAccountView): string {
  return loginText(t, login.name, ownNumbers.value.get(login.id) ?? null);
}

async function load(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    const [fallback, keptKeys] = await Promise.all([$fetch<FallbackView>("/api/supply/logins"), $fetch<PersonalSupplyKey[]>("/api/supply/personal")]);

    logins.value = fallback.accounts;
    keys.value = keptKeys;
    void loadSecrets();
  } catch (error) {
    failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

// --- The reader's own Claude logins, at the agency ---

// The logins are registered and switched here; the account a road goes out on is the road's own (the agency's
// docs/cache-fallback.md, 「The accounts are registered, never walked」), so they hold no order of their own.
async function askLogins(body: Record<string, unknown>, mark: string, failed = "supply.error.logins_failed"): Promise<void> {
  busy.value = mark;

  try {
    await $fetch("/api/supply/logins", { method: "POST", body });
    logins.value = (await $fetch<FallbackView>("/api/supply/logins")).accounts;
  } catch (error) {
    failure.value = failureText(error, t(failed));
  } finally {
    busy.value = "";
  }
}

async function setLogin(account: ClaudeAccountView, on: boolean, failed?: string): Promise<void> {
  await askLogins({ action: "set-account-enabled", account: account.id, enabled: on }, `login:${account.id}`, failed);
}

// An Anthropic API key is named by the secret it sits in, as a gateway key is; by the account's own name where the
// agency reports none.
function claudeKeyLabel(account: ClaudeAccountView): string {
  return account.keyFile ?? account.name;
}

async function removeClaudeKey(account: ClaudeAccountView): Promise<void> {
  const name = claudeKeyLabel(account);
  const taken = await confirm({ title: t("supply.message.key_delete", { name }), effect: t("supply.message.key_delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;
  await askLogins({ action: "remove-account", account: account.id }, "key-remove", "supply.error.key_failed");
}

// --- A login renamed ---

const NAME_LIMIT = 40;

const renaming = ref(false);
const renameOf = ref<ClaudeAccountView | null>(null);
const renameName = ref("");
const renameFailed = ref("");
const renameChanges = useOpenedWith(() => renameName.value, { open: renaming });

// Another account of the reader's own, an API key's among them, that already stands under the name: the agency holds
// one name for one account, so the box says so and sends nothing. A platform account given to a unit is not the
// reader's own to be named alike.
const renameTaken = computed(() => {
  const name = renameName.value.trim();

  return name !== "" && (logins.value ?? []).some((one) => one.id !== renameOf.value?.id && (one.unitId === null || one.unitId === undefined) && one.name === name);
});
const renameSavable = computed(() => {
  const name = renameName.value.trim();

  return renameOf.value !== null && name !== "" && name !== labelOf(renameOf.value) && !renameTaken.value;
});

function openRename(account: ClaudeAccountView): void {
  renameOf.value = account;
  renameName.value = labelOf(account);
  renameFailed.value = "";
  renaming.value = true;
}

async function saveRename(): Promise<void> {
  const account = renameOf.value;

  if (account === null || !renameSavable.value || busy.value !== "") return;

  busy.value = "login-rename";
  renameFailed.value = "";
  try {
    await $fetch("/api/supply/logins", { method: "POST", body: { action: "update-account", account: account.id, name: renameName.value.trim() } });
    logins.value = (await $fetch<FallbackView>("/api/supply/logins")).accounts;
    renaming.value = false;
    await refreshNuxtData("usage");
  } catch (error) {
    renameFailed.value = failureText(error, t("supply.error.logins_failed"));
  } finally {
    busy.value = "";
  }
}

// The row's more-menu: the name changed, the sign-in again where its directory can hold one, and the taking away.
function loginMenu(account: ClaudeAccountView): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [{ label: t("supply.action.login_rename"), icon: "i-material-symbols-edit-outline", disabled: busy.value !== "", onSelect: () => openRename(account) }];

  if (account.credentialKind === "directory") {
    items.push({ label: t("supply.action.login_again"), icon: "i-material-symbols-login", disabled: busy.value !== "", onSelect: () => void openSignIn(account) });
  }

  items.push({ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => void removeLogin(account) });

  return items;
}

async function removeLogin(account: ClaudeAccountView): Promise<void> {
  const taken = await confirm({ title: t("supply.message.login_delete", { name: labelOf(account) }), effect: t("supply.message.login_delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;
  await askLogins({ action: "remove-account", account: account.id }, "login-remove");
}

// The sign-in under way: the agency's identifier for it, the address to approve it at, and the code pasted back;
// closing the box while it runs gives it up, as the administrator's box does.
const signingIn = ref(false);
const signInId = ref("");
const signInName = ref("");
const signInUrl = ref("");
const signInCode = ref("");
const signInFailed = ref("");
const signInChanges = useOpenedWith(() => signInCode.value, { open: signingIn });

// A new login is named by the agency, which holds every account's name where the reader sees only their own; the box
// is titled by the number that name gives the login among the reader's own, and by the name itself where it numbers
// nothing — and by "Claude" until it has answered.
// Whether the start waits for the reader's server space; the box stands open while it does, and closing it stops the wait.
const signInPreparing = ref(false);

async function openSignIn(account: ClaudeAccountView | null): Promise<void> {
  signInFailed.value = "";
  // The last sign-in's code is gone before the box can open on the wait, so the box opens holding none.
  signInCode.value = "";
  const name = account === null ? "Claude" : labelOf(account);
  // Whether the box was opened on the wait, so a box closed meanwhile ends it and takes nothing the start answers.
  let waited = false;
  const opening = watch(signInPreparing, (waiting) => {
    if (!waiting) return;
    waited = true;
    signInName.value = name;
    signingIn.value = true;
  });
  const closed = () => waited && !signingIn.value;

  busy.value = "sign-in";
  try {
    // A start refused while the reader's server space is still being prepared is asked again on its own until it
    // answers, the box open and saying so.
    const started = await startWhenReady(
      () => $fetch<ClaudeLoginStarted>("/api/supply/signin", { method: "POST", body: account === null ? {} : { account: account.id } }),
      signInPreparing,
      () => !closed()
    );

    // A start that answered once its box was closed is given up at once.
    if (closed()) {
      void $fetch(`/api/supply/signin/${encodeURIComponent(started.login)}`, { method: "DELETE" }).catch(() => undefined);

      return;
    }

    signInId.value = started.login;
    signInUrl.value = started.url;
    signInName.value = started.name === "" ? name : loginText(t, started.name, account === null ? nextLoginNumber(shownLogins.value, started.name) : ownNumbers.value.get(account.id));
    signingIn.value = true;
  } catch (error) {
    if (closed()) return;

    signInFailed.value = failureText(error, t("supply.error.signin_failed"));
    signInName.value = name;
    signingIn.value = true;
  } finally {
    opening();
    busy.value = "";
  }
}

async function finishSignIn(): Promise<void> {
  if (signInCode.value.trim() === "" || busy.value !== "") return;

  busy.value = "sign-in";
  try {
    await $fetch(`/api/supply/signin/${encodeURIComponent(signInId.value)}/code`, { method: "POST", body: { code: signInCode.value.trim() } });
    signInId.value = "";
    signingIn.value = false;
    logins.value = (await $fetch<FallbackView>("/api/supply/logins")).accounts;
  } catch (error) {
    signInId.value = "";
    signInFailed.value = failureText(error, t("supply.error.signin_failed"));
  } finally {
    busy.value = "";
  }
}

async function giveUpSignIn(): Promise<void> {
  const login = signInId.value;

  signInId.value = "";
  signInCode.value = "";
  if (login === "") return;
  await $fetch(`/api/supply/signin/${encodeURIComponent(login)}`, { method: "DELETE" }).catch(() => undefined);
}

// --- The reader's own gateway keys, at the agency ---

const addingKey = ref(false);
const keyRoad = ref("codex");
const keySecret = ref("");
const keyFailed = ref("");

// The form's opened-with values are its blanks; supply opens only while one differs (docs/web.md, 「Forms」).
const keyChanges = useOpenedWith(() => ({ road: keyRoad.value, secret: keySecret.value }), { open: addingKey });

// The provider an Anthropic API key stands under, which the agency keeps as a Claude account of the reader's own.
const CLAUDE_KEY_ROAD = "claude";
const roadItems = computed(() => SUPPLY_ROADS.map((one) => ({ value: one.value, label: t(one.value === CLAUDE_KEY_ROAD ? "supply.label.road_claude_key" : one.label) })));
const secretChoices = computed(() => secrets.value.map((one) => ({ value: one, label: one })));

function openKeyAdd(): void {
  keyRoad.value = "codex";
  keySecret.value = "";
  keyFailed.value = "";
  addingKey.value = true;
}

// The form with nothing to pick points at the secret store instead, the organisation screen's secrets tab at the
// reader's own link of the chain.
function openStore(): void {
  addingKey.value = false;
  void navigateTo(organizationLinkAddress(PERSON_NODE, {}, "secrets"));
}

async function addKey(): Promise<void> {
  if (keySecret.value === "" || busy.value !== "") return;

  busy.value = "key-add";
  keyFailed.value = "";
  try {
    // An Anthropic API key is added as a Claude account of the reader's own, handed the secret's name alone.
    if (keyRoad.value === CLAUDE_KEY_ROAD) {
      await $fetch("/api/supply/logins", { method: "POST", body: { action: "add-account", keyFile: keySecret.value } });
      logins.value = (await $fetch<FallbackView>("/api/supply/logins")).accounts;
      addingKey.value = false;

      return;
    }

    const kept = await $fetch<PersonalSupplyKey>("/api/supply/personal", { method: "POST", body: { road: keyRoad.value, secret: keySecret.value } });

    keys.value = [...(keys.value ?? []), kept];
    addingKey.value = false;
  } catch (error) {
    keyFailed.value = failureText(error, t("supply.error.key_failed"));
  } finally {
    busy.value = "";
  }
}

// Keys stand grouped by provider and are ordered within their provider alone; the list lands a key only among its
// own provider's keys, so a move's two places, in the keys as they stand, are both of the moved key's provider. The
// answer is the write and the read back, and the list keeps the new order standing until it settles.
function moveKeyPlace(from: number, to: number): Promise<void> | undefined {
  const rows = shownKeys.value;
  const moved = rows[from];
  const onto = rows[to];

  if (moved === undefined || onto === undefined) return undefined;

  const road = rows.filter((other) => other.road === moved.road);
  const placed = movedOrder(road, road.findIndex((other) => other.id === moved.id), road.findIndex((other) => other.id === onto.id));

  return moveKeyTo(moved, placed.findIndex((other) => other.id === moved.id) + 1);
}

// The agency rewrites a key's whole road-order on a place change, so the keys are read back after one.
async function moveKeyTo(one: PersonalSupplyKey, place: number): Promise<void> {
  busy.value = `key:${one.id}`;
  try {
    await $fetch(`/api/supply/personal/${encodeURIComponent(one.id)}`, { method: "PATCH", body: { place } });
    keys.value = await $fetch<PersonalSupplyKey[]>("/api/supply/personal");
  } catch (error) {
    failure.value = failureText(error, t("supply.error.key_failed"));
  } finally {
    busy.value = "";
  }
}

async function setKey(one: PersonalSupplyKey, on: boolean): Promise<void> {
  busy.value = `key:${one.id}`;
  try {
    await $fetch(`/api/supply/personal/${encodeURIComponent(one.id)}`, { method: "PATCH", body: { enabled: on } });
    keys.value = (keys.value ?? []).map((other) => (other.id === one.id ? { ...other, enabled: on, ...(on ? { refusedAt: null } : {}) } : other));
  } catch (error) {
    failure.value = failureText(error, t("supply.error.key_failed"));
  } finally {
    busy.value = "";
  }
}

async function removeKey(one: PersonalSupplyKey): Promise<void> {
  const taken = await confirm({ title: t("supply.message.key_delete", { name: one.secret }), effect: t("supply.message.key_delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;

  busy.value = "key-remove";
  try {
    await $fetch(`/api/supply/personal/${encodeURIComponent(one.id)}`, { method: "DELETE" });
    keys.value = (keys.value ?? []).filter((other) => other.id !== one.id);
  } catch (error) {
    failure.value = failureText(error, t("supply.error.key_failed"));
  } finally {
    busy.value = "";
  }
}

onMounted(() => void load());
</script>
