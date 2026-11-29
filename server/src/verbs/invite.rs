//! An invitation (docs/verbs.md, 「The nouns」): the open ones listed, one shown, made into a unit, and dropped. An
//! invitation is not changed: it is dropped and made again.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, picked};

pub struct Invite;

const FIELDS: &[&str] = &["unit", "head", "hours", "fullName"];

#[async_trait::async_trait]
impl Noun for Invite {
  fn command(&self) -> &'static str {
    "invite"
  }

  fn entry(&self) -> &'static str {
    "invite"
  }

  fn description(&self) -> &'static str {
    "An invitation to make an account in a unit: list the open ones, show, add, or remove one."
  }

  fn key_words(&self) -> &'static str {
    "the invitation's token"
  }

  fn who_may(&self) -> &'static str {
    "A head of the unit or of one above invites into it on the console's organisation screen, and only the owner \
     invites a head; the one who made an invitation, or the owner, drops it"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/invites", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let token = ask.key(self, Step::Show)?;

    web.ask(self, Method::GET, &format!("/invites/{token}"), None).await
  }

  async fn add(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    ask.only(self, FIELDS, &[])?;
    let ask = &ask.textual(&["fullName"]);
    if !ask.set.contains_key("unit") {
      return Err(Refused::asked("invite add names the unit the account stands in: --set unit=<unit>"));
    }

    let mut body = picked(ask, FIELDS);
    body.entry("head").or_insert(json!(false));

    web.ask(self, Method::POST, "/invites", Some(Value::Object(body))).await
  }

  async fn set(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Set,
      "an invitation is not changed: `invite remove <token>` drops it, and `invite add` makes another",
    ))
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let token = ask.key(self, Step::Remove)?;

    web.ask(self, Method::DELETE, &format!("/invites/{token}"), None).await
  }
}
