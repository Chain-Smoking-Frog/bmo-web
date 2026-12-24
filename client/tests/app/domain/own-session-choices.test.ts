import { describe, expect, test } from "bun:test";

import { nextTick, ref } from "vue";

import { useOwnSessionChoices } from "../../../apps/web/app/domain/own-session-choices";

// What a dialog sends and asks about when it closes: only the choices that differ from where each started.
describe("the own-session choices of a dialog", () => {
  test("hold a switch turned away from its start, and nothing once it is turned back", () => {
    const choices = useOwnSessionChoices(() => ["agent-a"], () => true);

    choices.set("agent-a", false);
    expect([choices.of("agent-a"), choices.changed.value]).toEqual([false, { "agent-a": false }]);

    choices.set("agent-a", true);
    expect([choices.of("agent-a"), choices.changed.value]).toEqual([true, {}]);
  });

  test("let a supervisor's choice go with the supervisor", async () => {
    const names = ref(["agent-a", "agent-b"]);
    const choices = useOwnSessionChoices(() => names.value, () => false);

    choices.set("agent-a", true);
    choices.set("agent-b", true);
    names.value = ["agent-b"];
    await nextTick();

    expect(choices.changed.value).toEqual({ "agent-b": true });
  });
});
