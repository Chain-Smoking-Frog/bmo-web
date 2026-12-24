import { describe, expect, test } from "bun:test";
import { computed, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";

import { wording } from "../../../apps/web/shared/wording";
import "../../support/render-page";

import type { Component } from "vue";
import type { AvatarIndex } from "../../../apps/web/app/domain/avatars";
import type { MemberPresence } from "../../../apps/web/app/domain/presence";
import type { RoomMember } from "../../../apps/web/shared/types";

// A room's members as a person reads them (docs/web.md, the room screen's members entry): each row their face, name
// and the status line where one was read, the console user's mark on a member known as an account and nothing on one
// who is not. The row is rendered as the server renders it, with the library's avatar and badge stood in for; where
// the tab reads and what a marked row leads to is read off the files that ship.

Object.assign(globalThis, { computed });

const Line = ((await import(new URL("../../../apps/web/app/components/RoomMemberLine.vue", import.meta.url).pathname)) as { default: Component }).default;

// The avatar the member line's face is drawn in. The line hands its face to the one profile-photo component, so the
// picture or letter the line computes stands under that component here as the avatar it hands the same face.
const UAvatar = defineComponent({
  props: { alt: { type: String, default: "" }, text: { type: String, default: "" }, src: { type: String, default: "" } },
  setup(props) {
    return () => h("span", { "data-avatar": props.src !== "" ? props.src : props.text });
  }
});
const ProfilePhoto = defineComponent({
  props: { face: { type: Object, required: true }, name: { type: String, default: "" } },
  setup(props) {
    const face = props.face as { src?: string; text?: string; chip?: { color: string } };

    return () => h(UAvatar, { src: face.src ?? "", text: face.text ?? "", "data-chip": face.chip?.color });
  }
});
const UBadge = defineComponent({
  props: { label: { type: String, required: true } },
  setup(props) {
    return () => h("span", { "data-badge": "" }, props.label);
  }
});

async function rendered(member: RoomMember, avatars: AvatarIndex = new Map(), presence?: MemberPresence): Promise<string> {
  const app = createSSRApp({ render: () => h(Line, { member, avatars, presence }) });

  app.component("UAvatar", UAvatar);
  app.component("ProfilePhoto", ProfilePhoto);
  app.component("UBadge", UBadge);
  app.config.globalProperties.$t = (key: string) => wording(key);

  return await renderToString(app);
}

describe("a member of a room", () => {
  test("says their presence under their name where it is shown, and nothing where it is not", async () => {
    const member: RoomMember = { person: 9_000_000_000_103, face: 9_000_000_000_103, name: "member-c", status: "status-c", account: null, inConsole: false, muted: null, supervisor: null };
    const shown = await rendered(member, new Map(), { chip: { show: true, color: "success", position: "bottom-right", size: "md" }, line: "presence-line" });

    expect(shown).toMatch(/<span[^>]*data-member-presence[^>]*>presence-line<\/span>/);
    expect(shown.indexOf("presence-line")).toBeLessThan(shown.indexOf("status-c"));
    expect(await rendered(member, new Map(), { chip: { show: false, color: "success", position: "bottom-right", size: "md" }, line: null })).not.toContain("data-member-presence");
  });

  test("known as an account carries the console user's mark under their name and status line", async () => {
    const html = await rendered({ person: 9_000_000_000_101, face: 9_000_000_000_101, name: "member-a", status: "status-a", account: "7", inConsole: false, muted: null, supervisor: null });

    expect(html).toContain("member-a");
    expect(html).toContain("status-a");
    expect(html).toMatch(new RegExp(`<span data-badge[^>]*>${wording("members.label.console_user")}</span>`));
  });

  test("who is a supervisor's bot carries the supervisor mark, before the console user's mark where it has both", async () => {
    const supervisor = { name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account" as const, voiceless: null, ownSession: false, mayOwnSession: false };
    const html = await rendered({ person: 9_000_000_000_105, face: 9_000_000_000_105, name: "bot-c", status: null, account: "8", inConsole: false, muted: null, supervisor });
    const marks = [...html.matchAll(/<span data-badge[^>]*>([^<]*)<\/span>/g)].map((mark) => mark[1]);

    expect(marks).toEqual([wording("members.label.supervisor"), wording("members.label.console_user")]);
    expect(await rendered({ person: 9_000_000_000_105, face: 9_000_000_000_105, name: "bot-c", status: null, account: null, inConsole: false, muted: null, supervisor })).toContain("data-member-supervisor");
  });

  test("the platform does not know stands as a member alone, with no mark and no status line it was not given", async () => {
    const html = await rendered({ person: 9_000_000_000_102, face: 9_000_000_000_102, name: "member-b", status: null, account: null, inConsole: false, muted: null, supervisor: null });

    expect(html).toContain("member-b");
    expect(html).not.toContain("data-badge");
    expect(html).not.toContain("data-member-status");
  });

  test("wears the picture the receiver keeps for their number, and their letter where it keeps none", async () => {
    const avatars: AvatarIndex = new Map([["person:9000000000103", "/api/avatars/person/9000000000103?v=1"]]);

    expect(await rendered({ person: 9_000_000_000_103, face: 9_000_000_000_103, name: "member-c", status: null, account: null, inConsole: false, muted: null, supervisor: null }, avatars)).toContain('data-avatar="/api/avatars/person/9000000000103?v=1"');
    expect(await rendered({ person: 9_000_000_000_104, face: 9_000_000_000_104, name: "member-d", status: null, account: null, inConsole: false, muted: null, supervisor: null }, avatars)).toContain('data-avatar="M"');
  });

  test("let in as an account with no number of their own wears the picture kept under the number their face is looked up by, and their letter where none is kept", async () => {
    const avatars: AvatarIndex = new Map([["person:9000000000106", "/api/avatars/person/9000000000106?v=1"]]);
    const account: RoomMember = { person: null, face: 9_000_000_000_106, name: "member-e", status: null, account: "7", inConsole: true, muted: null, supervisor: null };

    expect(await rendered(account, avatars)).toContain('data-avatar="/api/avatars/person/9000000000106?v=1"');
    expect(await rendered(account, new Map())).toContain('data-avatar="M"');
  });

  test("who is a supervisor's bot wears its supervisor's face or the letter of its label, never the picture under its number, with its presence on it", async () => {
    const supervisor = { name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account" as const, voiceless: null, ownSession: false, mayOwnSession: false };
    const bot: RoomMember = { person: 9_000_000_000_105, face: 9_000_000_000_105, name: "bot-c", status: null, account: null, inConsole: false, muted: null, supervisor };
    const handedIn: [string, string] = ["person:9000000000105", "/api/avatars/person/9000000000105?v=1"];
    const avatars: AvatarIndex = new Map([handedIn, ["agent:agent-c", "/api/agent-faces/agent-c?v=2"]]);
    const chip = { show: true, color: "success" as const, position: "bottom-right" as const, size: "md" as const };

    expect(await rendered(bot, avatars)).toContain('data-avatar="/api/agent-faces/agent-c?v=2"');
    expect(await rendered(bot, new Map([handedIn]))).toContain('data-avatar="A"');
    expect(await rendered(bot, avatars, { chip, line: null })).toContain('data-chip="success"');
  });
});
