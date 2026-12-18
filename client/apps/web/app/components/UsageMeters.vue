<template>
  <UPopover :content="{ align: 'end' }" :ui="{ content: 'w-96 max-w-[calc(100vw-1rem)] flex flex-col gap-3 p-3' }">
    <!-- The two limit windows of the slot the chat runs on, or one honest dash for a provider with
         no limit, on every title bar and nothing else. One axis: a percentage is what a window is, and a count of
         tokens set beside one is read as though it were another percentage.
         A phone's bar has no room even for the two — the room's own name was being cut to fit
         them — so below that width they fold into the one mark that opens them, and the mark
         carries the louder of them in its colour: an icon standing in for a share at red says
         red. Everything they say is a press away either way, since the press is the same press
         that was always there.

         The letters here are the interface's own face, not a typewriter's: only the digits want
         a fixed width, and they get it from the figures being tabular rather than from dragging
         the Korean along into a monospace stack that has no Korean in it. -->
    <!-- The library's own button at the bar's size, its hover on its own shape. On a short bar it is an
         icon alone (docs/web.md, 「The title bar」), the library's square icon button like every icon
         button of the bar, named on hover. The login it stands for is named there too, since the folded mark has nowhere else to
         say it. -->
    <UTooltip :text="tipText" :disabled="!short && !pinned">
      <UButton
        color="neutral"
        variant="ghost"
        class="shrink-0 tabular-nums @3xl/title-bar:shrink"
        :square="short"
        :aria-label="$t('usage.title.remaining')"
        data-usage-mark
      >
        <UIcon name="i-material-symbols-speed" class="size-5 shrink-0 @3xl/title-bar:hidden" :class="toneClass(loudest)" />

        <SkeletonStatus v-if="titleInitial" class="hidden @3xl/title-bar:block" :label="$t('usage.status.loading')"><SkeletonBar class="h-4 w-32" /></SkeletonStatus>
        <span v-else class="hidden @3xl/title-bar:contents">
          <!-- What the reader pinned from the popover, each on the bar in the popover's order and cut off at the end
               rather than pushing the room's name along; with nothing pinned, the slot the chat runs on. -->
          <span v-if="pinned" class="flex max-w-[28rem] min-w-0 items-center gap-x-3 overflow-hidden whitespace-nowrap">
            <UsageTitleSegment v-for="item in pinnedNow" :key="item.key" :item="item" :name="item.group !== null ? slotName(item.group) : item.source.name" :now="now" />
          </span>
          <template v-else>
          <!-- The slot the chat runs on, under its provider's name: the agency's answer, never the screen's pick. -->
          <template v-if="usage.active !== null">
            <span class="max-w-32 truncate text-sm text-muted">{{ slotName(usage.active) }}</span>
            <!-- Which login the two figures are of, where the agency holds more than one to tell apart.
                 Two logins report the same windows, each about its own limit, so a figure with no
                 login named is a figure about nobody. -->
            <template v-if="accountName !== null">
              <span class="text-muted">·</span>
              <span class="max-w-32 truncate text-sm text-muted">{{ accountName }}</span>
            </template>
            <span class="text-muted">·</span>
          </template>
          <!-- A provider with no login and no window has no limit to show, so it stands as its name and what it has
               left in money where the agency reads a balance, and one dash where it reads none, rather than as two
               windows it does not have. -->
          <template v-if="limitless(usage.active)">
            <span v-if="usage.active?.balance" class="tabular-nums text-muted"><span class="text-sm text-muted">{{ $t("usage.label.balance") }}</span> {{ moneyText(usage.active.balance) }}</span>
            <span v-else class="text-muted"><span class="text-sm text-muted">{{ $t("usage.title.remaining") }}</span> —</span>
          </template>
          <template v-else>
            <span :class="toneClass(shareTone(liveWindow(session, now)))">
              <span class="text-sm text-muted">{{ $t("usage.label.window_session") }}</span> {{ shareText(liveWindow(session, now)) }}
            </span>
            <span class="text-muted">·</span>
            <span :class="toneClass(shareTone(liveWindow(weekly, now)))">
              <span class="text-sm text-muted">{{ $t("usage.label.window_weekly") }}</span> {{ shareText(liveWindow(weekly, now)) }}
            </span>
          </template>
          </template>
        </span>
      </UButton>
    </UTooltip>

    <template #content>
      <ReadFailure :failure="usageFailure" :message="usageFailureText" :reading="usageReading" @retry="rereadAll()" />
      <UAlert v-if="pinFailure !== ''" color="error" variant="subtle" :description="pinFailure" />
      <ContentSkeleton v-if="usageInitial" :rows="3" listClass="flex flex-col gap-3" :label="$t('usage.status.loading')">
        <div class="flex flex-col gap-1">
          <SkeletonLine width="w-24" />
          <SkeletonLine width="w-full" />
        </div>
      </ContentSkeleton>
      <div v-if="!usageInitial && (usageStatus === 'success' || usageLoaded)" class="flex flex-col gap-3">
        <div class="flex flex-col gap-2">
          <!-- Where these figures are settled: which logins the road walks, in what order and
               which of them are on. A mark standing on every screen leads to the page it is
               about: the reader's own logins on their own supply page, the figures being each
               reader's own, an administrator's no different. -->
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-medium text-muted">{{ $t("usage.title.remaining") }}</p>
            <UButton
              :to="OWN_ACCOUNTS_ADDRESS"
              size="sm"
              color="neutral"
              variant="link"
              trailing-icon="i-material-symbols-chevron-right"
              :label="$t('usage.label.claude_accounts')"
            />
          </div>

          <!-- Every registered account as a group of its own, in the agency's order, whichever of them is
               serving: each login keeps its own limit, so each keeps its own figures. A slot on a provider with
               no login stands ahead of them. -->
          <div v-for="group in groups" :key="group.id" class="flex flex-col gap-1">
            <!-- The group's name on a line of its own. -->
            <div class="flex min-w-0 items-center justify-between gap-2">
              <p class="min-w-0 truncate text-sm font-medium text-muted">{{ groupName(group) }}</p>
              <UsagePinButton :name="groupName(group)" :pinned="pins.includes(groupPin(group))" @toggle="toggle(groupPin(group))" />
            </div>

            <UsageFigures :group="group" :now="now" />
          </div>

          <EmptyState v-if="groups.length === 0" :text="$t('usage.status.no_accounts')" />
        </div>
      </div>

      <!-- The administrator's own usage sources under the accounts, as every person reads theirs. -->
      <USeparator />
      <UsageSourcesSection />
    </template>
  </UPopover>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useInitialRead } from "bmo-ui/app/domain/loading";
