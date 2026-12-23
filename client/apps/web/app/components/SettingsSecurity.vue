<template>
  <!-- The authentication section (docs/web.md, 「Settings」, the authentication section): the email's verification and
       the second factor, and the devices signed in with this one marked. The sign-ins tried are a record and stand in
       a section of their own. -->
  <div class="flex flex-col gap-4" data-security>
    <DialogTabs v-model="tab" :tabs="tabs" :aria-label="$t('common.aria.dialog_tabs')" reading flush>
      <template #protection>
    <SettingsGroup>
      <SkeletonStatus v-if="view === null && failure === ''" class="py-3" :label="$t('security.message.loading')">
        <div class="flex flex-col gap-4">
          <SkeletonBar class="block h-4 w-40" />
          <SkeletonBar class="block h-4 w-32" />
        </div>
      </SkeletonStatus>
      <FailedRead v-else-if="view === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />

      <template v-else>
        <SettingsRow :label="$t('security.label.email_verification')" data-email-row>
          <template #description>
            <span v-if="view.security.email === ''" class="text-sm text-muted">{{ $t("security.label.no_email") }}</span>
            <span v-else class="flex min-w-0 flex-wrap items-center gap-2">
              <span class="break-all text-sm text-muted">{{ view.security.email }}</span>
              <UBadge :color="view.security.emailVerified ? 'success' : 'neutral'" variant="subtle" size="sm" :label="view.security.emailVerified ? $t('security.label.verified') : $t('security.label.unverified')" data-email-state />
            </span>
            <span v-if="emailNote !== ''" class="whitespace-pre-line text-sm text-muted" data-email-note>{{ emailNote }}</span>
          </template>
          <UButton
            v-if="view.security.email !== '' && !view.security.emailVerified && view.security.mail"
            color="neutral"
            variant="outline"
            :label="$t('security.action.send_verification')"
            :loading="sending"
            :disabled="sending"
            data-email-send
            @click="void sendVerification()"
          />
        </SettingsRow>

        <SettingsRow :label="$t('security.label.second_factor')" data-factor-row>
          <template #description>
            <span class="text-sm text-muted" data-factor-state>{{ factorLine }}</span>
            <span v-if="view.security.secondFactorRequired" class="text-sm text-muted">{{ $t("security.label.required_by_org") }}</span>
          </template>
          <UButton v-if="!view.security.secondFactor" color="neutral" variant="outline" :label="$t('security.action.set_up')" data-factor-set-up @click="enrolling = true" />
          <UDropdownMenu v-else :items="factorMenu" :content="{ align: 'end' }">
            <IconButton icon="i-material-symbols-more-horiz" :label="$t('security.action.more')" data-factor-menu />
          </UDropdownMenu>
        </SettingsRow>
      </template>

      <p v-if="actFailure !== ''" role="alert" class="whitespace-pre-line break-words py-3 text-sm text-error" data-security-failure>{{ actFailure }}</p>
    </SettingsGroup>
      </template>
      <template #devices>
    <SettingsGroup v-if="view !== null" data-devices>
      <SettingsList :rows="view.devices" :columns="deviceColumns" :row-key="(one: DeviceView) => String(one.id)" :fields="deviceFields" :empty="$t('security.message.no_devices')" :loading-label="$t('security.message.loading')">
        <template #title="{ row }"><span :data-device="row.id">{{ browserLine(row.userAgent) }}</span></template>
        <template #sub="{ row }"><span class="tabular-nums">{{ coarseAddress(row.address) }} · {{ $t("security.label.last_active", { time: stamp(row.seenAt) }) }}</span></template>
        <template #browser-cell="{ row }"><span :data-device="row.original.id">{{ browserLine(row.original.userAgent) }}</span></template>
        <template #actions="{ row }">
          <UBadge v-if="row.current" color="primary" variant="subtle" size="sm" :label="$t('security.label.this_device')" data-device-current />
          <UButton v-else color="neutral" variant="outline" size="sm" :label="$t('security.action.sign_out')" :loading="ending === row.id" :disabled="ending !== null" data-device-end @click="void endDevice(row.id)" />
        </template>
      </SettingsList>
      <div v-if="view.devices.some((one) => !one.current)" class="flex justify-end py-3">
        <UButton color="error" variant="ghost" :label="$t('security.action.sign_out_others')" :loading="ending === 'others'" :disabled="ending !== null" data-devices-others @click="void endOthers()" />
      </div>
    </SettingsGroup>
      </template>
    </DialogTabs>

    <SecondFactorDialog v-model:open="enrolling" :required="enrolAsked" @done="void read()" />

    <SettingsDialog v-model:open="turningOff" :title="$t('security.action.turn_off')" :dirty="offPassword !== ''">
      <UForm id="factor-off-form" :state="{ offPassword }" class="flex flex-col gap-4" @submit="void turnOff()">
        <UFormField :label="$t('app.label.password')" :description="$t('security.message.off_asks_password')" name="offPassword" required>
          <UInput v-model="offPassword" class="w-full" type="password" autocomplete="current-password" />
        </UFormField>
        <p v-if="offFailure !== ''" role="alert" class="text-sm text-error">{{ offFailure }}</p>
      </UForm>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('security.action.cancel')" @click="close()" />
        <UButton type="submit" form="factor-off-form" color="error" :label="$t('security.action.turn_off')" :loading="busy" :disabled="busy || offPassword === ''" />
      </template>
    </SettingsDialog>

    <SettingsDialog v-model:open="showingCodes" :title="$t('security.label.recovery_codes')">
      <RecoveryCodes v-if="freshCodes !== null" :codes="freshCodes" />
      <template #footer>
        <UButton :label="$t('security.action.done')" @click="showingCodes = false" />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { DeviceView } from "#shared/account-security";
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import { coarseAddress } from "#shared/account-security";
import { browserLine as browserLineOf, useEnrolAsked, useOwnSecurity } from "~/domain/account-security";

