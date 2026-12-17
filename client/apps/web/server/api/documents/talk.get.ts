import type { DocumentTalk } from "#shared/types";

// The talk one document carries, oldest first, and where the chat agent stands on it: whether it is answering the
// last words now, and why they came back with nothing where they did. Whoever reads the
// documents section reads it, as the console's route scope judges (docs/documents-viewer.md, 「Asking about a passage」).
export default defineEventHandler(async (event): Promise<DocumentTalk> => {
  await requireUserSession(event);

  const asked = getQuery(event);
  const named = requireDocument(asked.root, asked.path);
  const document = documentName(named.root.key, named.path);

  return { messages: await readDocumentTalk(document), ...talkState(document) };
});
