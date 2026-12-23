<template>
  <!-- The start guide's connect step (docs/web.md, 「The start guide」): what the road chosen asks — a Claude sign-in, on the
       reader's isolation node for a member and on the server itself for the administrator; a key typed once into the secret store; or a
       local AI's address registered with the agency, a member's tried from their own PC before it is kept. No credential is read back: a key goes to the secret store alone. -->
  <div class="flex flex-col gap-4" :data-guide-connect="road.kind">
    <template v-if="road.kind === 'login'">
      <template v-if="done">
        <UAlert color="success" variant="subtle" icon="i-material-symbols-check-circle-outline" :description="$t('guide.status.signed_in')" data-guide-connected />
      </template>
      <template v-else-if="signIn === null">
        <div class="flex justify-end">
          <UButton :label="$t('guide.action.sign_in')" icon="i-material-symbols-login" :loading="busy" data-guide-sign-in @click="void startSignIn()" />
        </div>
        <!-- The reader's server space still being prepared: the start is asked again on its own, and goes on once it answers. -->
        <p v-if="preparing" role="status" class="flex items-center gap-2 break-keep text-sm text-toned" data-guide-space-preparing>
          <UIcon name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
          <span>{{ $t("supply.status.space_preparing") }}</span>
        </p>
      </template>
      <template v-else>
        <p class="break-keep text-sm text-toned">{{ $t("agents.message.sign_in_steps") }}</p>
        <UButton :to="signIn.url" target="_blank" rel="noopener noreferrer" external color="neutral" variant="outline" icon="i-material-symbols-open-in-new" class="self-start" :label="$t('agents.action.open_sign_in')" data-sign-in-open />
        <form class="flex items-end gap-2" @submit.prevent="void finishSignIn()">
          <UFormField required :label="$t('agents.label.sign_in_code')" name="code" class="min-w-0 flex-1">
            <UInput v-model="code" class="w-full font-mono" autocomplete="off" spellcheck="false" :placeholder="$t('agents.placeholder.sign_in_code')" data-sign-in-code />
          </UFormField>
          <UButton type="submit" :label="$t('agents.action.sign_in_finish')" :loading="busy" :disabled="busy || code.trim() === ''" data-guide-sign-in-finish />
        </form>
      </template>
    </template>

    <template v-else-if="road.kind === 'key'">
      <UAlert v-if="done" color="success" variant="subtle" icon="i-material-symbols-check-circle-outline" :description="$t('guide.status.key_saved')" data-guide-connected />
      <form v-else class="flex items-end gap-2" @submit.prevent="void saveKey()">
        <UFormField required :label="$t('guide.label.key')" name="key" class="min-w-0 flex-1">
          <UInput v-model="key" class="w-full font-mono" type="password" autocomplete="off" spellcheck="false" data-guide-key />
        </UFormField>
        <UButton type="submit" :label="$t('common.action.save')" :loading="busy" :disabled="busy || key.trim() === ''" data-guide-key-save />
      </form>
    </template>

    <template v-else>
      <UAlert v-if="done" color="success" variant="subtle" icon="i-material-symbols-check-circle-outline" :description="$t('guide.status.local_saved', { name: local.name })" data-guide-connected />
      <form v-else class="flex flex-col gap-4" @submit.prevent="void saveLocal()">
        <UFormField required :label="$t('guide.label.name')" name="name" :error="fieldError('name')">
          <UInput v-model="local.name" class="w-full font-mono" autocomplete="off" spellcheck="false" placeholder="local-model" data-guide-local-name />
        </UFormField>
        <UFormField required :label="$t('guide.label.address')" name="url" :help="platform ? undefined : $t('supply.label.local_ai_address_note')" :error="fieldError('url')">
          <UInput v-model="local.url" class="w-full font-mono" type="url" autocomplete="off" spellcheck="false" :placeholder="platform ? 'http://localhost:8000/v1' : 'http://localhost:11434/v1'" data-guide-local-url />
        </UFormField>
        <UFormField required :label="$t('guide.label.model')" name="model" :error="fieldError('model')">
          <UInput v-model="local.model" class="w-full font-mono" autocomplete="off" spellcheck="false" data-guide-local-model />
        </UFormField>
        <UFormField :label="$t('guide.label.key')" :hint="$t('common.label.optional')" name="key" :error="fieldError('keyFile')">
          <UInput v-model="local.key" class="w-full font-mono" type="password" autocomplete="off" spellcheck="false" data-guide-local-key />
        </UFormField>
        <div class="flex justify-end">
          <UButton type="submit" :label="$t('common.action.save')" :loading="busy" :disabled="busy || local.name.trim() === '' || local.url.trim() === '' || local.model.trim() === ''" data-guide-local-save />
        </div>
      </form>
    </template>

    <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-guide-failure>{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { REGISTRY_ROAD } from "#shared/guide";

import { startWhenReady } from "~/domain/sign-in-wait";

import type { GuideFlow, GuideRoad } from "#shared/guide";
import type { ClaudeLoginStarted } from "#shared/types";

interface Props {
  flow: GuideFlow;
  road: GuideRoad;
}

const props = defineProps<Props>();
// Whether what the road asks is done; the local AI's registration name goes up with it, for the test to name.
const done = defineModel<boolean>("done", { required: true });
// Whether something typed here would be thrown away by leaving the step.
const dirty = defineModel<boolean>("dirty", { default: false });
const emit = defineEmits<{ registered: [name: string] }>();

const { t } = useI18n();
const busy = ref(false);
const failure = ref("");
const refusedField = ref<string | null>(null);

function fieldError(field: string): string | undefined {
  return refusedField.value === field ? failure.value : undefined;
}

function refused(error: unknown, otherwise: string): void {
  failure.value = failureText(error, t(otherwise));
  refusedField.value = (error as { data?: { data?: { field?: string } } }).data?.data?.field ?? null;
}

// --- A Claude sign-in: the reader's own, run on their own node, or the platform's, run on the server ---

const signIn = ref<ClaudeLoginStarted | null>(null);
const code = ref("");
const platform = computed(() => props.flow === "platform");
// Whether the start waits for the reader's server space, and whether the step still stands to take the sign-in.
const preparing = ref(false);
let standing = true;

async function startSignIn(): Promise<void> {
  busy.value = true;
  failure.value = "";
  try {
    // No name is sent: account names are one namespace across every owner, of which the reader's list shows only
    // their own, so the agency names the new login past them all. A start refused while the reader's server space is
    // still being prepared is asked again on its own until it answers.
    const started = await startWhenReady(
      () => $fetch<ClaudeLoginStarted>(platform.value ? "/api/claude-logins" : "/api/supply/signin", { method: "POST", body: {} }),
      preparing,
      () => standing
    );

    // A start that answered once the step was left is given up at once.
    if (!standing) {
      const at = platform.value ? `/api/claude-logins/${encodeURIComponent(started.login)}` : `/api/supply/signin/${encodeURIComponent(started.login)}`;

      void $fetch(at, { method: "DELETE" }).catch(() => undefined);

      return;
    }

    signIn.value = started;
    code.value = "";
  } catch (error) {
    refused(error, "supply.error.signin_failed");
  } finally {
    busy.value = false;
  }
}

async function finishSignIn(): Promise<void> {
  const started = signIn.value;

  if (started === null || code.value.trim() === "") return;
  busy.value = true;
  failure.value = "";
  try {
    const at = platform.value ? `/api/claude-logins/${encodeURIComponent(started.login)}/code` : `/api/supply/signin/${encodeURIComponent(started.login)}/code`;

    await $fetch(at, { method: "POST", body: { code: code.value.trim() } });
    signIn.value = null;
    done.value = true;
  } catch (error) {
    // A code the sign-in did not take ends it; a fresh one starts from the button again.
    signIn.value = null;
    refused(error, "supply.error.signin_failed");
  } finally {
    busy.value = false;
  }
}

// A sign-in left standing as the step is left is given up, as closing the settings' box gives it up, and a start still
// waiting for the server space waits no more.
onBeforeUnmount(() => {
  standing = false;

  const started = signIn.value;

  if (started === null) return;

  const at = platform.value ? `/api/claude-logins/${encodeURIComponent(started.login)}` : `/api/supply/signin/${encodeURIComponent(started.login)}`;

  void $fetch(at, { method: "DELETE" }).catch(() => undefined);
});

// --- A key, typed once: the reader's own into their space and added as their supply key, or the platform's into the
// file its provider reads ---

const key = ref("");

async function keepSecret(name: string, value: string): Promise<void> {
  await $fetch("/api/secrets", { method: "POST", body: { name, value, replace: true } });
}

async function saveKey(): Promise<void> {
  const value = key.value.trim();

  if (value === "") return;
  busy.value = true;
  failure.value = "";
  try {
    if (platform.value) {
      // The platform's flow offers a key road only where the provider names the file it reads its key from.
      if (props.road.keyFile === null) throw new Error(`road ${props.road.road} names no key file`);
      await keepSecret(props.road.keyFile, value);
    } else {
      const name = `${props.road.road}-key`;

      await keepSecret(name, value);
      await $fetch("/api/supply/personal", { method: "POST", body: { road: props.road.road, secret: name } });
    }
    key.value = "";
    done.value = true;
  } catch (error) {
    refused(error, "supply.error.key_failed");
  } finally {
    busy.value = false;
  }
}

// --- A local AI: the administrator's, its key into the platform's space, then its registration and its one address;
// a member's, its key into their own space, then tried from their PC and kept as theirs once it answers ---

const local = reactive({ name: "", url: "", model: "", key: "" });

watch([code, key, () => ({ ...local })], () => {
  dirty.value = !done.value && (code.value.trim() !== "" || key.value.trim() !== "" || Object.values(local).some((one) => one.trim() !== ""));
});
watch(done, (now) => {
  if (now) dirty.value = false;
});

async function saveLocal(): Promise<void> {
  const name = local.name.trim();

  busy.value = true;
  failure.value = "";
  refusedField.value = null;
  try {
    const keyFile = local.key.trim() === "" ? null : `local-ai-${name}`;

    if (keyFile !== null) await keepSecret(keyFile, local.key.trim());
    const kept = await $fetch<{ model: string }>("/api/me/guide/local-ai", { method: "POST", body: { name, url: local.url.trim(), model: local.model.trim(), keyFile } });
    local.key = "";
    done.value = true;
    emit("registered", platform.value ? `${REGISTRY_ROAD}::${name}` : kept.model);
  } catch (error) {
    refused(error, "guide.error.failed");
  } finally {
    busy.value = false;
  }
}
</script>
