import { describe, expect, test } from "bun:test";

// What the messenger dialog does with a credential the reader supplies themselves (docs/web.md, 「Settings」, the
// messengers section): it is masked, named by the pack's word for the field, and explained in the service's own
// sentence where the pack holds one. Read from the file that ships, since the sentence a service's account is opened
// by and the rule that masks it are what a later change must not quietly drop. That every key named here stands in
// each language pack is the wording check's, not this one's.

const component = await Bun.file(new URL("../../../apps/web/app/components/SettingsMessengers.vue", import.meta.url)).text();

describe("the messenger dialog's credential", () => {
  test("masks a field naming a token as it masks a password, and asks it retyped", () => {
    const held = component.slice(component.indexOf("function held("), component.indexOf("type Said"));

    expect(held).toContain('field.includes("password")');
    expect(held).toContain('field.includes("token")');

    const asked = component.slice(component.indexOf("v-for=\"field in editingItem.signIn.fields\""), component.indexOf("</UFormField>", component.indexOf("data-messenger-sign-in")));

    expect(asked).toContain(":type=\"held(field) ? 'password' : 'text'\"");
    expect(asked).toContain(":autocomplete=\"held(field) ? 'new-password' : 'off'\"");
  });

  test("names the field by the pack's word for a token", () => {
    const table = component.slice(component.indexOf("const FIELD_WORDS"), component.indexOf("function held("));

    expect(table).toContain('token: "messengers.label.field_token"');
  });

  test("puts a service's own sentences before the general ones, each named whole", () => {
    const general = component.slice(component.indexOf("const GENERAL"), component.indexOf("const SERVICE_WORDS"));
    const table = component.slice(component.indexOf("const SERVICE_WORDS"), component.indexOf("function said("));

    expect(general).toContain('ask: "messengers.message.sign_in_ask"');
    expect(general).toContain('kept: "messengers.message.sign_in_kept"');
    expect(general).toContain('needs: "messengers.message.node_needs"');

    // A key built out of pieces would be one the pack cannot be read to hold, so each stands whole.
    expect(table).not.toContain("${");

    for (const key of ["discord_ask", "discord_kept", "discord_needs"]) {
      expect(table).toContain(`messengers.message.${key}`);
    }
  });

  test("says what a node account needs standing there, and asks the credential under any way but none", () => {
    const node = component.slice(component.indexOf("<template v-if=\"draft.mode === 'node'\">"), component.indexOf("</template>", component.indexOf('draft.mode === "node"')));

    expect(node).toContain('{{ said("needs") }}');

    const asked = component.slice(component.indexOf("<template v-if=\"draft.mode !== 'none' && editingItem?.signIn\">"), component.indexOf("</template>", component.indexOf("data-messenger-sign-in-note")));

    expect(asked).toContain('said(editingItem.signIn.kept ? "kept" : "ask")');
  });
});

// A node is offered by its label, chosen only where there is a choice, and a node an account names that the reader no
// longer reaches is kept and marked so rather than replaced (docs/web.md, 「Settings」, the messengers section).
describe("the messenger dialog's node", () => {
  const node = component.slice(component.indexOf("<template v-if=\"draft.mode === 'node'\">"), component.indexOf("data-messenger-no-node"));

  test("offers the choice only where there is one, names the one node of a reader who reaches one by its label", () => {
    expect(node).toContain('<UFormField v-if="nodeChoices.length > 1"');
    expect(node).toContain('v-else-if="nodes?.length === 1"');
    expect(node).toContain('$t("messengers.message.node_only", { node: labelOf(draft.node) })');
  });

  test("says a node the account names is no longer reached, and that nodes could not be read, apart", () => {
    expect(node).toContain("messengers.message.nodes_unread");
    expect(node).toContain("messengers.message.node_gone");
    expect(component).toContain('t("messengers.label.node_gone", { node: goneNode.value })');
    expect(component).toContain("nodes.value === null) return null");
  });

  test("starts on the node the account names, reached or not, before the node the service starts on", () => {
    const starting = component.slice(component.indexOf("function startingNode("), component.indexOf("function open("));

    expect(starting).not.toContain("others.length === 0");
    expect(starting).not.toContain("one.default");
    expect(starting.indexOf("account?.node")).toBeGreaterThan(-1);
    expect(starting.indexOf("account?.node")).toBeLessThan(starting.indexOf("startsOn"));
  });
});
