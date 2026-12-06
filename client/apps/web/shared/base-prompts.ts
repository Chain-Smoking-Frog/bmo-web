// The base prompts as the console reads them (the agency's `docs/base-prompts.md`): a whole text a run's system prompt
// opens with in place of the platform's harness opening, kept under a name, and whether its text follows the release.

/** One base prompt: its name, label and text, and whether the text is the release's or a person's own. */
export interface BasePromptView {
  name: string;
  label: string;
  text: string;
  characters: number;
  // Whether the text is written again from the release's seed file at every start, or is a person's own, left alone.
  followsRelease: boolean;
  // Whether the text differs from what the release gives now; false where the release gives this prompt none.
  differsFromRelease: boolean;
}

/** Every base prompt, in the agency's order. */
export interface BasePromptsView {
  prompts: BasePromptView[];
}
