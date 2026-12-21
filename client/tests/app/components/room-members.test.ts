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
const sheet = await Bun.file(new URL("../../../apps/web/app/components/RoomMembersPanel.vue", import.meta.url)).text();
const answers = await Bun.file(new URL("../../../apps/web/app/components/RoomSupervisorAnswers.vue", import.meta.url)).text();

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
    const supervisor = { name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account" as const, voiceless: null };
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
    const supervisor = { name: "agent-c", label: "Agent C", named: false, byAccount: true, on: true, voice: "own-account" as const, voiceless: null };
    const bot: RoomMember = { person: 9_000_000_000_105, face: 9_000_000_000_105, name: "bot-c", status: null, account: null, inConsole: false, muted: null, supervisor };
    const handedIn: [string, string] = ["person:9000000000105", "/api/avatars/person/9000000000105?v=1"];
    const avatars: AvatarIndex = new Map([handedIn, ["agent:agent-c", "/api/agent-faces/agent-c?v=2"]]);
    const chip = { show: true, color: "success" as const, position: "bottom-right" as const, size: "md" as const };

    expect(await rendered(bot, avatars)).toContain('data-avatar="/api/agent-faces/agent-c?v=2"');
    expect(await rendered(bot, new Map([handedIn]))).toContain('data-avatar="A"');
    expect(await rendered(bot, avatars, { chip, line: null })).toContain('data-chip="success"');
  });
});

describe("the members tab", () => {
  test("reads the room's members each time the room information shows it", () => {
    expect(sheet).toContain("await $fetch<RoomMembersView>(`/api/rooms/${props.chatId}/members`)");
    expect(sheet).toContain("onMounted(() => void read());");
    // While the first read runs, one row's place stands, never more than the shortest list a read can land.
    expect(sheet).toContain(':rows="1"');
    expect(sheet).not.toMatch(/:rows="(?!1")/);
  });

  test("leads a marked row to that person's page only for a reader who may read the account section", () => {
    expect(sheet).toContain('v-if="member.account !== null && mayOpenPeople"');
    expect(sheet).toContain(':to="`/people/${member.account}`"');
    expect(sheet).toContain('props.administrator || mayRead(access.value, "account")');
  });

  test("offers the add to a reader who may let people in or call supervisors in, with no guide line beside it, leaving on their own row of a room one leaves, and taking out to a reader who may", () => {
    expect(sheet).not.toContain("members.label.messenger_room");
    expect(sheet).not.toContain("RoomSupervisorsSection");
    expect(sheet).toContain('v-if="loaded && addsSomething"');
    expect(sheet).toContain('entry.value.letIn || (entry.value.messenger && props.manages === true)');
    expect(sheet).toContain('<RoomLetInDialog\n      v-model:open="letInOpen"');
    expect(sheet).toContain(':messenger="entry.messenger"');
    expect(sheet).toContain(':can-call-in="props.manages === true"');
    expect(sheet).toContain('v-if="member.inConsole && member.account !== null && member.account === mine && entry.leaves && !props.federated"');
    expect(sheet).toContain('v-else-if="member.inConsole && member.account !== null && member.account !== mine && entry.takeOut"');
    expect(sheet).toContain("await $fetch(`/api/rooms/${props.chatId}/accounts/${account}`, { method: \"DELETE\" });");
  });

  test("stands a member's do-not-wake switch under their row for a reader the receiver would take a writing from, in a messenger's room as in one the console made, never on the reader's own row and nowhere else", () => {
    expect(sheet).toContain('v-else-if="member.supervisor === null && mayMute && member.muted !== null && !(member.account !== null && member.account === mine)"');
    expect(sheet).toContain(':model-value="member.muted === true"');
    expect(sheet).toContain('await $fetch<{ muted: boolean }>(at, { method: "PUT" })');
    expect(sheet).toContain('await $fetch(at, { method: "DELETE" });');
    // Each switch is named for the member whose word it stills, on the road of the number that member stands under.
    expect(sheet).toContain(":aria-label=\"$t('members.aria.no_wake', { name: member.name })\"");
    expect(sheet).toContain('`/api/rooms/${props.chatId}/${key.family}/${key.key}/mutes`');
  });

  test("stands each supervisor once, marked as one: its bot's own row where its bot is among the people, after the people otherwise, with the answering switch in place of the do-not-wake one for the owner who may change the room", () => {
    expect(sheet).toContain('<li v-for="supervisor in supervisors"');
    expect(sheet).toContain(":label=\"$t('members.label.supervisor')\"");
    expect(sheet).toContain('<RoomSupervisorAnswers\n          v-if="member.supervisor !== null && props.manages"');
    expect(sheet).toContain('<RoomSupervisorAnswers\n          v-if="props.manages"');
    expect(answers).toContain(":aria-label=\"$t('members.aria.answers', { name: props.supervisor.label })\"");
    expect(sheet).toContain("`/api/rooms/${props.chatId}/supervisors/${encodeURIComponent(supervisor.name)}/answering`");
    expect(sheet).toContain('v-if="loaded && members.length === 0 && supervisors.length === 0"');
  });

  test("says a refused read in its error band, with the refresh that reads again", () => {
    expect(sheet).toContain('<ReadFailure :failure="failure" :message="failed" :reading="pending" @retry="read()" />');
    expect(sheet).toContain('failureText(error, t("members.error.load_failed"))');
  });
});
