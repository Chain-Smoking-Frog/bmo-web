<!-- A pipeline drawn as a node graph (docs/web.md, 「Pipeline screen」): a card to each node with its input port on the
     left and its output ports on the right, a curved wire from an output port to the input port it leads to. A wire is
     drawn by dragging from an output port onto a card's input port or by pressing the one port and then the other,
     chosen by pressing it, and put somewhere else by dragging its end. The palette adds a node: a press puts it in
     the middle of what is in view, and on a wide screen a drag puts it where it is dropped. Where a refusal named a
     node or a wire it is marked. The canvas holds nothing: every change is told to the screen, which holds the draft. -->
<template>
  <div class="pipeline-editor flex h-full min-h-96 w-full min-w-0 gap-2" data-pipeline-canvas>
    <aside v-if="props.editable && !narrow" class="w-40 shrink-0 overflow-y-auto rounded-lg border border-default p-2" :aria-label="$t('pipelines.action.node_add')">
      <PipelinePalette @add="addAtMiddle" />
    </aside>

    <div
      ref="stage"
      class="pipeline-canvas relative min-w-0 flex-1 overflow-hidden rounded-md border border-default bg-default"
      :class="{ linking }"
      @dragover.prevent
      @drop.prevent="dropped"
    >
      <VueFlow
        :id="flowId"
        :nodes="flowNodes"
        :edges="flowEdges"
        :min-zoom="0.5"
        :max-zoom="1.6"
        :nodes-draggable="props.editable"
        :nodes-connectable="props.editable"
        :edges-updatable="props.editable"
        :nodes-focusable="false"
        :edges-focusable="false"
        :elements-selectable="false"
        :connect-on-click="props.editable"
        :zoom-on-double-click="false"
        :delete-key-code="null"
        @connect="connected"
        @edge-update="rewired"
        @node-drag-stop="({ node }) => emit('move', node.id, Math.round(node.position.x), Math.round(node.position.y))"
        @edge-click="({ edge }) => emit('select', { kind: 'edge', id: edge.id })"
        @pane-click="choosePane()"
      >
        <template v-for="kind in KINDS" :key="kind" #[`node-${kind}`]="{ id, data }">
          <div class="relative h-18 w-50" :data-pipeline-node="id" :data-kind="kind" :data-fault="data.fault ? '' : undefined">
            <Handle
              type="target"
              :id="INPUT_PORT"
              :position="Position.Left"
              :connectable-start="false"
              class="pipe-port"
              :aria-label="$t('pipelines.aria.port_in', { name: data.name })"
              data-pipeline-port-in
            />

            <button
              type="button"
              class="flex size-full cursor-pointer flex-col justify-center rounded-lg border bg-elevated ps-3 text-start text-sm hover:bg-accented active:bg-accented"
              :class="[data.fault ? 'border-error' : 'border-default', portsOf(kind).length > 1 ? 'pe-20' : 'pe-6', chosen?.kind === 'node' && chosen.id === id && 'ring-2 ring-primary']"
              :aria-pressed="chosen?.kind === 'node' && chosen.id === id"
              data-pipeline-card
              @click="emit('select', { kind: 'node', id })"
            >
              <span class="flex min-w-0 items-center gap-1 text-muted">
                <UIcon :name="KIND_ICON[kind]" class="size-4 shrink-0" />
                <span class="truncate">{{ $t(KIND_LABEL[kind]) }}</span>
                <UIcon v-if="data.fault" name="i-material-symbols-error-outline" class="size-4 shrink-0 text-error" :aria-label="$t('pipelines.aria.fault')" data-pipeline-fault />
              </span>
              <span class="truncate text-highlighted">{{ data.name || data.key }}</span>
            </button>

            <template v-for="(port, index) in portsOf(kind)" :key="port">
              <span
                v-if="portsOf(kind).length > 1"
                class="pointer-events-none absolute end-4 -translate-y-1/2 text-sm text-muted"
                :style="{ top: portTop(index, portsOf(kind).length) }"
                data-pipeline-port-label
              >
                {{ $t(conditionKey(kind, port)) }}
              </span>
              <Handle
                type="source"
                :id="port"
                :position="Position.Right"
                :style="{ top: portTop(index, portsOf(kind).length) }"
                class="pipe-port"
                :aria-label="$t('pipelines.aria.port_out', { name: data.name, port: $t(conditionKey(kind, port)) })"
                :data-pipeline-port-out="port"
              />
            </template>
          </div>
        </template>

        <template #edge-wire="edge">
          <BaseEdge
            :id="edge.id"
            :path="curve(edge).path"
            :label="edge.data.label"
            :label-x="curve(edge).x"
            :label-y="curve(edge).y"
            label-show-bg
            :label-bg-padding="[6, 4]"
            :label-bg-border-radius="4"
            :marker-end="edge.markerEnd"
            :interaction-width="28"
            :class="['wire-pick', edge.data.fault && 'wire-fault', chosen?.kind === 'edge' && chosen.id === edge.id && 'wire-chosen']"
          />
        </template>
      </VueFlow>

      <UButton
        v-if="props.editable && narrow"
        class="absolute start-2 top-2"
        icon="i-material-symbols-add"
        :label="$t('pipelines.action.node_add')"
        color="neutral"
        variant="subtle"
        data-pipeline-palette-open
        @click="paletteOpen = true"
      />
    </div>

    <UDrawer v-if="props.editable && narrow" v-model:open="paletteOpen" :title="$t('pipelines.action.node_add')">
      <template #body>
        <PipelinePalette @add="addAtMiddle" />
      </template>
    </UDrawer>
  </div>
