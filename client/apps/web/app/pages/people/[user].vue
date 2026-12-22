<template>
  <UDashboardPanel id="person">
    <template #header>
      <ConsoleTitleBar :title="person?.name ?? $t('people.title.person')" icon="i-material-symbols-person-outline" />
    </template>

    <template #body>
      <div class="mx-auto flex w-full max-w-xl flex-col gap-6 p-4">
        <ContentSkeleton v-if="person === null && failure === ''" :rows="1" :label="$t('people.status.loading')">
          <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <SkeletonBar class="block size-24 shrink-0 rounded-full" />
            <div class="flex w-full flex-col items-center gap-2 sm:items-start">
              <SkeletonLine width="w-1/3" />
              <SkeletonLine width="w-1/2" />
              <SkeletonLine width="w-1/4" />
            </div>
          </div>
        </ContentSkeleton>

        <div v-else-if="person === null" class="flex flex-col items-end gap-3">
          <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
          <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :loading="reading" :label="$t('common.action.refresh')" @click="read" />
        </div>

        <template v-else>
          <header class="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left" data-person-head>
            <div class="relative shrink-0">
              <ProfilePhoto :face="face" :name="person.name" class="size-24 text-3xl" />
              <UTooltip v-if="own && ownSender !== null" :text="$t('people.action.change_picture')">
                <UButton
                  class="absolute -end-1 -bottom-1 rounded-full"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                  icon="i-material-symbols-add-photo-alternate-outline"
                  :aria-label="$t('people.action.change_picture')"
                  data-person-picture
                  @click="picturing = true"
                />
              </UTooltip>
            </div>

            <div class="flex w-full min-w-0 flex-col items-center gap-2 sm:items-start">
              <div class="flex max-w-full flex-col items-center sm:items-start">
                <h2 class="max-w-full text-2xl font-semibold break-words text-highlighted" data-person-name>{{ person.name }}</h2>
                <p v-if="person.jobTitle !== ''" class="max-w-full text-base break-words text-default" data-person-job-title>{{ person.jobTitle }}</p>
                <p class="max-w-full text-sm break-words text-muted" data-person-organization>{{ person.organization }}</p>
              </div>
              <UBadge v-if="presenceLine !== null" :label="presenceLine" :color="presenceColor" variant="subtle" size="sm" data-person-presence />

              <PersonMessage v-if="own" :key="person.user" :user="person.user" :message="person.message ?? ''" @saved="messageSaved" />
              <p v-else-if="person.message" class="max-w-full text-base break-words text-default" data-person-message>{{ person.message }}</p>

              <div v-if="own || talks" class="flex flex-wrap justify-center gap-2 sm:justify-start">
                <UButton v-if="talks" icon="i-material-symbols-chat-outline" :label="$t('people.action.talk')" :loading="talking" :disabled="talking" data-person-talk @click="void talk()" />
                <UButton
                  v-if="own"
                  color="neutral"
                  variant="outline"
                  icon="i-material-symbols-edit-outline"
                  :label="$t('people.action.profile')"
                  :loading="profileReading"
                  :disabled="profileReading"
                  data-person-profile
                  @click="void openProfile()"
                />
              </div>
              <p v-if="actionFailure !== ''" role="alert" class="text-sm break-words text-error" data-person-failure>{{ actionFailure }}</p>
            </div>
          </header>

          <!-- A value stands under its name, so a long one wraps inside the page. -->
          <SettingsGroup v-if="contacts.length > 0" :title="$t('people.title.contact')" data-person-contact>
            <SettingsRow v-for="contact of contacts" :key="contact.label" :label="$t(contact.label)">
              <template #description>
                <a v-if="contact.href" :href="contact.href" class="text-sm break-all text-primary hover:underline active:opacity-70">{{ contact.value }}</a>
                <span v-else class="text-sm text-muted">—</span>
              </template>
            </SettingsRow>
          </SettingsGroup>

          <SettingsGroup v-if="affiliated" :title="$t('people.title.affiliation')" data-person-affiliation>
            <SettingsRow v-if="person.rank" :label="$t('people.label.rank')">
              <template #description>
                <span class="text-sm break-words text-muted" data-person-rank>{{ person.rank }}</span>
              </template>
            </SettingsRow>
            <SettingsRow v-if="person.role" :label="$t('people.label.position')">
              <template #description>
                <span class="text-sm break-words text-muted" data-person-position>{{ person.role.name }}</span>
              </template>
            </SettingsRow>
            <SettingsRow v-if="person.duty" :label="$t('people.label.duty')">
              <template #description>
                <span class="text-sm break-words whitespace-pre-line text-muted" data-person-duty>{{ person.duty }}</span>
              </template>
            </SettingsRow>
            <SettingsRow v-if="postsText !== ''" :label="$t('people.label.posts')">
              <template #description>
                <span class="text-sm break-words text-muted" data-person-posts>{{ postsText }}</span>
              </template>
            </SettingsRow>
          </SettingsGroup>

          <PictureDialog
            v-if="own && ownSender !== null"
            v-model:open="picturing"
            :title="$t('picture.label.own')"
            kind="own"
            :subject="ownSender"
            :avatar="face"
          />
          <ProfileDialog v-if="own" v-model:open="editingProfile" :user="person.user" :profile="profile" @saved="void profileSaved()" />
        </template>
      </div>
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNowSeconds } from "bmo-ui/app/domain/time";

