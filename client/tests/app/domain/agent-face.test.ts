import { describe, expect, test } from "bun:test";

import { agentFacesOf, agentPicture, profiledBmo, roomFace, wearsFace, withAgentFaces } from "../../../apps/web/app/domain/agent-face";
import { avatarIndex, hueNamed } from "../../../apps/web/app/domain/avatars";

// Every chat agent stands as its own face, decided in one place (docs/web.md, 「Profile photos」): the picture set for it
// in the console, answered by the agent's name, and where none is set its label's letter; never a room's picture, a
// person's picture nor a mark of its own. An agent's private room wears the picture set for it in the
// console, else its agent's face, and every other agent its group's mark.

const avatars = avatarIndex(
  [
    { kind: "person", id: 501, url: "/api/avatars/person/501?v=1" },
    { kind: "room", id: -900, url: "/api/avatars/room/-900?v=1" },
    { kind: "room", id: -800, url: "/api/avatars/room/-800?v=1" }
  ],
  (path) => path
);

const SET = "/api/agent-faces/agent-a?v=1";
const same = (path: string): string => path;

describe("an agent's face", () => {
  test("is the picture set for it, by its name", () => {
    expect(agentPicture({ name: "agent-a", label: "Agent A" }, agentFacesOf([{ name: "agent-a", picture: SET, numbered: true }], same)).src).toBe(SET);
  });

  test("is its label's letter where none is set, never a room's or a person's picture", () => {
    const face = agentPicture({ name: "agent-b", label: "Agent B" }, agentFacesOf([{ name: "agent-b", picture: null, numbered: true }], same));

    expect(face.src).toBeUndefined();
    expect(face.text).toBe("A");
  });

  test("is its label's letter where the agent is not answered at all, never a mark of its own", () => {
    const face = agentPicture({ name: "agent-c", label: "Agent C" }, agentFacesOf([], same));

    expect(face.src).toBeUndefined();
    expect(face.icon).toBeUndefined();
    expect(face.text).toBe("A");
  });

  test("is the agent's own, never a room's: a session registered for a room wears the agent's face", () => {
    const face = agentPicture({ name: "chat-800", label: "room -800" }, agentFacesOf([], same));

    expect(face.src).not.toBe("/api/avatars/room/-800?v=1");
  });

  test("is worn by the supervisors alone", () => {
    expect(wearsFace({ group: "supervisor" })).toBe(true);
    expect(wearsFace({ group: "role" })).toBe(false);
    expect(wearsFace({ group: "repository" })).toBe(false);
  });
});

describe("a room's face", () => {
  const faces = withAgentFaces(avatars, agentFacesOf([{ name: "agent-a", picture: SET, numbered: true }], same));

  test("is its agent's face in an agent's private room that the console set no picture for", () => {
    expect(roomFace(faces, { chatId: -700, title: "Dear", agent: "agent-a" }).src).toBe(SET);
  });

  test("is the picture set for an agent's private room in the console, ahead of its agent's face", () => {
    expect(roomFace(faces, { chatId: -900, title: "Dear", agent: "agent-a" }).src).toBe("/api/avatars/room/-900?v=1");
    expect(roomFace(faces, { chatId: -900, title: "Dear", agent: "agent-z" }).src).toBe("/api/avatars/room/-900?v=1");
  });

  test("is the letter of the agent's own name where the agent has no picture", () => {
    const face = roomFace(faces, { chatId: -700, title: "Dear", agent: "agent-z" });

    expect(face.src).toBeUndefined();
    expect(face.text).toBe("D");
  });

  test("is the room's own picture in any other room", () => {
    expect(roomFace(faces, { chatId: -900, title: "Room A", agent: null }).src).toBe("/api/avatars/room/-900?v=1");
  });

  test("stands its letter on a named hue ahead of its number's, a word naming no tone left aside", () => {
    const room = { chatId: 42, title: "Room B", agent: null };

    expect(roomFace(faces, room, hueNamed("teal")).class).toBe("bg-teal-700 text-white");
    expect(roomFace(faces, room, hueNamed("blue")).class).toBe("bg-amber-700 text-white");
  });
});

describe("an account's own BMO", () => {
  test("is the agent named u and the account's number alone, whose picture is never set on its own page", () => {
    expect(profiledBmo("u7")).toBe(true);
    expect(profiledBmo("u7-claude-01")).toBe(false);
    expect(profiledBmo("agent-a")).toBe(false);
  });
});
