<template>
  <!-- The words of a box written in, as an editor kept to plain text, where a long paste stands as a chip in the place
       it was pasted. The draft stays a string; this converts it to the editor's document and back at its own edge. -->
  <div
    :class="props.rootClass"
    class="relative flex min-w-0"
    @keydown.capture="onKeydown"
    @compositionend.capture="enter?.compositionend()"
    @paste.capture="onPasteCapture"
  >
    <UEditor
      ref="editor"
      data-composer-words
      role="textbox"
      aria-multiline="true"
      :aria-label="props.label"
      :model-value="doc"
      content-type="json"
      :starter-kit="STARTER_KIT"
      :mention="false"
      :image="false"
      :extensions="[pasteChip]"
      :placeholder="{ placeholder: () => props.placeholder, mode: 'firstLine' }"
      :editable="!props.disabled"
      :ui="{ root: 'min-w-0 flex-1', base: props.wordsClass }"
      @update:model-value="onDoc"
    />
  </div>
</template>

<script setup lang="ts">
import { mergeAttributes, Node } from "@tiptap/core";
import { VueNodeViewRenderer } from "@tiptap/vue-3";

import ComposerPasteChip from "~/components/ComposerPasteChip.vue";
import { offsetAt, positionAt, wordsDoc, wordsText } from "~/domain/composer-words";

import type { WordsDoc } from "~/domain/composer-words";
import type { MentionBox } from "~/domain/mentions";
import type { PastedText } from "~/domain/pasted";
import type { Editor } from "@tiptap/core";
import type { EnterKeys } from "bmo-ui/app/domain/prompt";

interface Props {
  // The pastes held beside the box: a mark of one of them in the words stands as its chip.
  pastes: readonly PastedText[];
  placeholder: string;
  label?: string;
  disabled?: boolean;
  // The classes the box gives the words' own element and the one around it (see ChatInput).
  wordsClass?: string;
  rootClass?: string;
  // The box's Enter rule, taken before the editor sees the key.
  enter?: EnterKeys;
}

const props = withDefaults(defineProps<Props>(), {
  label: undefined,
  disabled: false,
  wordsClass: undefined,
  rootClass: undefined,
  enter: undefined
});

const text = defineModel<string>({ required: true });

const emit = defineEmits<{ update: []; paste: [event: ClipboardEvent] }>();

// Every mark and block off, so what is written stays plain text; the drop cursor shows where a dragged chip lands.
const STARTER_KIT = {
  blockquote: false,
  bold: false,
  bulletList: false,
  code: false,
  codeBlock: false,
  gapcursor: false,
  heading: false,
  horizontalRule: false,
  italic: false,
  link: false,
  listItem: false,
  listKeymap: false,
  orderedList: false,
  strike: false,
  trailingNode: false,
  underline: false
} as const;

// The chip: one inline piece that is dragged as a whole and goes with one key press.
const pasteChip = Node.create<{ held: () => readonly PastedText[] }>({
  name: "paste",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  addOptions: () => ({ held: () => props.pastes }),
  addAttributes: () => ({
    key: {
      default: "",
      parseHTML: (element) => element.getAttribute("data-paste-key") ?? "",
      renderHTML: (attributes) => ({ "data-paste-key": attributes.key })
    }
  }),
  parseHTML: () => [{ tag: "span[data-paste-key]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes)],
  addNodeView: () => VueNodeViewRenderer(ComposerPasteChip)
});

const editor = useTemplateRef<{ editor: Editor | undefined }>("editor");

// The document the editor was last given, and the string it stands for: a string that comes back from the parent as
// it was sent keeps the document the editor made, so the caret and the undo history stay.
const doc = shallowRef<WordsDoc>(wordsDoc(text.value, props.pastes));
let held = text.value;

watch(text, (next) => {
  if (next === held) return;

  held = next;
  doc.value = wordsDoc(next, props.pastes);
});

watch(
  () => props.placeholder,
  () => {
    const current = editor.value?.editor;

    current?.view.dispatch(current.state.tr);
  }
);

watch(
  () => props.disabled,
  (disabled) => editor.value?.editor?.setEditable(!disabled)
);

function onDoc(next: WordsDoc): void {
  doc.value = next;
  held = wordsText(next, props.pastes);
  text.value = held;
  emit("update");
}

// Alt+Enter breaks the line here, as the textarea's own command does there; any other Enter is the box's rule.
function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    editor.value?.editor?.commands.blur();

    return;
  }

  if (event.key !== "Enter") return;

  if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    event.stopImmediatePropagation();
    editor.value?.editor?.commands.setHardBreak();

    return;
  }

  props.enter?.keydown(event);
}

// A paste the box takes for itself never reaches the editor.
function onPasteCapture(event: ClipboardEvent): void {
  emit("paste", event);

  if (event.defaultPrevented) event.stopPropagation();
}

function insertPaste(key: string): void {
  editor.value?.editor?.chain().focus().insertContent({ type: "paste", attrs: { key } }).run();
}

// What a mention reads of the box: the draft, and the caret as an offset in it.
function mentionBox(): MentionBox | null {
  const current = editor.value?.editor;

  if (current === undefined) return null;

  const json = (): WordsDoc => current.getJSON() as WordsDoc;

  return {
    get value() {
      return wordsText(json(), props.pastes);
    },
    get selectionStart() {
      return offsetAt(json(), current.state.selection.from, props.pastes);
    },
    focus: () => current.commands.focus(),
    setSelectionRange: (start, end) => {
      const from = start ?? 0;

      current.commands.setTextSelection({ from: positionAt(json(), from, props.pastes), to: positionAt(json(), end ?? from, props.pastes) });
    }
  };
}

defineExpose({
  focus: () => editor.value?.editor?.commands.focus(),
  element: (): HTMLElement | null => editor.value?.editor?.view.dom ?? null,
  insertPaste,
  mentionBox
});
</script>