import { roomMayWrite, useAdministrator, useSignedUser } from "~/domain/access";
import { avatarFor, pictureMark, useAvatars } from "~/domain/avatars";
import { useSenderLinkEvents } from "~/domain/events";
import { ownSenderOf } from "~/domain/picture-setting";
import { accountEntry, personPresenceWords, useAccountsPresence } from "~/domain/presence";
import { sayMissed } from "~/domain/room-missed";
import { screenKey } from "~/domain/route-key";
import { useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { appUrl } from "~/domain/urls";

import type { PersonView } from "#shared/people";
import type { OwnerChat, RoomAdded, UserProfile } from "#shared/types";

definePageMeta({ key: (route) => screenKey(route, []), member: true });

const { t } = useI18n();
const route = useRoute();
const island = useIsland(t);
const { fetch: refreshSession } = useUserSession();

const person = ref<PersonView | null>(null);
const failure = ref("");
const reading = ref(false);

const asked = (): string => String(route.params.user ?? "");

// Reads the person standing at the address; an answer for a person the reader has moved on from is dropped.
async function fetchPerson(): Promise<void> {
  const user = asked();

  try {
    const read = await $fetch<PersonView>(`/api/people/${encodeURIComponent(user)}`);

    if (user !== asked()) return;

    person.value = read;
    failure.value = "";
  } catch (error) {
    // A page already standing keeps what it shows.
    if (user === asked()) failure.value = failureText(error, t("people.error.read_failed"));
  }
}

async function read(): Promise<void> {
  person.value = null;
  reading.value = true;

  try {
    await fetchPerson();
  } finally {
    reading.value = false;
  }
}

useSenderLinkEvents(() => { if (person.value !== null) void fetchPerson(); });

// The units the person holds a post in, each with the post's role where it carries one.
const postsText = computed(() =>
  (person.value?.posts ?? []).map((post) => (post.role ? `${post.unit.name} · ${post.role.name}` : post.unit.name)).join(", ")
);
const affiliated = computed(() => Boolean(person.value?.rank || person.value?.role || person.value?.duty || postsText.value !== ""));
// The contact details the reader may see, each a link where it is kept.
const contacts = computed(() => {
  const { landline, mobile, email } = person.value ?? {};

  return [
    { label: "people.label.landline", value: landline, scheme: "tel:" },
    { label: "people.label.mobile", value: mobile, scheme: "tel:" },
    { label: "people.label.email", value: email, scheme: "mailto:" }
  ].flatMap(({ label, value, scheme }) =>
    value === undefined ? [] : [{ label, value, href: value === "" ? "" : `${scheme}${scheme === "tel:" ? value.replaceAll(/\s/g, "") : value}` }]
  );
});

// One's own page draws the face every screen draws for oneself, so a picture saved here stands at once.
const signedUser = useSignedUser();
const own = computed(() => person.value !== null && signedUser.value !== null && Number(person.value.user) === signedUser.value);
const { data: owner } = useFetch<OwnerChat>("/api/owner", { key: "owner", default: () => ({ chatId: null, senderId: null, senders: [], administrator: false, questions: false, questionRoom: null, name: null }) });
const ownSender = computed<number | null>(() => ownSenderOf(owner.value));
const avatars = useAvatars();
const face = computed(() => {
  const { name = "", picture, user = "" } = person.value ?? {};

  if (own.value && ownSender.value !== null) return avatarFor(avatars.value, "person", ownSender.value, name, Number(user));

  return picture == null ? avatarFor(new Map(), "person", null, name, Number(user)) : pictureMark(appUrl(picture), name);
});

// The person's presence, where they are of the reader's company and it is known (docs/web.md, 「Presence and typing」).
const accounts = useAccountsPresence();
const { now } = useNowSeconds(60_000);
const presence = computed(() => (person.value === null ? null : accountEntry(accounts.value, Number(person.value.user), signedUser.value)));
const presenceLine = computed<string | null>(() => (presence.value === null ? null : personPresenceWords(t, presence.value, now.value * 1000)));
const presenceColor = computed(() => (presence.value?.state === "online" ? "success" : presence.value?.state === "away" ? "warning" : "neutral"));

const access = useSectionAccess();
const accessReady = useSectionAccessReady();
const administrator = useAdministrator();
const talks = computed(() => person.value?.talk === true && roomMayWrite(access.value, administrator.value, accessReady.value));

const talking = ref(false);
const actionFailure = ref("");
const picturing = ref(false);
const editingProfile = ref(false);
const profileReading = ref(false);
const profile = ref<UserProfile | null>(null);

async function talk(): Promise<void> {
  const user = asked();

  talking.value = true;
  actionFailure.value = "";

  try {
    const room = await $fetch<RoomAdded>("/api/rooms/direct", { method: "POST", body: { user } });

    sayMissed(island, t, room);
    await refreshNuxtData("rooms");
    if (user === asked()) await navigateTo(`/rooms/${room.chatId}`);
  } catch (error) {
    if (user === asked()) actionFailure.value = failureText(error, t("room.error.open_failed"));
  } finally {
    talking.value = false;
  }
}

// The form opens on the profile as it stands saved, read at each press.
async function openProfile(): Promise<void> {
  const user = asked();

  profileReading.value = true;
  actionFailure.value = "";

  try {
    const read = await $fetch<UserProfile>(`/api/users/${encodeURIComponent(user)}/profile`);

    if (user !== asked()) return;

    profile.value = read;
    editingProfile.value = true;
  } catch (error) {
    if (user === asked()) actionFailure.value = failureText(error, t("account.error.profile_read_failed"));
  } finally {
    profileReading.value = false;
  }
}

// The user menu reads the person's name from the session, which the save wrote again.
async function profileSaved(): Promise<void> {
  await refreshSession();
  await fetchPerson();
}

function messageSaved(message: string): void {
  if (person.value !== null) person.value = { ...person.value, message };
}

watch(
  () => route.params.user,
  () => {
    failure.value = "";
    talking.value = false;
    actionFailure.value = "";
    picturing.value = false;
    editingProfile.value = false;
    profile.value = null;
    void read();
  },
  { immediate: true }
);
</script>
