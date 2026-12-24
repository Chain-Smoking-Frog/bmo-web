<template>
  <!-- The box a message or a job is written in, wherever one is sent from: the words, kept as a
       draft of this place, the long pastes that stand beside them as marks, and the files, which
       reach it by the clip button, a paste or a drop. What is attached stands in the box's head
       until it is sent, each with its own way out; what the place adds — a reply it answers, a
       choice it launches with — stands before the attachments and in the foot. -->
  <div
    class="flex min-h-0 flex-col"
    @dragover.prevent.stop="onDragOver"
    @dragleave="dragging = false"
    @drop.prevent.stop="onDrop"
    @keydown.capture="mentionKeydown"
    @keyup="mentionFollow"
    @click="mentionFollow"
    @focusout="onFocusOut"
  >
    <!-- The mention an @ starts: the room's people and agents, the choice moved by the arrows and taken by Enter,
         standing over the box so the list never covers what is being written (docs/web.md, the room screen's section
         on mentions). -->
    <div v-if="mentionOpen" data-mentions class="mb-2 flex min-h-0 flex-col overflow-hidden rounded-md border border-default bg-elevated shadow-sm">
      <ul role="listbox" :aria-label="$t('room.aria.mention_list')" class="max-h-56 overflow-y-auto py-1">
        <li v-for="(candidate, index) in mentionItems" :key="`${candidate.kind}:${candidate.person ?? ''}:${candidate.text}`">
          <button
            type="button"
            role="option"
            :aria-selected="index === mentionActive"
            :aria-label="candidate.kind === 'agent' ? $t('room.aria.mention_agent', { name: candidate.text }) : $t('room.aria.mention_person', { name: candidate.text })"
            class="flex w-full items-center gap-2 px-3 py-1.5 text-start text-sm"
            :class="index === mentionActive ? 'bg-muted text-highlighted' : 'text-muted'"
            @mousedown.prevent="chooseMention(index)"
            @mouseenter="aimMention(index)"
          >
            <UAvatar v-if="candidate.avatar !== undefined" v-bind="candidate.avatar" size="2xs" class="shrink-0" />
            <UIcon v-else :name="candidate.kind === 'agent' ? 'i-material-symbols-smart-toy-outline' : 'i-material-symbols-person-outline'" class="size-4 shrink-0 text-dimmed" aria-hidden="true" />
            <span data-mention-name class="truncate">{{ candidate.text }}</span>
          </button>
        </li>
      </ul>
    </div>

    <ChatInput
      v-model="typed"
      :split="props.split"
      :inline="props.inline"
      :label="props.label"
      :placeholder="dragging ? $t('room.placeholder.drop_here') : props.placeholder"
      :disabled="props.disabled"
      :busy="props.busy"
      :holds="attached.length > 0 || handed.length > 0 || props.adds"
      @submit="submit"
    >
      <template #body="{ placeholder, label, disabled, rootClass, wordsClass, enter }">
        <ComposerWords
          ref="words"
          v-model="typed"
          :pastes="pasted"
          :placeholder="placeholder"
          :label="label"
          :disabled="disabled"
          :root-class="rootClass"
          :words-class="wordsClass"
          :enter="enter"
          @update="onInput"
          @paste="onPaste"
          @keydown.esc="emit('escape', $event)"
        />
      </template>

      <template v-if="$slots.lead || attached.length > 0 || handed.length > 0" #header>
        <div class="flex min-w-0 flex-col gap-2">
          <slot name="lead" />

          <ul v-if="attached.length > 0 || handed.length > 0" class="flex flex-wrap gap-2">
            <!-- A secret saved through the clip stands as its name and kind until it is sent, holding no value
                 (docs/web.md, the room screen's attachments). -->
            <li
              v-for="secret in handed"
              :key="`secret:${secret.name}`"
              data-handed-secret
              class="flex min-w-0 items-center gap-2 rounded-sm border border-default px-2 py-1"
            >
              <UIcon name="i-material-symbols-key-outline" class="size-5 shrink-0 text-dimmed" />
              <span class="max-w-60 truncate text-sm text-muted">{{ $t("secrets.label.handed", { name: secret.name, kind: secret.kind }) }}</span>
              <UTooltip :text="$t('secrets.action.remove_handed', { name: secret.name })">
                <UButton
                  icon="i-material-symbols-close"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :aria-label="$t('secrets.action.remove_handed', { name: secret.name })"
                  @click="unhand(secret.name)"
                />
              </UTooltip>
            </li>
            <li v-for="picked in attached" :key="picked.key" data-picked class="min-w-0">
              <UChatAttachment
                :name="picked.file.name"
                :type="picked.file.type"
                :url="picked.previewUrl ?? undefined"
                :description="fileSizeText(picked.file.size)"
                size="sm"
                removable
                class="max-w-72"
                @remove="remove(picked.key)"
              />
            </li>
          </ul>
        </div>
      </template>

      <template #tools>
        <!-- A phone's file picker takes one file a tap, so a touch screen offers its photo picker
             beside it, where every tap adds one to the choice; a clip offers the administrator a secret too. A menu
             that would hold the file picker alone is no menu, and the clip opens the picker at once. -->
        <UDropdownMenu v-if="props.attachable && pickers.length > 1" :items="pickers" :content="pickerMenu">
          <UTooltip :text="$t('room.action.attach_file')">
            <UButton
              icon="i-material-symbols-attach-file"
              color="neutral"
              variant="ghost"
              :aria-label="$t('room.action.attach_file')"
              :disabled="props.disabled"
            />
          </UTooltip>
        </UDropdownMenu>
        <UTooltip v-else-if="props.attachable" :text="$t('room.action.attach_file')">
          <UButton
            icon="i-material-symbols-attach-file"
            color="neutral"
            variant="ghost"
            :aria-label="$t('room.action.attach_file')"
            :disabled="props.disabled"
            @click="picker?.click()"
          />
        </UTooltip>
        <!-- Beside the clip stands what a place puts there, the live talk's button in a room that has one (docs/web.md,
             the room screen's input box). -->
        <slot name="tools" />
      </template>
    </ChatInput>

    <!-- The pickers the clip opens, never drawn: the native attribute, which the console's own rule holds
         hidden against a unit bundle's styles (docs/web.md, 「Screens a unit brings」). -->
    <input v-if="props.attachable" ref="picker" data-attach-picker type="file" multiple hidden @change="onPick" />
    <input v-if="props.attachable" ref="mediaPicker" data-attach-media type="file" :accept="MEDIA_ACCEPT" multiple hidden @change="onPick" />
  </div>
</template>

<script setup lang="ts">
import { isPreviewable, pickFiles } from "~/domain/attachments";
import { fileSizeText } from "#shared/file-sizes";
import ComposerWords from "~/components/ComposerWords.vue";
import { useDraft, useDraftPastes } from "~/domain/drafts";
import { useMentions } from "~/domain/mentions";
import { useIsland } from "bmo-ui/app/domain/island";
import { composedText, isPasteEntry, pastedOf, standingPastes } from "~/domain/pasted";
import { TOUCH_QUERY } from "bmo-ui/app/domain/prompt";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { askSecret, composerPlace, emptyAsk, handedLines, useSecretForm, useSecretSaved } from "~/domain/secret-form";

import type { ComposedMessage, PickedFile } from "~/domain/attachments";
import type { MentionBox, MentionSources } from "~/domain/mentions";
import type { DraftKind } from "~/domain/drafts";
import type { AttachLimits } from "#shared/types";
import type { PastedText } from "~/domain/pasted";
import type { ComposerTray } from "~/domain/room-move";
import type { HandedSecret } from "~/domain/secret-form";
import type { DropdownMenuItem } from "@nuxt/ui";

interface Props {
  // Whose draft this is: the kind of place and which one of them.
  kind: DraftKind;
  draftId: string | number;
  placeholder: string;
  label?: string;
  disabled?: boolean;
  busy?: boolean;
  split?: boolean;
  // Whether what is sent from here may carry files. A place that cannot take them never offers
  // the clip, and a file pasted or dropped on it is left to the browser.
  attachable?: boolean;
  // What the place it sends to holds a file to: the largest one may be and how many one send carries, each with none
  // where the place declares none, so the box turns away on the spot what the place would refuse.
  attachLimits?: AttachLimits;
  // Whether the box is one line, its buttons on the words' last line (see ChatInput).
  inline?: boolean;
  // Who the room offers an @, where the place offers one at all: the people in it and the agents answering
  // it (docs/web.md, the room screen's section on mentions). A place that names none offers no mention.
  mention?: MentionSources;
  // Whether the clip offers a secret, which the place grants the administrator alone wherever it offers a clip
  // (docs/web.md, the secret store section).
  secrets?: boolean;
  // Whether the place adds something of its own to the next send, such as passages quoted over the box, so the box
  // sends even with no words or file in it.
  adds?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  label: undefined,
  disabled: false,
  busy: false,
  split: false,
  attachable: false,
  attachLimits: () => ({ largest: null, most: null }),
  inline: false,
  mention: undefined,
  secrets: false,
  adds: false
});

