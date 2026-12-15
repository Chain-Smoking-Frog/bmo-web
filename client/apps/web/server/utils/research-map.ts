import { researchFetch } from "./research";

import type { ResearchOwner } from "./research";
import type { ResearchPreset, ResearchPresetLink, ResearchPresetMap, ResearchPresetNode, ResearchPresetPut, ResearchRunMap } from "#shared/research";

// The research unit's mind maps: the node presets and a run's map (its `docs/api.md`, 「presets」 and 「research
// runs」; docs/web.md, 「Research screen」). The unit judges whether a preset stands; the console only holds a body to
// its shape.

const CODES: Readonly<Record<string, string>> = {
  "bad-request": "research.error.failed",
  unauthorized: "research.error.failed",
  "no-route": "research.error.failed",
  failed: "research.error.failed",
  "upstream-failed": "research.error.failed",
  unavailable: "research.error.failed",
  forbidden: "research.error.forbidden"
};

const PRESET_READ = { ...CODES, "not-found": "research.error.no_preset" };
const PRESET_PUT = { ...CODES, "bad-request": "research.error.preset_refused" };
const PRESET_REMOVE = { ...CODES, "not-found": "research.error.no_preset", conflict: "research.error.preset_held" };
const RUN_MAP = { ...CODES, "not-found": "research.error.no_map" };

const linkOf = (link: ResearchPresetLink): ResearchPresetLink => ({ from: link.from, to: link.to, label: link.label ?? "" });

function nodeOf(node: ResearchPresetNode): ResearchPresetNode {
  return {
    key: node.key,
    ko: node.ko,
    en: node.en,
    holds: node.holds,
    optional: node.optional === true,
    ...(typeof node.x === "number" ? { x: node.x } : {}),
    ...(typeof node.y === "number" ? { y: node.y } : {})
  };
}

const mapOf = (map: ResearchPresetMap): ResearchPresetMap => ({ nodes: map.nodes.map(nodeOf), links: (map.links ?? []).map(linkOf) });

const presetOf = (preset: ResearchPreset): ResearchPreset => ({ name: preset.name, purpose: preset.purpose, map: mapOf(preset.map), updatedAt: preset.updatedAt });

const pathOf = (name: string): string => `/presets/${encodeURIComponent(name)}`;

/** A preset's name as a path holds it: null for one the unit could keep none under. */
export function researchPresetNameOf(value: string | undefined): string | null {
  return value !== undefined && /^[a-z0-9-]+$/.test(value) ? value : null;
}

const textual = (fields: Record<string, unknown>, names: readonly string[]): boolean => names.every((name) => typeof fields[name] === "string");

const placed = (value: unknown): boolean => value === undefined || value === null || Number.isFinite(value);

function fieldsOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isNode(value: unknown): boolean {
  const node = fieldsOf(value);

  return node !== null && textual(node, ["key", "ko", "en", "holds"]) && (node.optional === undefined || typeof node.optional === "boolean") && placed(node.x) && placed(node.y);
}

function isLink(value: unknown): boolean {
  const link = fieldsOf(value);

  return link !== null && textual(link, ["from", "to"]) && (link.label === undefined || typeof link.label === "string");
}

/** A preset to keep, read off a body: its map's nodes and links, each of its own shape, and its purpose. */
export function researchPresetPutOf(body: unknown): ResearchPresetPut | null {
  const fields = fieldsOf(body);
  const map = fieldsOf(fields?.map);

  if (fields === null || map === null || !Array.isArray(map.nodes) || !map.nodes.every(isNode)) return null;

  const links = map.links ?? [];
  const purpose = fields.purpose ?? "";

  if (!Array.isArray(links) || !links.every(isLink) || typeof purpose !== "string") return null;

  return { purpose, map: mapOf({ nodes: map.nodes as ResearchPresetNode[], links: links as ResearchPresetLink[] }) };
}

/** Every preset the unit keeps, by name. */
export async function readResearchPresets(owner: ResearchOwner): Promise<ResearchPreset[]> {
  return (await researchFetch<{ items: ResearchPreset[] }>(owner, "/presets", undefined, CODES)).items.map(presetOf);
}

export async function readResearchPreset(owner: ResearchOwner, name: string): Promise<ResearchPreset> {
  return presetOf(await researchFetch<ResearchPreset>(owner, pathOf(name), undefined, PRESET_READ));
}

/** A preset made under its name, or replaced whole. */
export async function putResearchPreset(owner: ResearchOwner, name: string, preset: ResearchPresetPut): Promise<ResearchPreset> {
  const init = { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(preset) };

  return presetOf(await researchFetch<ResearchPreset>(owner, pathOf(name), init, PRESET_PUT));
}

export async function removeResearchPreset(owner: ResearchOwner, name: string): Promise<void> {
  await researchFetch<null>(owner, pathOf(name), { method: "DELETE" }, PRESET_REMOVE);
}

export async function readResearchRunMap(owner: ResearchOwner, runId: number): Promise<ResearchRunMap> {
  const map = await researchFetch<ResearchRunMap>(owner, `/research-runs/${runId}/map`, undefined, RUN_MAP);

  return {
    subject: map.subject,
    nodes: map.nodes.map((node) => ({ key: node.key, name: node.name, parent: node.parent ?? null, required: node.required === true, stands: node.stands === true })),
    links: map.links.map(linkOf)
  };
}
