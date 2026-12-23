// A reader's own screens, as the tool host's stand-in serves them.

import { LAYER_VERSION } from "bmo-ui/shared/console-manifest";

// A reader's own screen (docs/web.md, 「A reader's own screens」): the personal-screens account's one, `weekly_notes`,
// whose screen session the agency's stand-in issues for that account alone and whose list, files and calls the tool
// host's stand-in answers on its app face under that session's token (bmo-pocket's `docs/api.md`, 「Personal
// screens」). The module is addressed by the digest of its index, as a placed version's is. Its tool answers the week's
// notes, and its `pc_switch` entry turns the PC the account's screens run on off and on, so a test meets the screen
// with the PC off once it has turned it off through the screen itself.
export let personalAccount: string | null = null;
let personalPc = true;
// Another account's own screen, its words in English alone, which a reader of another language reads by its reading.
export let namesAccount: string | null = null;

const PERSONAL_WORDS = Object.fromEntries(
  ["ko", "en", "ja", "zh-CN"].map((locale) => [locale, { "my-weekly-notes": { title: "Weekly notes", action: { load: "Load", off: "Turn the PC off" } } }])
);

const PERSONAL_MODULE = `import { defineComponent, h, ref } from "vue";
import { useI18n } from "vue-i18n";
import UButton from "@nuxt/ui/components/Button.vue";
import { relayCall } from "bmo-ui/app/domain/relay";

const Notes = defineComponent({
  setup() {
    const { t } = useI18n();
    const said = ref("");
    const call = (entry, body) => relayCall("my-weekly-notes", "/tools/" + entry, { method: "POST", body });
    const load = async () => {
      const answered = await call("weekly_notes", { week: "47" });
      said.value = answered.result.content[0].text;
    };
    const off = async () => {
      await call("pc_switch", { on: false });
      said.value = "off";
    };

    return () => h("div", { "data-personal-screen": "my-weekly-notes", class: "flex flex-col items-start gap-3 p-4" }, [
      h(UButton, { label: t("my-weekly-notes.action.load"), "data-personal-load": "", onClick: load }),
      h(UButton, { label: t("my-weekly-notes.action.off"), "data-personal-off": "", color: "neutral", variant: "subtle", onClick: off }),
      h("p", { "data-personal-said": "" }, said.value)
    ]);
  }
});

export default { routes: [{ path: "/my/weekly-notes", name: "my-weekly-notes", component: Notes, meta: { consoleTitleBar: true } }] };
`;

const sha256 = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
const PERSONAL_INDEX = JSON.stringify({ "module.js": sha256(PERSONAL_MODULE) });
const PERSONAL_DIGEST = sha256(PERSONAL_INDEX);

// The tool host's app face as its stand-in answers it, or null for a path it does not serve.
export async function personalFace(path: string, request: Request): Promise<Response | null> {
  if (!path.startsWith("/screens")) return null;

  if (namesAccount !== null && request.headers.get("authorization") === `Bearer screen-${namesAccount}`) {
    if (path !== "/screens") return Response.json({ code: "not-found", error: "no such screen" }, { status: 404 });

    const item = {
      tool: "ticket_board",
      version: "1763900000000-c3d4e5",
      name: "my-ticket-board",
      screenPath: "/my/ticket-board",
      title: "my-ticket-board.title",
      icon: "i-material-symbols-apps",
      layer: LAYER_VERSION,
      words: { en: { "my-ticket-board": { title: "Ticket board" } } },
      digest: PERSONAL_DIGEST,
      module: `/screens/ticket_board/${PERSONAL_DIGEST}/module.js`,
      stylesheet: null
    };

    return Response.json({ items: [item], reached: true });
  }

  if (personalAccount === null || request.headers.get("authorization") !== `Bearer screen-${personalAccount}`) {
    return Response.json({ code: "unauthorized", error: "no session" }, { status: 401 });
  }

  if (path === "/screens") {
    const item = {
      tool: "weekly_notes",
      version: "1763900000000-b2c3d4",
      name: "my-weekly-notes",
      screenPath: "/my/weekly-notes",
      title: "my-weekly-notes.title",
      icon: "i-material-symbols-sticky-note-2-outline",
      layer: LAYER_VERSION,
      words: PERSONAL_WORDS,
      digest: PERSONAL_DIGEST,
      module: `/screens/weekly_notes/${PERSONAL_DIGEST}/module.js`,
      stylesheet: null
    };

    return Response.json({ items: [item], reached: personalPc });
  }

  if (path === `/screens/weekly_notes/${PERSONAL_DIGEST}/module.js`) {
    if (!personalPc) return Response.json({ code: "runner-unreached", error: "the PC does not answer" }, { status: 502 });

    return new Response(PERSONAL_MODULE, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, max-age=31536000, immutable" } });
  }

  if (path === "/screens/weekly_notes/calls" && request.method === "POST") {
    const asked = (await request.json()) as { name: string; input: { week?: string; on?: boolean } };
    const answer = (text: string) => Response.json({ namespace: "my", name: asked.name, result: { content: [{ type: "text", text }], isError: false }, spentMs: 1 });

    if (asked.name === "weekly_notes") return answer(`notes of week ${asked.input.week ?? "now"}`);

    if (asked.name === "pc_switch") {
      personalPc = asked.input.on === true;

      return answer(personalPc ? "on" : "off");
    }
  }

  return Response.json({ code: "not-found", error: "no such screen" }, { status: 404 });
}
