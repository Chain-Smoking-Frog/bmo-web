import { afterEach, describe, expect, spyOn, test } from "bun:test";

import { downloadJson } from "../../../apps/web/app/domain/download";

const held = Object.getOwnPropertyDescriptor(globalThis, "document");

afterEach(() => {
  if (held === undefined) Reflect.deleteProperty(globalThis, "document");
  else Object.defineProperty(globalThis, "document", held);
});

describe("a JSON download", () => {
  test("saves the value indented under a file name with no path in it, and lets the address go", async () => {
    const link = { href: "", download: "", pressed: 0, click: () => (link.pressed += 1) };
    const blobs: Blob[] = [];
    const created = spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);

      return "blob:made";
    });
    const revoked = spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => link } });

    try {
      downloadJson("a/b\\c.json", { one: 1 });

      expect(link).toMatchObject({ href: "blob:made", download: "a-b-c.json", pressed: 1 });
      expect(blobs[0]!.type).toStartWith("application/json");
      expect(await blobs[0]!.text()).toBe('{\n  "one": 1\n}\n');
      expect(revoked).toHaveBeenCalledWith("blob:made");
    } finally {
      created.mockRestore();
      revoked.mockRestore();
    }
  });
});
