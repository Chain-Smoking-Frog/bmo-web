<template>
  <!-- The sign-in the agency runs for a login (docs/web.md, the supply sections): the address opens in the reader's
       browser, the code that page shows comes back, and closing gives it up. A login of the reader's own, a new one
       among them, goes through their own supply; a unit's and the platform's through the console's sign-in. -->
  <SettingsDialog v-model:open="open" :title="$t('agents.title.sign_in', { name })" :dirty="changes" @update:open="(standing: boolean) => { if (!standing) void giveUp(); }">
    <p class="text-sm text-toned">{{ $t("agents.message.sign_in_steps") }}</p>
    <!-- The reader's server space still being prepared: the start is asked again on its own, and goes on once it answers. -->
    <p v-if="preparing" role="status" class="flex items-center gap-2 break-keep text-sm text-toned" data-sign-in-space-preparing>
      <UIcon name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      <span>{{ $t("supply.status.space_preparing") }}</span>
    </p>
    <UButton v-if="url !== ''" :to="url" target="_blank" rel="noopener noreferrer" external color="neutral" variant="outline" icon="i-material-symbols-open-in-new" class="self-start" :label="$t('agents.action.open_sign_in')" data-sign-in-open />
    <UFormField v-if="login !== ''" required :label="$t('agents.label.sign_in_code')" name="code">
      <UInput v-model="code" class="w-full font-mono" autocomplete="off" spellcheck="false" :placeholder="$t('agents.placeholder.sign_in_code')" :aria-label="$t('agents.label.sign_in_code')" data-sign-in-code />
    </UFormField>
    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.close')" color="neutral" variant="ghost" @click="close()" />
      <UButton v-if="login !== ''" :label="$t('agents.action.sign_in_finish')" :loading="busy" :disabled="busy || code.trim() === ''" @click="finish" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { startWhenReady } from "~/domain/sign-in-wait";
import { supplyNumbers } from "~/domain/supply-credentials";

import { loginText, nextLoginNumber } from "#shared/claude-logins";

import type { SupplyRow } from "#shared/supply-credentials";
import type { ClaudeLoginStarted } from "#shared/types";

type Login = Pick<SupplyRow, "reference" | "kind" | "name" | "ownerAccount" | "ownerUnit" | "via">;

interface Props {
  // The rows a login is numbered among, the reader's own logins at least.
  rows: readonly Login[];
}

const props = defineProps<Props>();
const emit = defineEmits<{ saved: [] }>();

const { t } = useI18n();

const open = ref(false);
const busy = ref(false);
// The agency's identifier for the sign-in under way, the route it was started on, and the address to approve it at.
const login = ref("");
const base = ref("");
const url = ref("");
const name = ref("");
const code = ref("");
const failed = ref("");
// Whether the start waits for the reader's server space; the box stands open while it does, and closing it stops the wait.
const preparing = ref(false);
const changes = useOpenedWith(() => code.value, { open });

const give = (route: string, id: string): Promise<unknown> => $fetch(`${route}/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);

// A sign-in of a standing login, or of a new one of the reader's own where no row is handed. A new login is named by
// the agency, which holds every account's name where the reader sees only their own; the box is titled by the number
// that name gives the login among the reader's own, by the name itself where it numbers nothing, and by the provider's
// name until the start has answered.
async function start(row: Login | null): Promise<void> {
  if (busy.value) return;

  const route = row === null || row.via === "own" ? "/api/supply/signin" : "/api/claude-logins";
  const numbers = supplyNumbers(props.rows);
  const opened = row === null ? "Claude" : loginText(t, row.name ?? row.reference, numbers.get(row.reference));

  failed.value = "";
  // The last sign-in's address and code are gone before the box can open on the wait, so it opens holding none.
  login.value = "";
  url.value = "";
  code.value = "";

  // Whether the box was opened on the wait, so a box closed meanwhile ends it and takes nothing the start answers.
  let waited = false;
  const waiting = watch(preparing, (now) => {
    if (!now) return;
    waited = true;
    name.value = opened;
    open.value = true;
  });
  const closed = () => waited && !open.value;

  busy.value = true;
  try {
    const started = await startWhenReady(
      () => $fetch<ClaudeLoginStarted>(route, { method: "POST", body: row === null ? {} : { account: row.reference } }),
      preparing,
      () => !closed()
    );

    // A start that answered once its box was closed is given up at once.
    if (closed()) {
      void give(route, started.login);

      return;
    }

    const own = props.rows.flatMap((one) => (one.via === "own" && one.kind === "login" && one.name !== null ? [{ id: one.reference, name: one.name, userId: one.ownerAccount }] : []));

    base.value = route;
    login.value = started.login;
    url.value = started.url;
    name.value = started.name === "" ? opened : loginText(t, started.name, row === null ? nextLoginNumber(own, started.name) : numbers.get(row.reference));
    open.value = true;
  } catch (error) {
    if (closed()) return;

    failed.value = failureText(error, t("supply.error.signin_failed"));
    name.value = opened;
    open.value = true;
  } finally {
    waiting();
    busy.value = false;
  }
}

// The pasted code handed to the sign-in. A refused code ends it at the agency, so the box says so and is left to be
// closed.
async function finish(): Promise<void> {
  if (code.value.trim() === "" || busy.value) return;

  busy.value = true;
  try {
    await $fetch(`${base.value}/${encodeURIComponent(login.value)}/code`, { method: "POST", body: { code: code.value.trim() } });
    login.value = "";
    open.value = false;
    emit("saved");
  } catch (error) {
    login.value = "";
    failed.value = failureText(error, t("supply.error.signin_failed"));
  } finally {
    busy.value = false;
  }
}

async function giveUp(): Promise<void> {
  const under = login.value;

  login.value = "";
  code.value = "";
  if (under !== "") await give(base.value, under);
}

defineExpose({ start, busy });
</script>
