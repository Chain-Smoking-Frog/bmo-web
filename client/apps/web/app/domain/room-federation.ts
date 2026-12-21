import type { RoomFederation, RoomFederationMember, RoomFederationSettings, RoomPermission } from "#shared/types";

// What a reader of a shared room may do there, by the rules the receiver judges each act with (the receiver's
// `docs/federation.md`), so the panel offers nothing the room would refuse.

export const ROOM_PERMISSIONS: readonly RoomPermission[] = ["read", "write", "invite", "kick", "redact", "settings", "bring_supervisor", "supervisor_tools"];

export interface RoomStanding {
  owner: boolean;
  leaves: boolean;
  accepts: boolean;
  votes: boolean;
  // Every setting, those that are not the owner's alone, or none.
  settings: "all" | "some" | "none";
}

export interface RoomMemberActs {
  // The permissions the reader may give the member and take back.
  grants: readonly RoomPermission[];
  admin: "appoint" | "dismiss" | null;
  transfer: boolean;
  kick: boolean;
}

const NOTHING: RoomMemberActs = { grants: [], admin: null, transfer: false, kick: false };

function mine(view: RoomFederation): RoomFederationMember | undefined {
  return view.members.find((member) => member.user === view.me);
}

// The owner before an admin before any other member.
function rank(view: RoomFederation, user: string): number {
  if (user === view.owner) return 0;

  return view.admins.includes(user) ? 1 : 2;
}

/** The other people of the room than the owner, who may be handed the room or voted for. */
export function roomCandidates(view: RoomFederation): RoomFederationMember[] {
  return view.members.filter((member) => member.sponsor === null && member.user !== view.owner);
}

export function roomStanding(view: RoomFederation): RoomStanding {
  const me = mine(view);

  if (me === undefined) return { owner: false, leaves: false, accepts: false, votes: false, settings: "none" };

  const owner = me.user === view.owner;
  const { succession, settings } = view;

  return {
    owner,
    leaves: !owner,
    accepts: view.transfer?.to === me.user,
    votes: succession.open && settings.succession_mode === "vote" && succession.voters.includes(me.user) && succession.votes[me.user] === undefined,
    settings: owner ? "all" : me.permissions.includes("settings") ? "some" : "none"
  };
}

export function roomMemberActs(view: RoomFederation, member: RoomFederationMember): RoomMemberActs {
  const me = mine(view);

  if (me === undefined || member.user === me.user || member.user === view.owner) return NOTHING;

  const owner = me.user === view.owner;
  const person = member.sponsor === null;

  return {
    grants: person && rank(view, me.user) <= 1 ? ROOM_PERMISSIONS.filter((permission) => me.permissions.includes(permission)) : [],
    admin: owner && person ? (view.admins.includes(member.user) ? "dismiss" : "appoint") : null,
    transfer: owner && person,
    kick: member.sponsor === me.user || (rank(view, me.user) <= rank(view, member.user) && me.permissions.includes("kick"))
  };
}

/** The settings a form changed from what it was opened with, as the receiver takes a change. */
export function settingsChange(before: RoomFederationSettings, after: RoomFederationSettings): Partial<RoomFederationSettings> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => before[key as keyof RoomFederationSettings] !== value));
}
