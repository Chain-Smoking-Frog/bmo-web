// Where a room member's do-not-wake mute stands (docs/web.md, the room screen's members entry), on the console's
// road and the receiver's alike: by the person number the room's lines carry a chat service's member under, whose
// words reach the room under that number, and by their console account otherwise, whose words the receiver files
// under the account's own number on the record. None where the member has no number of their own to mute.
export type MemberMuteKey = { family: "members"; key: number } | { family: "accounts"; key: string };

export function memberMuteKey(member: { account: string | null; person: number | null }): MemberMuteKey | null {
  if (member.person !== null && Number.isSafeInteger(member.person)) return { family: "members", key: member.person };
  if (member.account !== null && /^\d+$/.test(member.account)) return { family: "accounts", key: member.account };

  return null;
}
