import { DOCUMENT_PASSAGE_LIMIT, TALK_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

interface TalkBody {
  root?: unknown;
  path?: unknown;
  text?: unknown;
  heading?: unknown;
  passage?: unknown;
  translated?: unknown;
}

function optional(value: unknown, limit: number): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, limit) : null;
}

// One message of the talk about a document. The document is read here, so the message carries the version the reader was
// looking at and the file the agent can open; the passage and its heading come as they selected them. The words
// are written down at once and the chat agent's answer later, and every tab hears the talk move. Whoever writes the
// documents section talks, as the console's route scope judges (docs/documents-viewer.md, 「Asking about a passage」).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

  const body = await readBody<TalkBody>(event);
  const text = typeof body?.text === "string" ? body.text.trim() : "";

  if (text === "") {
    throw fail(400, wording("common.error.say_to_bmo_empty"));
  }

  if (text.length > TALK_LIMIT) {
    throw fail(400, wording("common.error.too_long", { n: TALK_LIMIT }));
  }

  const view = openDocument(body?.root, body?.path);

  await sayAboutDocument(
    { document: documentName(view.root, view.path), label: view.label, writer: view.writer, file: view.file, version: view.version },
    text,
    {
      heading: optional(body?.heading, 500),
      passage: optional(body?.passage, DOCUMENT_PASSAGE_LIMIT),
      version: view.version,
      translated: body?.translated === true
    }
  );

  return { ok: true };
});