// `typing` says, as the reader types, whether the box holds words, for a place that tells others its reader is writing.
const emit = defineEmits<{ submit: [message: ComposedMessage]; escape: [event: KeyboardEvent]; typing: [holdsWords: boolean] }>();

const { t } = useI18n();
const island = useIsland(t);

const typed = useDraft(props.kind, props.draftId);

// The mention an @ starts in this box: the room's people and agents, and the words a pick leaves. A place that names
// nobody to mention offers none.
const { open: mentionOpen, items: mentionItems, active: mentionActive, track: mentionTrack, follow: mentionFollow, key: mentionKey, choose: chooseMention, aim: aimMention, close: closeMention } = useMentions(
  typed,
  () => words.value?.mentionBox() ?? null,
  () => props.mention ?? { people: [], agents: [] },
  () => props.mention !== undefined
);

// What the reader typed moves the mention and says whether the box holds words.
function onInput(): void {
  mentionTrack();
  emit("typing", typed.value.trim() !== "");
}

// A key the open list takes never reaches the box or the screen behind it, so Enter picks a name rather than sending
// the words, and the arrows never move the caret.
function mentionKeydown(event: KeyboardEvent): void {
  if (!mentionKey(event)) return;

  event.preventDefault();
  event.stopPropagation();
}

