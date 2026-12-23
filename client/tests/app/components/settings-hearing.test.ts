import { describe, expect, test } from "bun:test";

// The settings dialog's hearing section, the administrator's (docs/web.md, 「Settings」, the hearing section): each
// misheard word with what was said instead and how many hearings its row corrected, a row deleted once asked, and a
// row added through a form. Read from the files that ship.

const read = async (path: string) => await Bun.file(new URL(`../../../apps/web/${path}`, import.meta.url)).text();

const section = await read("app/components/SettingsHearing.vue");
const sections = await read("app/domain/settings-dialog.ts");
const types = await read("shared/room-shapes.ts");
const routes = await Promise.all(["get", "put", "delete"].map((method) => read(`server/api/hearing-corrections.${method}.ts`)));

const between = (from: string, to: string) => section.slice(section.indexOf(from), section.indexOf(to, section.indexOf(from)));

describe("the hearing corrections' list", () => {
  const row = between("<SettingsList", "</SettingsList>");

  test("shows each misheard word, then what was said, then how many hearings the row corrected", () => {
    expect(row).toContain(':rows="rows"');
    expect(row.indexOf("{{ row.heard }}")).toBeGreaterThan(-1);
    expect(row.indexOf("{{ row.heard }}")).toBeLessThan(row.indexOf("i-material-symbols-arrow-forward"));
    expect(row.indexOf("i-material-symbols-arrow-forward")).toBeLessThan(row.indexOf("{{ row.meant }}"));
    expect(row.indexOf("{{ row.meant }}")).toBeLessThan(row.indexOf('$t("hearing.label.hits", { count: row.hitCount.toLocaleString(locale) })'));
  });

  test("is read as the section opens, and says so where it holds no row", () => {
    expect(section).toContain('rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections");');
    expect(section).toContain("onMounted(() => void read());");
    expect(section).toContain('<EmptyState v-if="rows.length === 0"');
  });
});

describe("deleting a hearing correction", () => {
  const remove = between("async function remove(", "onMounted(");

  test("asks before it sends, naming the row, and takes the rows left", () => {
    expect(remove.indexOf("if (!(await confirm(asked))) return;")).toBeGreaterThan(-1);
    expect(remove.indexOf("await confirm(asked)")).toBeLessThan(remove.indexOf('method: "DELETE"'));
    expect(remove).toContain("item: `${row.heard} → ${row.meant}`");
    expect(remove).toContain('rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections", { method: "DELETE", query: { heard: row.heard } });');
  });

  test("stands on each row, held while a delete is under way", () => {
    const row = between("<SettingsList", "</SettingsList>");

    expect(row).toContain("data-hearing-delete");
    expect(row).toContain('@click="void remove(row)"');
    expect(row).toContain(':disabled="dropping !== \'\'"');
  });
});

describe("adding a hearing correction", () => {
  test("takes both sides, as long as the engine keeps them", () => {
    expect(section).toContain("const MOST = 64;");
    expect(section).toContain('<UInput v-model="form.heard" class="w-full" :maxlength="MOST"');
    expect(section).toContain('<UInput v-model="form.meant" class="w-full" :maxlength="MOST"');
  });

  test("sends nothing with a side empty or the two the same", () => {
    expect(section).toContain("const ready = computed(() => words(form.heard) !== \"\" && words(form.meant) !== \"\" && !same.value);");
    expect(section).toContain("same ? $t('hearing.error.same') : undefined");
    expect(section).toContain(':disabled="busy || !ready"');
    expect(section).toContain("if (!ready.value || busy.value) return;");
  });

  test("writes the row and takes the rows the console answers", () => {
    expect(section).toContain('@click="add"');
    expect(section).toContain('@submit="void submit()"');
    expect(section).toContain('rows.value = await $fetch<HearingCorrection[]>("/api/hearing-corrections", { method: "PUT", body: { heard: words(form.heard), meant: words(form.meant) } });');
  });
});

describe("the hearing section", () => {
  test("is the administrator's, on the screen and on every route", () => {
    expect(sections).toMatch(/key: "hearing",[^}]*administrator: true, user: false,[^}]*SettingsHearing\.vue/);

    for (const route of routes) expect(route).toContain("await requireAdministrator(event);");
  });

  test("holds a row in the console's own shape", () => {
    expect(types).toContain("export interface HearingCorrection {\n  heard: string;\n  meant: string;\n  hitCount: number;\n}");
  });
});
