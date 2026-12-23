<template>
  <!-- Conversation history (docs/web.md, 「Settings」, the messengers section): for every reader with a user of the
       account service, the administrator as anyone, one row for each chat service they set a messenger account on, with
       a switch keeping or not the messages of the rooms that account reads that stand on no room list, their own choice
       else the service's, and, where the service lists its rooms, a button opening the rooms of their account there that
       were never added, each with its own choice over theirs. Every choice takes effect as it is made; nothing kept
       before is removed. While the first read goes the group keeps its rows' place with a skeleton, and a first read
       that failed says so there; a reader answered no service is shown nothing. -->
  <EmptyState v-if="services !== null && services.length === 0" class="py-3" :text="$t('messengers.message.keeping_none')" />
  <div v-else class="flex flex-col gap-2" data-messenger-keeping>
    <SettingsGroup>
      <p class="pb-2 text-sm whitespace-pre-line text-toned">{{ $t("messengers.message.keeping_intro") }}</p>
      <ContentSkeleton
        v-if="services === null && failed === ''"
        :rows="1"
        list-class="flex flex-col divide-y divide-default"
        :label="$t('messengers.status.keeping_services_loading')"
        data-keeping-loading
      >
        <div class="flex items-center gap-4 py-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/4" />
            <SkeletonLine width="w-1/3" />
          </div>
          <SkeletonBar class="h-5 w-9 shrink-0 rounded-full" />
        </div>
      </ContentSkeleton>
      <FailedRead v-else-if="services === null" class="py-3" :message="failed" :reading="reading" data-keeping-failed @retry="void read()" />
      <SettingsRow
        v-for="service in services ?? []"
        :key="service.service"
        :label="service.label"
        :description="service.keep ? $t('messengers.label.keeping_on') : $t('messengers.label.keeping_off')"
        :data-keeping-service="service.service"
      >
        <UTooltip v-if="service.listsRooms" :text="$t('messengers.action.keeping_rooms')">
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-settings-outline"
            :aria-label="$t('messengers.action.keeping_rooms')"
            data-keeping-rooms
            @click="openRooms(service)"
          />
        </UTooltip>
        <span v-else class="size-8 shrink-0" aria-hidden="true" />
        <USwitch
          :model-value="service.keep"
          :aria-label="$t('messengers.label.keeping_switch', { service: service.label })"
          :disabled="busy === service.service"
          data-keeping-switch
          @update:model-value="(keep: boolean) => setService(service, keep)"
        />
      </SettingsRow>
    </SettingsGroup>

    <p v-if="services !== null && failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>

    <SettingsDialog v-model:open="roomsOpen" :title="roomsOf?.label ?? ''" :description="$t('messengers.label.keeping_title')">
      <div class="flex flex-col" data-keeping-room-list :aria-busy="loading">
        <ContentSkeleton v-if="rooms === null && roomsFailed === ''" :rows="3" :label="$t('messengers.status.keeping_loading')">
          <SkeletonLine width="w-1/2" />
        </ContentSkeleton>

        <EmptyState v-else-if="rooms !== null && rooms.length === 0" data-keeping-rooms-empty :text="$t('messengers.message.keeping_rooms_empty')" />

        <SettingsGroup v-else-if="rooms !== null">
          <SettingsRow v-for="room in rooms" :key="room.id" :label="titleOf(room)" :data-keeping-room="room.id">
            <ChoiceSelect
              :model-value="choiceOf(room)"
              :items="choices"
              value-key="value"
              :aria-label="$t('messengers.label.room_keep', { room: titleOf(room) })"
              :disabled="roomBusy === room.id"
              class="w-44"
              data-keeping-room-choice
              @update:model-value="(value: string) => setRoom(room, value)"
            />
          </SettingsRow>
        </SettingsGroup>

        <UButton
          v-if="more"
          color="neutral"
          variant="ghost"
          class="self-center"
          :label="$t('messengers.action.keeping_more')"
          :loading="loading"
          data-keeping-more
          @click="readRooms()"
        />

        <p v-if="roomsFailed !== ''" role="alert" class="break-words text-sm text-error">{{ roomsFailed }}</p>
      </div>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import type { KeepingRoom, KeepingRoomPage, MessengerKeeping } from "#shared/types";