// Pressing away from the box puts the list away, unless the press was on the list itself, which keeps the keyboard.
function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;

  if (mentionOpen.value && (!(next instanceof Node) || !(event.currentTarget as HTMLElement | null)?.contains(next))) {
    closeMention();
  }
}

// The long pastes waiting beside the box, kept with the draft; the ones sent are those whose mark
// still stands in it.
const pasted = useDraftPastes(props.kind, props.draftId);
const shownPastes = computed<PastedText[]>(() => standingPastes(typed.value, pasted.value));
const attached = ref<PickedFile[]>([]);
const dragging = ref(false);
const picker = useTemplateRef<HTMLInputElement>("picker");
const mediaPicker = useTemplateRef<HTMLInputElement>("mediaPicker");
const touch = useNarrow(TOUCH_QUERY);

// A picker asked for pictures and videos alone opens a phone's own photo picker.
const MEDIA_ACCEPT = "image/*,video/*";

const pickers = computed<DropdownMenuItem[]>(() => [
  ...(touch.value ? [{ label: t("room.action.attach_media"), icon: "i-material-symbols-photo-library-outline", onSelect: () => mediaPicker.value?.click() }] : []),
  { label: t("room.action.attach_document"), icon: "i-material-symbols-draft-outline", onSelect: () => picker.value?.click() },
  ...(props.secrets ? [{ label: t("room.action.attach_secret"), icon: "i-material-symbols-key-outline", onSelect: askHanded }] : [])
]);

// The secrets saved through this box's clip: each a name and its kind's words, and never a value. They are this
// box's alone, kept in no draft, and go into the room as the pack's line when the box is sent.
const secretForm = useSecretForm();
const secretSaved = useSecretSaved();
const handed = ref<HandedSecret[]>([]);
const place = computed(() => composerPlace(props.kind, props.draftId));

// The menu hands the focus back to the clip as it closes, which a form opened from it would read as a press outside
// itself and close on; so a menu closing on the secret form leaves the focus where the form put it.
let formFromMenu = false;
const pickerMenu = {
  side: "top" as const,
  align: "start" as const,
  onCloseAutoFocus: (event: Event) => {
    if (formFromMenu) event.preventDefault();

    formFromMenu = false;
  }
};

function askHanded(): void {
  formFromMenu = true;
  askSecret(secretForm, emptyAsk(), { kind: "composer", place: place.value });
}

