import { agency, agencyCall } from "./agency";

import type { BasePromptsView, BasePromptView } from "#shared/base-prompts";
import type { H3Event } from "h3";

// One base prompt as the agency's prompt documents answer it (the agency's `docs/api.md`, 「prompt-documents」): the
// listing carries the row's label, length and release fields beside the document's own, which the vendored client's
// `PromptDocument` does not name.
interface BasePromptRow {
  name: string;
  kind: string;
  text: string;
  label?: string | null;
  characters?: number | null;
  followsRelease?: boolean | null;
  differsFromRelease?: boolean | null;
}

/** One base prompt as the screen reads it; a release field the agency leaves out reads as the person's own text that
 * does not differ, which offers no put-back. */
export function basePromptViewOf(row: BasePromptRow): BasePromptView {
  return {
    name: row.name,
    label: row.label ?? row.name,
    text: row.text,
    characters: row.characters ?? [...row.text].length,
    followsRelease: row.followsRelease === true,
    differsFromRelease: row.differsFromRelease === true
  };
}

/** Every base prompt the agency holds, the other prompt documents left out. */
export async function readBasePrompts(madeFor: H3Event): Promise<BasePromptsView> {
  const answer = await agencyCall(agency(madeFor).GET("/prompt-documents", { params: { query: { kind: "base" } } }));
  const rows = answer.items as unknown as BasePromptRow[];

  return { prompts: rows.filter((row) => row.kind === "base").map(basePromptViewOf) };
}

/** A base prompt put back to following the release: the agency writes the release's text into it at once and every
 * start after writes it again (the agency's `docs/base-prompts.md`, 「The text follows the release」). */
export async function followBasePromptRelease(name: string, madeFor: H3Event): Promise<BasePromptsView> {
  await agencyCall(agency(madeFor).PATCH("/prompt-documents/{documentName}", { params: { path: { documentName: name } }, body: { action: "follow" } }));

  return await readBasePrompts(madeFor);
}