import { OWN_ACCOUNTS_ADDRESS } from "~/domain/accounts";
import { useReadFailure } from "~/domain/events";
import { useTitleBarShort } from "~/domain/title-bar";
import { modeLabel } from "~/domain/status";
import { knownMode, limitless, liveWindow, loudestTone, moneyText, shareText, shareTone, slotLoginText, titleWindows, toneClass, usageGroups } from "~/domain/usage";
import { useUsageRead } from "~/domain/usage-read";
import { groupPin, pinnedItems, pinsLoudest } from "~/domain/usage-pins";
import { useUsagePins } from "~/domain/usage-pins-read";
import { sourcesLoudest } from "~/domain/usage-sources";
import { useUsageSourcesRead } from "~/domain/usage-sources-read";

import { loginText } from "#shared/claude-logins";
import type { FallbackView } from "#shared/types";
import type { UsageGroup, UsageTone } from "~/domain/usage";

const { t } = useI18n();
const short = useTitleBarShort();

// The figures are the agency's, so the same numbers stand on every screen and every screen reads them from one
// place.
const { usage, now, refresh, status: usageStatus, error: usageError, initial: usageInitial, loaded: usageLoaded, reading: usageReading } = useUsageRead();

// The route chooser reads the fallback under this key, and a change made there reads it again; the slot the chat
// runs on may have moved with it, so the figures are read again at once rather than at the next minute.
const { data: fallbackShared } = useNuxtData<FallbackView>("fallback");

watch(fallbackShared, () => void refresh({ dedupe: "defer" }));

const usageFailureText = computed(() => failureText(usageError.value, t("usage.error.read_failed")));

function rereadAll(): void {
  void refresh();
}

// Held where the title stands rather than in the popover, so the read the bot's return brings is
// made whether the popover is open or not.
const usageFailure = useReadFailure({
  failed: () => usageError.value !== undefined && usageError.value !== null,
  reading: () => usageReading.value,
  reread: rereadAll
});

// Each account as a group of its own, and the slot the chat runs on where it is no account.
const groups = computed(() => usageGroups(usage.value));

// Whose figures the title's are is the agency's answer: the provider the road answers on and the login it walks to
// now, not the head of the account order.
const accountName = computed(() => slotLoginText(t, usage.value.active));
const focusedWindows = computed(() => titleWindows(usage.value.active));
const session = computed(() => focusedWindows.value[0]);
const weekly = computed(() => focusedWindows.value[1]);

// What the folded mark reads as: the loudest of the two windows it stands for. Those two are the
// whole of the bar, so the mark stands for the whole of it.
// The reader's own usage sources speak in it too, so a source running low is not hidden by the folding.
const { sources, status: sourcesStatus } = useUsageSourcesRead();
const sourcesInitial = useInitialRead(sourcesStatus);

// What the reader pinned to the bar, and what of it stands now, in the popover's order. A pin whose target is gone
// stays kept and is skipped; with nothing standing the bar is the slot the chat runs on, as it is for a reader who
// pinned nothing.
const { pins, settled: pinsSettled, failure: pinFailure, toggle } = useUsagePins();
const pinnedNow = computed(() => pinnedItems(pins.value, groups.value, sources.value));
const pinned = computed(() => pinnedNow.value.length > 0);

// The bar is not drawn until what decides it has been read, so the chat's slot is not shown for a moment and taken
// away again.
const titleInitial = computed(() => usageInitial.value || !pinsSettled.value || (pins.value.some((pin) => pin.startsWith("source:")) && sourcesInitial.value));

// The names of what is pinned, for the mark that stands for them where the bar folds.
const tipText = computed(() => {
  if (pinned.value) return t("usage.title.remaining_of", { name: pinnedNow.value.map((item) => (item.group !== null ? groupName(item.group) : item.source.name)).join(", ") });

  if (accountName.value === null || usage.value.active === null) return t("usage.title.remaining");

  return t("usage.title.remaining_of", { name: `${slotName(usage.value.active)} · ${accountName.value}` });
});

const loudest = computed<UsageTone>(() => {
  if (pinned.value) return pinsLoudest(pinnedNow.value, now.value);

  const tones = [loudestTone([liveWindow(session.value, now.value), liveWindow(weekly.value, now.value)]), sourcesLoudest(sources.value)];

  return tones.includes("error") ? "error" : tones.includes("warning") ? "warning" : "muted";
});

// A group of the popover under its provider's name, and the login after it where it is one.
function groupName(group: UsageGroup): string {
  return group.name === null ? slotName(group) : `${slotName(group)} · ${loginText(t, group.name, group.loginNumber, false)}`;
}

// A provider under this console's own name for it where it has one, and under the agency's label otherwise.
function slotName(slot: { provider: string; label: string }): string {
  const mode = knownMode(slot.provider);

  return mode === null ? slot.label : modeLabel(t, mode);
}
</script>
