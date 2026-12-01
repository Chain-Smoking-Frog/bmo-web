//! The document wording files bmo-artifact reads (docs/language-pack.md, 「What other units read」): the pack's
//! `document-wording` part, written out whole in each language.

use crate::lang::{Language, words_in};

/// The name a language's file is written under: `documents.<code>.yaml`.
pub fn wording_file(language: Language) -> String {
  format!("documents.{}.yaml", language.code())
}

/// One language's file text: the `document-wording` part, every key bmo-artifact reads and no other. A key the
/// language's file lacks is written as the source's.
pub fn document_wording(language: Language) -> Result<String, String> {
  let words = words_in("document-wording", &crate::part_texts!("document-wording"), language);
  let text =
    serde_saphyr::to_string(&words).map_err(|why| format!("the document wording does not write: {why}"))?;

  Ok(format!(
    "# The document wording file bmo-artifact reads, written from bmo-web's language pack ({}).\n{text}",
    language.code()
  ))
}