import type { DropdownMenuItem } from "@nuxt/ui";

const { t } = useI18n();
const { fetch: refreshSession } = useUserSession();
const asked = useEnrolAsked();

const { view, failure, reading, read } = useOwnSecurity(t);
const actFailure = ref("");
const emailNote = ref("");
const sending = ref(false);
const enrolling = ref(false);
const enrolAsked = ref(false);
const turningOff = ref(false);
const offPassword = ref("");
const offFailure = ref("");
const busy = ref(false);
const showingCodes = ref(false);
const freshCodes = ref<string[] | null>(null);
const ending = ref<number | "others" | null>(null);

const tab = ref("protection");
const tabs = computed(() => [
  { value: "protection", label: t("settings.label.tab_protection") },
  { value: "devices", label: t("settings.label.tab_signed_devices") }
]);

function stamp(at: number): string {
  return formatStamp(toUnixSeconds(at));
}

function browserLine(agent: string): string {
  return browserLineOf(t, agent);
}

const factorLine = computed(() => {
  const security = view.value?.security;

  if (security === undefined) return "";
  if (!security.secondFactor) return t("security.label.factor_off");

  return `${t("security.label.factor_on")} · ${t("security.label.codes_left", { count: security.recoveryCodesLeft })}`;
});

const factorMenu = computed<DropdownMenuItem[]>(() => [
  { label: t("security.action.fresh_codes"), icon: "i-material-symbols-key-outline", onSelect: () => void makeCodes() },
  { label: t("security.action.turn_off"), icon: "i-material-symbols-lock-open-outline", color: "error", onSelect: () => openOff() }
]);

async function sendVerification(): Promise<void> {
  sending.value = true;
  actFailure.value = "";

  try {
    await $fetch("/api/account/email-verification", { method: "POST" });
    emailNote.value = t("security.message.verification_sent");
  } catch (error) {
    actFailure.value = failureText(error, t("security.error.failed"));
  } finally {
    sending.value = false;
  }
}

async function makeCodes(): Promise<void> {
  actFailure.value = "";

  try {
    freshCodes.value = (await $fetch<{ codes: string[] }>("/api/account/recovery-codes", { method: "POST" })).codes;
    showingCodes.value = true;
    await read();
  } catch (error) {
    actFailure.value = failureText(error, t("security.error.failed"));
  }
}

function openOff(): void {
  offPassword.value = "";
  offFailure.value = "";
  turningOff.value = true;
}

async function turnOff(): Promise<void> {
  busy.value = true;
  offFailure.value = "";

  try {
    await $fetch("/api/account/second-factor/off", { method: "POST", body: { password: offPassword.value } });
    offPassword.value = "";
    turningOff.value = false;
    await read();
  } catch (error) {
    offFailure.value = failureText(error, t("security.error.failed"));
  } finally {
    busy.value = false;
  }
}

async function endDevice(device: number): Promise<void> {
  ending.value = device;
  actFailure.value = "";

  try {
    await $fetch(`/api/account/devices/${device}`, { method: "DELETE" });
    await read();
  } catch (error) {
    actFailure.value = failureText(error, t("security.error.failed"));
  } finally {
    ending.value = null;
  }
}

async function endOthers(): Promise<void> {
  ending.value = "others";
  actFailure.value = "";

  try {
    await $fetch("/api/account/devices/others", { method: "POST" });
    await refreshSession();
    await read();
  } catch (error) {
    actFailure.value = failureText(error, t("security.error.failed"));
  } finally {
    ending.value = null;
  }
}

onMounted(async () => {
  await read();

  // A person whose organisation asks a second factor they do not hold is led here from the sign-in.
  if (asked.value && view.value !== null && !view.value.security.secondFactor) {
    enrolAsked.value = true;
    enrolling.value = true;
  }

  asked.value = false;
});

const deviceColumns = computed<SettingsColumn<DeviceView>[]>(() => [
  { id: "browser", header: t("settings.label.col_browser"), ceiling: 240 },
  { id: "address", header: t("settings.label.col_address"), accessorFn: (one: DeviceView) => coarseAddress(one.address) },
  { id: "seen", header: t("settings.label.col_last_active"), accessorFn: (one: DeviceView) => stamp(one.seenAt) }
]);
const deviceFields = (one: DeviceView): SearchField[] => [browserLine(one.userAgent), coarseAddress(one.address)].map((text) => ({ label: "", text, shown: true }));
</script>
