// Whether a prompt the release gives follows it, as every prompt screen marks it (the agency's
// `docs/agent-roles.md` and `docs/base-prompts.md`, 「The text follows the release」): a role's prompt, a role's prompt
// on one provider and a base prompt each either follow the release, written again from its file at every start, or
// hold a person's own text, which no start overwrites and which can be put back to the release.

/** Where a prompt stands against the release. */
export type ReleaseStanding = "follows" | "own" | "own-differs";

/** The standing a prompt's two release fields make. */
export function releaseStanding(follows: boolean, differs: boolean): ReleaseStanding {
  if (follows) return "follows";

  return differs ? "own-differs" : "own";
}

/** The pack's key for a standing's words. */
export function releaseStandingKey(standing: ReleaseStanding): string {
  return { follows: "agents.label.release_follows", own: "agents.label.release_own", "own-differs": "agents.label.release_own_differs" }[standing];
}

/** Whether a standing offers the put-back: a person's own text that differs from the release's. One equal to the
 * release's, or one the release gives no text for, has nothing to put back. */
export function offersPutBack(standing: ReleaseStanding): boolean {
  return standing === "own-differs";
}

/** Where a role's prompt on one provider stands, read off the role's two provider lists. */
export function providerStanding(role: { providerPromptsFollowing: readonly string[]; providerPromptsDiffering: readonly string[] }, provider: string): ReleaseStanding {
  return releaseStanding(role.providerPromptsFollowing.includes(provider), role.providerPromptsDiffering.includes(provider));
}
