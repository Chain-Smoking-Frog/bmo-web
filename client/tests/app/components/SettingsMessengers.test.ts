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

// A person's account is read on their one own node, so only a reader who reaches several chooses it (docs/web.md,
// 「Settings」, the messengers section).
describe("the messenger dialog's node", () => {
  const node = component.slice(component.indexOf("<template v-if=\"draft.mode === 'node'\">"), component.indexOf("data-messenger-no-node"));

  test("offers the choice only to a reader who reaches several, names the one node of a reader who reaches one", () => {
    expect(node).toContain('<UFormField v-if="nodes.length > 1"');
    expect(node).toContain('v-else-if="nodes.length === 1"');
    expect(node).toContain('$t("messengers.message.node_only", { node: draft.node })');
  });

  test("takes the one node a reader reaches, whatever the account named", () => {
    const starting = component.slice(component.indexOf("function startingNode("), component.indexOf("function open("));

    expect(starting.indexOf("others.length === 0) return only.node")).toBeGreaterThan(-1);
    expect(starting.indexOf("others.length === 0")).toBeLessThan(starting.indexOf("account?.node"));
  });
});