</template>

<script setup lang="ts">
import "@vue-flow/core/dist/style.css";

import { BaseEdge, Handle, MarkerType, Position, VueFlow, getBezierPath, useVueFlow } from "@vue-flow/core";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { INPUT_PORT, NODE_HEIGHT, NODE_WIDTH, portsOf } from "~/domain/pipeline-graph";
import { KINDS, KIND_ICON, KIND_LABEL, conditionKey, wireKey } from "~/domain/pipeline-words";

import type { Connection, EdgeProps } from "@vue-flow/core";
import type { PipelineNodeKind } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";
import type { PipelineDraft, PipelineSelection, Point } from "~/domain/pipeline-graph";

const props = defineProps<{
  draft: PipelineDraft;
  // Nothing is drawn, moved or added where the pipeline is an old version, which is only read.
  editable: boolean;
  selected: PipelineSelection | null;
  // The nodes and wires a refused save named.
  faults: PipelineFault;
}>();

const emit = defineEmits<{
  select: [selection: PipelineSelection | null];
  add: [kind: PipelineNodeKind, at: Point];
  move: [key: string, x: number, y: number];
  connect: [source: string, port: string, target: string];
  rewire: [id: string, source: string, port: string, target: string];
}>();

const { t } = useI18n();
const narrow = useNarrow();
const flowId = useId();
const { connectionStartHandle, connectionClickStartHandle, viewport, fitView, setCenter, setViewport, screenToFlowCoordinate, onNodesInitialized } = useVueFlow(flowId);

const stage = useTemplateRef<HTMLElement>("stage");
const paletteOpen = ref(false);

const linking = computed(() => connectionStartHandle.value !== null || connectionClickStartHandle.value !== null);
const chosen = computed(() => props.selected);

const DRAG_KIND = "application/x-pipeline-kind";
// How far a node added on top of another is moved, so its card is not hidden under the one there.
const NUDGE = 24;
// The least zoom the card's 14 pixel words are drawn no smaller than twelve pixels at, and the gap kept left of the first card.
const READABLE_ZOOM = 0.9;
const EDGE_GAP = 16;

const flowNodes = computed(() => {
  const faulty = new Set(props.faults.nodes);

  return props.draft.nodes.map((node) => ({ ...node, data: { ...node.data, fault: faulty.has(node.id) } }));
});

const flowEdges = computed(() => {
  const faulty = new Set(props.faults.edges);
  const kinds = new Map(props.draft.nodes.map((node) => [node.id, node.type]));

  return props.draft.edges.map((edge) => ({
    ...edge,
    type: "wire",
    markerEnd: MarkerType.ArrowClosed,
    data: { ...edge.data, label: labelOf(kinds.get(edge.source), edge.data.when, edge.data.max), fault: faulty.has(edge.id) }
  }));
});

// A wire's words: the condition it is taken on, and the most times a `fail` wire is taken.
function labelOf(kind: PipelineNodeKind | undefined, when: "always" | "pass" | "fail", max: number | null): string {
  const key = wireKey(kind ?? "work", when);

  if (key === null) return "";

  return when === "fail" && max !== null ? t("pipelines.label.wire_max", { when: t(key), max }) : t(key);
}

// The height an output port stands at on a card: one port in the middle, several evenly apart.
function portTop(index: number, count: number): string {
  return `${((index + 1) * 100) / (count + 1)}%`;
}

function curve(edge: EdgeProps): { path: string; x: number; y: number } {
  const [path, x, y] = getBezierPath({
    sourceX: edge.sourceX,
    sourceY: edge.sourceY,
    sourcePosition: edge.sourcePosition,
    targetX: edge.targetX,
    targetY: edge.targetY,
    targetPosition: edge.targetPosition
  });

  // The library draws no label at a coordinate of zero.
  return { path, x: x || 0.01, y: y || 0.01 };
}

function connected(connection: Connection): void {
  if (connection.sourceHandle !== null && connection.sourceHandle !== undefined) emit("connect", connection.source, connection.sourceHandle, connection.target);
}

function rewired({ edge, connection }: { edge: { id: string }; connection: Connection }): void {
  if (connection.sourceHandle !== null && connection.sourceHandle !== undefined) emit("rewire", edge.id, connection.source, connection.sourceHandle, connection.target);
}