watch(secretSaved, (saved) => {
  if (saved === null || saved.target.kind !== "composer" || saved.target.place !== place.value) return;

  handed.value = [...handed.value.filter((one) => one.name !== saved.handed.name), saved.handed];
});

function unhand(name: string): void {
  handed.value = handed.value.filter((one) => one.name !== name);
}
const words = useTemplateRef<{ focus: () => void; element: () => HTMLElement | null; insertPaste: (key: string) => void; mentionBox: () => MentionBox | null }>("words");

function submit(): void {
  if (props.disabled || props.busy) {
    return;
  }

  const typedText = composedText(typed.value, shownPastes.value);
  const handedText = handedLines(t, handed.value, false);
  const text = handedText === "" ? typedText : typedText.trim() === "" ? handedText : `${typedText}\n\n${handedText}`;

  if (text.trim() === "" && attached.value.length === 0 && !props.adds) {
    return;
  }

  emit("submit", { text, files: [...attached.value] });
}

// A browser draws an image it already holds; everything else stands as its name and size.
function previewOf(file: File): string | null {
  return isPreviewable(file.type) ? URL.createObjectURL(file) : null;
}

// Files reach here three ways — the clip button, a drop, a paste into the box — and all three end
// in the same list, with anything refused said out loud rather than dropped.
function attach(files: readonly File[]): void {
  if (files.length === 0 || !props.attachable) {
    return;
  }

  const picked = pickFiles(t, attached.value, files, previewOf, props.attachLimits);

  attached.value = picked.files;

  for (const refusal of picked.refusals) {
    island.say({ ...refusal, tone: "warning" });
  }
}

function remove(key: string): void {
  const going = attached.value.find((picked) => picked.key === key);

  if (going?.previewUrl != null) {
    URL.revokeObjectURL(going.previewUrl);
  }

  attached.value = attached.value.filter((picked) => picked.key !== key);
}

// The box emptied after a send. A place that keeps showing the files — a room, whose feed stands
// them as sending — takes their previews over and lets them go itself.
function clear(options: { keepPreviews?: boolean } = {}): void {
  if (options.keepPreviews !== true) {
    for (const picked of attached.value) {
      if (picked.previewUrl !== null) {
        URL.revokeObjectURL(picked.previewUrl);
      }
    }
  }

  typed.value = "";
  pasted.value = [];
  attached.value = [];
  handed.value = [];
}

// The previews still in the tray go back to the browser with the box; the words stay as the draft.
onScopeDispose(() => {
  for (const picked of attached.value) {
    if (picked.previewUrl !== null) {
      URL.revokeObjectURL(picked.previewUrl);
    }
  }
});

function onPick(event: Event): void {
  const input = event.target as HTMLInputElement;

  attach([...(input.files ?? [])]);
  input.value = "";
}

function onDragOver(event: DragEvent): void {
  dragging.value = props.attachable && (event.dataTransfer?.types.includes("Files") ?? false);
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  attach([...(event.dataTransfer?.files ?? [])]);
}

// A picture in the clipboard arrives as a file with no name of its own; the editor keeps the text it was carrying, so
// pasted words still land in it — unless there are so many of them that they are text to hand over rather than to edit,
// and then a chip stands for them where the caret is, and the words go back in that place when the message is sent.
function onPaste(event: ClipboardEvent): void {
  const files = [...(event.clipboardData?.files ?? [])];

  if (files.length > 0 && props.attachable) {
    event.preventDefault();
    attach(files);

    return;
  }

  const text = event.clipboardData?.getData("text/plain") ?? "";

  if (!isPasteEntry(text)) {
    return;
  }

  event.preventDefault();

  const entry = pastedOf(text, pasted.value);

  pasted.value = [...pasted.value, entry];
  words.value?.insertPaste(entry.key);
}

// What the box holds and keeps nowhere, taken out of it for the box that takes its place, and put into that one. The
// files' previews go with them.
function handOver(): ComposerTray {
  const tray = { files: attached.value, handed: handed.value };

  attached.value = [];
  handed.value = [];

  return tray;
}

function takeOver(tray: ComposerTray): void {
  attached.value = [...tray.files, ...attached.value];
  handed.value = [...tray.handed, ...handed.value];
}

defineExpose({ focus: () => words.value?.focus(), attach, clear, handOver, takeOver });
</script>
