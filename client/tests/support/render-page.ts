import { plugin } from "bun";
import { compileScript, compileTemplate, parse } from "vue/compiler-sfc";

// A console component loaded under `bun test` as the server builds it: a test that imports this module compiles
// each single-file component it then loads with Vue's own compiler. A component's `~/` and `#shared/` imports
// resolve through the app's own tsconfig, as every other import from the app's files does.

plugin({
  name: "console single-file components",
  setup(build) {
    build.onLoad({ filter: /\.vue$/ }, async (args) => {
      const source = await Bun.file(args.path).text();
      const { descriptor, errors } = parse(source, { filename: args.path });

      if (errors.length > 0) throw errors[0];

      const id = Bun.hash(args.path).toString(16);

      if (descriptor.script === null && descriptor.scriptSetup === null) {
        const template = compileTemplate({ source: descriptor.template!.content, filename: args.path, id });

        return { contents: `${template.code}\nexport default { render };`, loader: "ts" };
      }

      const script = compileScript(descriptor, { id, inlineTemplate: true });

      return { contents: script.content, loader: "ts" };
    });
  }
});