// A press on the empty canvas chooses nothing and gives up a wire begun by a press.
function choosePane(): void {
  connectionClickStartHandle.value = null;
  emit("select", null);
}

// A card's place is its top left, so the point a node is added at is moved up and left by half a card.
function placeAt(centre: Point): Point {
  const place = { x: Math.round(centre.x - NODE_WIDTH / 2), y: Math.round(centre.y - NODE_HEIGHT / 2) };

  while (props.draft.nodes.some((node) => Math.abs(node.position.x - place.x) < NUDGE && Math.abs(node.position.y - place.y) < NUDGE)) {
    place.x += NUDGE;
    place.y += NUDGE;
  }

  return place;
}

function addAtMiddle(kind: PipelineNodeKind): void {
  const box = stage.value?.getBoundingClientRect();

  if (box === undefined) return;

  emit("add", kind, placeAt(screenToFlowCoordinate({ x: box.left + box.width / 2, y: box.top + box.height / 2 })));
  paletteOpen.value = false;
}

function dropped(event: DragEvent): void {
  const kind = event.dataTransfer?.getData(DRAG_KIND);

  if (!props.editable || kind === undefined || !KINDS.includes(kind as PipelineNodeKind)) return;

  emit("add", kind as PipelineNodeKind, placeAt(screenToFlowCoordinate({ x: event.clientX, y: event.clientY })));
}

// Fitted as its cards are first measured, never so far out that the words are drawn under twelve pixels: a graph wider
// than the view is shown from its first node and panned to the rest. A node added and chosen is brought to the middle.
onNodesInitialized(() => {
  const node = props.selected?.kind === "node" ? props.draft.nodes.find((one) => one.id === props.selected?.id) : undefined;

  if (node !== undefined) {
    void setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + NODE_HEIGHT / 2, { zoom: viewport.value.zoom });

    return;
  }

  void fitView({ padding: 0.05, minZoom: READABLE_ZOOM, maxZoom: 1 }).then(() => {
    if (viewport.value.zoom > READABLE_ZOOM + 0.001 || props.draft.nodes.length === 0) return;

    const left = Math.min(...props.draft.nodes.map((one) => one.position.x));

    void setViewport({ ...viewport.value, x: EDGE_GAP - left * viewport.value.zoom });
  });
});
</script>

<style>
/* A finger on the canvas moves the canvas or draws on it, never the page around it. */
.pipeline-canvas {
  touch-action: none;
}

.pipeline-canvas .vue-flow__edge-path {
  stroke: var(--ui-text-muted);
  stroke-width: 1.5;
}

.pipeline-canvas .vue-flow__edge-path.wire-fault {
  stroke: var(--ui-error);
  stroke-width: 2.5;
}

.pipeline-canvas .vue-flow__edge-path.wire-chosen {
  stroke: var(--ui-primary);
  stroke-width: 2.5;
}

.pipeline-canvas .vue-flow__edge-text {
  fill: var(--ui-text);
  font-size: 14px;
}

.pipeline-canvas .vue-flow__edge-textbg {
  fill: var(--ui-bg);
}

.pipeline-canvas .vue-flow__edge:has(.wire-pick) {
  cursor: pointer;
}

.pipeline-canvas .vue-flow__edge:has(.wire-pick):hover .vue-flow__edge-textbg,
.pipeline-canvas .vue-flow__edge:has(.wire-pick):active .vue-flow__edge-textbg {
  fill: var(--ui-bg-accented);
}

.pipeline-canvas .vue-flow__arrowhead polyline {
  stroke: var(--ui-text-muted);
  fill: var(--ui-text-muted);
}

.pipeline-canvas .vue-flow__edgeupdater {
  fill: var(--ui-bg);
  stroke: var(--ui-primary);
  stroke-width: 2;
  cursor: grab;
}

.pipeline-canvas .vue-flow__handle.pipe-port {
  z-index: 2;
  width: 20px;
  height: 20px;
  border: 2px solid var(--ui-border-accented);
  border-radius: 9999px;
  background: var(--ui-bg);
  cursor: crosshair;
}

.pipeline-canvas .vue-flow__handle.pipe-port.vue-flow__handle-left {
  left: -10px;
}

.pipeline-canvas .vue-flow__handle.pipe-port.vue-flow__handle-right {
  right: -10px;
}

/* The mark a finger reaches is wider than the dot drawn. */
.pipeline-canvas .vue-flow__handle.pipe-port::after {
  content: "";
  position: absolute;
  inset: -8px;
}

.pipeline-canvas .vue-flow__handle.pipe-port:hover,
.pipeline-canvas .vue-flow__handle.pipe-port:active,
.pipeline-canvas .vue-flow__handle.pipe-port.connecting,
.pipeline-canvas.linking .vue-flow__handle.pipe-port.valid {
  border-color: var(--ui-primary);
  background: var(--ui-bg-accented);
}
</style>
