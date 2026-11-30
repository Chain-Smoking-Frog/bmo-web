<template>
  <!-- One person's permissions tab on the people page (docs/web.md, 「System and organisation」, the permissions section): their console sections, a
       head changing only what they hold themselves, which is read beside the person; the administrator changes every
       one and reads nothing more. -->
  <FailedRead v-if="ownFailure !== ''" class="py-3" :message="ownFailure" :reading="ownReading" @retry="readOwn" />
  <PersonPermissions v-else-if="holds !== undefined" v-bind="props" :holds="holds" />
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useAdministrator } from "~/domain/access";

import type { PersonPaneProps } from "~/domain/person-panes";
import type { SectionRow } from "#shared/sections";

const props = defineProps<PersonPaneProps>();

const { t } = useI18n();
const administrator = useAdministrator();

// The reader's own sections, which bound what they change: none for the administrator, unread while they are read.
const own = ref<SectionRow[] | null | undefined>(undefined);
const ownFailure = ref("");
const ownReading = ref(false);
const holds = computed(() => (administrator.value ? null : own.value));

async function readOwn(): Promise<void> {
  if (administrator.value) return;

  ownReading.value = true;

  try {
    own.value = await $fetch<SectionRow[]>("/api/me/sections");
    ownFailure.value = "";
  } catch (error) {
    ownFailure.value = failureText(error, t("permissions.error.people_read_failed"));
  } finally {
    ownReading.value = false;
  }
}

onMounted(() => void readOwn());
</script>
