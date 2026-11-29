//! A secret kind (docs/verbs.md, 「The nouns」): the shapes a secret is asked in, listed, shown, added, changed field
//! by field with its fields added and removed one at a time, and removed.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, changed_list, member_key, picked};

pub struct SecretKind;

const FIELDS: &[&str] = &["name", "description"];
const LISTS: &[&str] = &["fields"];

#[async_trait::async_trait]
impl Noun for SecretKind {
  fn command(&self) -> &'static str {
    "secret-kind"
  }

  fn entry(&self) -> &'static str {
    "secret_kind"
  }

  fn description(&self) -> &'static str {
    "A secret kind, the shape a secret is asked in: list, show, add, set its name, description and fields one at a \
     time, or remove it."
  }

  fn key_words(&self) -> &'static str {
    "the kind's key"
  }

  fn who_may(&self) -> &'static str {
    "The owner keeps the deployment's secret kinds on the console's secret kinds screen; ask the owner"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/secret-kinds", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let key = ask.key(self, Step::Show)?;
    let listed = web.ask(self, Method::GET, "/secret-kinds", None).await?;

    listed["kinds"]
      .as_array()
      .and_then(|kinds| kinds.iter().find(|kind| kind["key"] == key))
      .cloned()
      .ok_or_else(|| {
        Refused::asked(format!("no secret kind stands under {key}: `secret-kind list` names them"))
      })
  }

  async fn add(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let key = ask.key(self, Step::Add)?;
    ask.only(self, &["name", "description", "fields"], &[])?;
    let ask = &ask.textual(FIELDS);

    let mut kind = json!({ "key": key, "description": "", "fields": [] });
    for (field, value) in &ask.set {
      kind[field] = value.clone();
    }

    web.ask(self, Method::POST, "/secret-kinds", Some(kind)).await
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let key = ask.key(self, Step::Set)?.to_owned();
    ask.changes(self)?;
    ask.only(self, FIELDS, LISTS)?;
    let ask = &ask.textual(FIELDS);

    let mut kind = self.show(web, ask).await?;
    for (field, value) in picked(ask, FIELDS) {
      kind[field] = value;
    }
    let standing = kind["fields"].as_array().cloned().unwrap_or_default();
    kind["fields"] =
      Value::Array(changed_list(self, "fields", standing, ask, |field| member_key(field, "key"))?);

    web.ask(self, Method::PUT, &format!("/secret-kinds/{key}"), Some(kind)).await
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let key = ask.key(self, Step::Remove)?;

    web.ask(self, Method::DELETE, &format!("/secret-kinds/{key}"), None).await
  }
}
