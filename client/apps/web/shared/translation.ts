import { TRANSLATION_PART_TOKENS, shownPart, textLanguage, translationParts } from "./translation-parts";

import type { DocumentLanguage, DocumentTranslationFailure } from "./types";

// How the console cuts a text for the translator and joins what comes back. Two texts go through it: a
// document the viewer shows, which is markdown, and a work order's plan or step result, which is either
// prose or the JSON a builder send answers in. The translator behind both is one, so only the cutting
// differs.
//
// Nothing here touches the disk or the network: the server cuts a text into the parts it hands over,
// the browser joins the parts that came back, and both read the same rules from here. Which language a
// text is in and how prose is cut stand in `translation-parts` and are handed on from here.

export { TRANSLATION_PART_TOKENS, shownPart, textLanguage, translationParts };

export function translationLanguage(language: DocumentLanguage): DocumentLanguage {
  return language === "en" ? "ko" : "en";
}

// What the translator's unit said of the last part it could not have translated, with the road it was asked on;
// empty where it reports nothing.
export function translationFailureLine(failure: DocumentTranslationFailure | null | undefined): string {
  if (failure === null || failure === undefined) {
    return "";
  }

  const road = [failure.provider, failure.model].filter((part) => part !== null).join(" · ");

  return `${failure.reason}${road === "" ? "" : ` (${road})`}`;
}
