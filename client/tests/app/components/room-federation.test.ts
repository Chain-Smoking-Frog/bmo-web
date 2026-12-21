import { describe, expect, test } from "bun:test";

import { ROOM_PERMISSIONS, roomCandidates, roomMemberActs, roomStanding, settingsChange } from "../../../apps/web/app/domain/room-federation";

import type { RoomFederation, RoomFederationMember, RoomPermission } from "../../../apps/web/shared/types";

// What a reader of a shared room is offered, by the rules the receiver judges each act with.

const OWNER = "@1:server-a";
const ADMIN = "@2:server-b";
const PERSON = "@3:server-b";
const AGENT = "@u3-agent:server-b";

function member(user: string, permissions: RoomPermission[], sponsor: string | null = null): RoomFederationMember {
  return { user, name: null, server: user.split(":")[1]!, sponsor, grants: permissions, permissions };
}

function room(me: string, over: Partial<RoomFederation> = {}): RoomFederation {
  return {
    me,
    owner: OWNER,
    admins: [ADMIN],
    members: [member(OWNER, [...ROOM_PERMISSIONS]), member(ADMIN, ["read", "write", "kick"]), member(PERSON, ["read", "write"]), member(AGENT, ["read"], PERSON)],
    settings: {
      title: "shared",
      supervisors_allowed: true,
      supervisor_messages_per_10min: 5,
      supervisors_answer_each_other: false,
      succession_wait_secs: 604_800,
      succession_mode: "vote",
      vote_early_close: true,
      succession_period_secs: 259_200,
      history_visible: true
    },
    transfer: null,
    succession: { claims: [], open: false, votes: {}, voters: [ADMIN] },
    ...over
  };
}

const acts = (view: RoomFederation, user: string) => roomMemberActs(view, view.members.find((one) => one.user === user)!);

describe("a shared room's reader", () => {
  test("who owns it manages every person, changes every setting and does not leave", () => {
    const view = room(OWNER);

    expect(roomStanding(view)).toEqual({ owner: true, leaves: false, accepts: false, votes: false, settings: "all" });
    expect(acts(view, ADMIN)).toEqual({ grants: [...ROOM_PERMISSIONS], admin: "dismiss", transfer: true, kick: true });
    expect(acts(view, PERSON).admin).toBe("appoint");
    expect(acts(view, AGENT)).toEqual({ grants: [], admin: null, transfer: false, kick: true });
    expect(acts(view, OWNER)).toEqual({ grants: [], admin: null, transfer: false, kick: false });
  });

  test("who is an admin gives only what they hold, and never touches the owner", () => {
    const view = room(ADMIN);

    expect(acts(view, PERSON)).toEqual({ grants: ["read", "write", "kick"], admin: null, transfer: false, kick: true });
    expect(acts(view, OWNER).kick).toBe(false);
    expect(roomStanding(view).settings).toBe("none");
  });

  test("who is a member takes out only their own supervisor", () => {
    const view = room(PERSON);

    expect(acts(view, AGENT).kick).toBe(true);
    expect(acts(view, ADMIN)).toEqual({ grants: [], admin: null, transfer: false, kick: false });
    expect(roomStanding(view).leaves).toBe(true);
  });

  test("takes up an offered ownership, and votes once in an open succession", () => {
    const open = { claims: [ADMIN], open: true, votes: {}, voters: [ADMIN] };

    expect(roomStanding(room(PERSON, { transfer: { to: PERSON } })).accepts).toBe(true);
    expect(roomStanding(room(ADMIN, { succession: open })).votes).toBe(true);
    expect(roomStanding(room(ADMIN, { succession: { ...open, votes: { [ADMIN]: PERSON } } })).votes).toBe(false);
    expect(roomStanding(room(PERSON, { succession: open })).votes).toBe(false);
    expect(roomCandidates(room(ADMIN)).map((one) => one.user)).toEqual([ADMIN, PERSON]);
  });

  test("who is no member is offered nothing", () => {
    const view = room("@9:server-a");

    expect(roomStanding(view)).toEqual({ owner: false, leaves: false, accepts: false, votes: false, settings: "none" });
    expect(acts(view, PERSON)).toEqual({ grants: [], admin: null, transfer: false, kick: false });
  });

  test("sends only the settings they changed", () => {
    const before = room(OWNER).settings;

    expect(settingsChange(before, { ...before, history_visible: false })).toEqual({ history_visible: false });
    expect(settingsChange(before, { ...before })).toEqual({});
  });
});
