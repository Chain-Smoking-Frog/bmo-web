import { agentKey, avatarFor, useAvatars } from "./avatars";
import { chatAgent } from "#shared/agent-names";
import { chatIdOf } from "./agents";
import { agentAvatar } from "./room";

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

/** The person number each chat agent's own words stand under, by its name. */
export type AgentFaces = ReadonlyMap<string, Pick<AgentFace, "personId">>;

export function agentFacesOf(faces: readonly AgentFace[]): AgentFaces {
  return new Map(faces.map((face) => [face.name, { personId: face.personId }]));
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
 * which the index holds under the person number its words stand under and nothing else under it — the agent's own
 * face, whichever row of the catalogue it stands in, a session registered for one room among them. Where none is set
 * it stands as its label's letter on its identity's colour; no room's picture stands in for it.
 */
export function agentPicture(agent: Pick<AgentMeta, "name" | "label" | "chatId">, avatars: AvatarIndex, faces: AgentFaces): AvatarProps {
  // A session the chat agent keeps for one room is that agent serving it, and wears the agent's own face.
  const session = chatIdOf(agent.name);
  const name = session !== null || agent.name === chatAgent().name ? chatAgent().name : agent.name;
  const face = faces.get(name);

  return avatarFor(avatars, "person", face?.personId ?? null, agent.label);
}

/** The face each agent wears on this screen, or none where it stands as its group's mark. */
export function useAgentFace(): ComputedRef<(agent: Pick<AgentMeta, "name" | "label" | "chatId" | "group">) => AvatarProps | undefined> {
  const avatars = useAvatars();
  const { data } = useFetch<AgentFace[]>("/api/agent-faces", { key: "agent-faces", lazy: true, server: false, default: () => [] });
  const faces = computed(() => agentFacesOf(data.value ?? []));

  return computed(() => (agent) => (wearsFace(agent) ? agentPicture(agent, avatars.value, faces.value) : undefined));
}

/**
 * The avatar index with every chat agent's face laid in under its name beside the rooms and people: the picture set
 * for it in the console.
 */
export function withAgentFaces(avatars: AvatarIndex, faces: AgentFaces): AvatarIndex {
  const index = new Map(avatars);

  for (const name of faces.keys()) {
    const src = agentPicture({ name, label: name, chatId: null }, avatars, faces).src;

    if (typeof src === "string") index.set(agentKey(name), src);
  }

  return index;
}

/** The screen's avatar index, every chat agent's face laid in under its name. */
export function useAgentAvatars(): ComputedRef<AvatarIndex> {
  const avatars = useAvatars();
  const { data } = useFetch<AgentFace[]>("/api/agent-faces", { key: "agent-faces", lazy: true, server: false, default: () => [] });

  return computed(() => withAgentFaces(avatars.value, agentFacesOf(data.value ?? [])));
}

/**
 * What a room wears wherever it is drawn (docs/web.md, 「An agent's private room stands as its agent」): an agent's
 * private room the face its agent wears, under the index's agent faces, and its name's letter on the agent's own
 * colour where the agent has none; any other room its own picture.
 */
export function roomFace(avatars: AvatarIndex, room: Pick<RoomSummary, "chatId" | "title" | "agent">): AvatarProps {
  return room.agent === null ? avatarFor(avatars, "room", room.chatId, room.title) : agentAvatar(avatars, room.agent, room.title);
}
