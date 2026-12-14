import { agentKey, avatarFor, avatarKey, pictureMark, useAvatars } from "./avatars";
import { chatAgent } from "#shared/agent-names";
import { chatIdOf } from "./agents";
import { useLiveRefresh } from "./events";
import { agentAvatar } from "./room";
import { appUrl } from "./urls";

import type { AgentMeta } from "./agents";
import type { AvatarIndex } from "./avatars";
import type { AgentFace, RoomSummary } from "#shared/types";
import type { AvatarProps } from "@nuxt/ui";
import type { ComputedRef } from "vue";

// What an agent stands as wherever it stands (docs/web.md, 「Profile photos」): every chat agent its face, decided
// here and nowhere else, so the chat agents — who are equal — are drawn alike on every screen; a role and a repository
// their branch's mark.

/** What an agent's mark is drawn from. */
export type AgentMarkSubject = Pick<AgentMeta, "name" | "label" | "chatId" | "group" | "icon">;

/** The address of the picture set for each chat agent, by its name; none where none is set. */
export type AgentFaces = ReadonlyMap<string, string | null>;

export function agentFacesOf(faces: readonly AgentFace[], toUrl: (path: string) => string): AgentFaces {
  return new Map(faces.map((face) => [face.name, face.picture === null ? null : toUrl(face.picture)]));
}

/** Whether an agent is an account's own BMO, `u<user>`, whose picture is its person's BMO profile's alone and set
 * there, never on the agent's own page (docs/web.md, 「Profile photos」). */
export function profiledBmo(name: string): boolean {
  return /^u\d+$/.test(name);
}

/** Whether an agent stands as a face: every supervisor alike. */
export function wearsFace(agent: Pick<AgentMeta, "group">): boolean {
  return agent.group === "supervisor";
}


/**
 * An agent's picture wherever a screen names it (docs/web.md, 「Profile photos」): the picture set for it in the console,
 * which the server answers by the agent's name and nothing else — the agent's own face, whichever row of the catalogue
 * it stands in, a session registered for one room among them. Where none is set it stands as its label's letter; no
 * room's picture and no person's stands in for it.
 */
export function agentPicture(agent: Pick<AgentMeta, "name" | "label">, faces: AgentFaces): AvatarProps {
  // A session the chat agent keeps for one room is that agent serving it, and wears the agent's own face.
  const session = chatIdOf(agent.name);
  const name = session !== null || agent.name === chatAgent().name ? chatAgent().name : agent.name;
  const picture = faces.get(name) ?? null;

  return picture === null ? avatarFor(new Map(), "person", null, agent.label) : pictureMark(picture, agent.label);
}

/** The face each agent wears on this screen, or none where it stands as its group's mark. */
export function useAgentFace(): ComputedRef<(agent: Pick<AgentMeta, "name" | "label" | "chatId" | "group">) => AvatarProps | undefined> {
  const faces = useAgentFaces();

  return computed(() => (agent) => (wearsFace(agent) ? agentPicture(agent, faces.value) : undefined));
}

/** The pictures set for the chat agents the reader sees, by name, read again as the pictures change. */
export function useAgentFaces(): ComputedRef<AgentFaces> {
  const { data, refresh } = useFetch<AgentFace[]>("/api/agent-faces", { key: "agent-faces", lazy: true, server: false, default: () => [] });

  useLiveRefresh(() => { void refresh({ dedupe: "defer" }); }, { on: ["avatars-updated"], everyMs: 60_000 });

  return computed(() => agentFacesOf(data.value ?? [], appUrl));
}

/**
 * The avatar index with every chat agent's face laid in under its name beside the rooms and people: the picture set
 * for it in the console.
 */
export function withAgentFaces(avatars: AvatarIndex, faces: AgentFaces): AvatarIndex {
  const index = new Map(avatars);

  for (const [name, picture] of faces) {
    if (picture !== null) index.set(agentKey(name), picture);
  }

  return index;
}

/** The screen's avatar index, every chat agent's face laid in under its name. */
export function useAgentAvatars(): ComputedRef<AvatarIndex> {
  const avatars = useAvatars();
  const faces = useAgentFaces();

  return computed(() => withAgentFaces(avatars.value, faces.value));
}

/**
 * What a room wears wherever it is drawn (docs/web.md, 「An agent's private room stands as its agent」): an agent's
 * private room the picture set for it in the console, which the server answers for such a room alone, else the face its
 * agent wears, under the index's agent faces, and its name's letter on the agent's own colour where the agent has none;
 * any other room its own picture. Such a room's letter stands on `hue` where one is given, else on its number's.
 */
export function roomFace(avatars: AvatarIndex, room: Pick<RoomSummary, "chatId" | "title" | "agent">, hue?: number): AvatarProps {
  if (room.agent === null) return avatarFor(avatars, "room", room.chatId, room.title, hue);

  const set = avatars.get(avatarKey("room", room.chatId));

  return set === undefined ? agentAvatar(avatars, room.agent, room.title) : pictureMark(set, room.title);
}