type Choice = "follow" | "keep" | "drop";

const { t } = useI18n();

const services = ref<MessengerKeeping[] | null>(null);
const failed = ref("");
const busy = ref("");
const reading = ref(false);

const roomsOpen = ref(false);
const roomsOf = ref<MessengerKeeping | null>(null);
const rooms = ref<KeepingRoom[] | null>(null);
const more = ref(false);
const next = ref<number | null>(null);
const loading = ref(false);
const roomsFailed = ref("");
const roomBusy = ref<number | null>(null);

const choices = computed(() => [
  { label: t("messengers.label.room_keep_follow"), value: "follow" },
  { label: t("messengers.label.room_keep_on"), value: "keep" },
  { label: t("messengers.label.room_keep_off"), value: "drop" }
]);

const path = (service: string): string => `/api/account/messengers/${encodeURIComponent(service)}`;

function titleOf(room: KeepingRoom): string {
  return room.title === null || room.title.trim() === "" ? t("messengers.label.untitled_room") : room.title;
}

function choiceOf(room: KeepingRoom): Choice {
  if (room.keep === null) return "follow";

  return room.keep ? "keep" : "drop";
}

async function read(): Promise<void> {
  reading.value = true;

  try {
    services.value = await $fetch<MessengerKeeping[]>("/api/account/messengers/keeping");
    failed.value = "";
  } catch (error) {
    failed.value = failureText(error, t("messengers.error.keeping_read_failed"));
  } finally {
    reading.value = false;
  }
}

async function setService(service: MessengerKeeping, keep: boolean): Promise<void> {
  busy.value = service.service;
  failed.value = "";

  try {
    const set = await $fetch<{ keep: boolean }>(`${path(service.service)}/keeping`, { method: "PUT", body: { keep } });

    service.keep = set.keep;
  } catch (error) {
    failed.value = failureText(error, t("messengers.error.keeping_failed"));
  } finally {
    busy.value = "";
  }
}

// The next page of the rooms of the reader's account on the service never added, after the last room it listed.
async function readRooms(): Promise<void> {
  const service = roomsOf.value;

  if (service === null) return;

  loading.value = true;

  try {
    const page = await $fetch<KeepingRoomPage>(`${path(service.service)}/rooms`, { query: next.value === null ? {} : { after: next.value } });

    rooms.value = [...(rooms.value ?? []), ...page.items];
    more.value = page.more;
    next.value = page.next;
    roomsFailed.value = "";
  } catch (error) {
    rooms.value ??= [];
    roomsFailed.value = failureText(error, t("messengers.error.keeping_rooms_failed"));
  } finally {
    loading.value = false;
  }
}

function openRooms(service: MessengerKeeping): void {
  roomsOf.value = service;
  rooms.value = null;
  more.value = false;
  next.value = null;
  roomsFailed.value = "";
  roomsOpen.value = true;
  void readRooms();
}

async function setRoom(room: KeepingRoom, value: string): Promise<void> {
  const service = roomsOf.value;

  if (service === null) return;

  const keep = value === "follow" ? null : value === "keep";

  roomBusy.value = room.id;
  roomsFailed.value = "";

  try {
    const set = await $fetch<{ keep: boolean | null }>(`${path(service.service)}/rooms/${room.id}/keeping`, { method: "PUT", body: { keep } });

    room.keep = set.keep;
  } catch (error) {
    roomsFailed.value = failureText(error, t("messengers.error.keeping_failed"));
  } finally {
    roomBusy.value = null;
  }
}

onMounted(() => {
  void read();
});

defineExpose({ read });
</script>
