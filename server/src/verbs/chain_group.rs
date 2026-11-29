//! A group of the delegation chain (docs/verbs.md, 「The nouns」): a unit's groups listed, one shown, made, renamed
//! and its members added and removed one at a time, and removed.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, changed_list, member_key, picked};

pub struct ChainGroup;

#[async_trait::async_trait]
impl Noun for ChainGroup {
  fn command(&self) -> &'static str {
    "chain-group"
  }

  fn entry(&self) -> &'static str {
    "chain_group"
  }

  fn description(&self) -> &'static str {
    "A group of the delegation chain a unit keeps: list a unit's groups, show, add, set its name and its members one \
     at a time, or remove it."
  }

  fn key_words(&self) -> &'static str {
    "the group's id, and the unit's id for list"
  }

  fn who_may(&self) -> &'static str {
    "A head of the unit keeping the group makes and changes it, and anyone of the company reads it; ask a head of the \
     unit, or the owner"
  }

  async fn list(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let unit = ask.number(self, Step::List)?;

    web.ask(self, Method::GET, &format!("/chain/groups?unit={unit}"), None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let group = ask.number(self, Step::Show)?;

    web.ask(self, Method::GET, &format!("/chain/groups/{group}"), None).await
  }

  async fn add(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    ask.only(self, &["unit", "name", "members"], &[])?;
    let ask = &ask.textual(&["name"]);
    let mut body = picked(ask, &["unit", "name", "members"]);
    body.entry("members").or_insert(json!([]));

    web.ask(self, Method::POST, "/chain/groups", Some(Value::Object(body))).await
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let group = ask.number(self, Step::Set)?;
    ask.changes(self)?;
    ask.only(self, &["name"], &["members"])?;
    let ask = &ask.textual(&["name"]);
    let standing = self.show(web, ask).await?;
    let members = standing["members"].as_array().cloned().unwrap_or_default();
    let members = changed_list(self, "members", members, ask, |member| member_key(member, ""))?;
    let name = ask.set.get("name").cloned().unwrap_or_else(|| standing["name"].clone());

    let body = json!({ "name": name, "members": members });
    web.ask(self, Method::PUT, &format!("/chain/groups/{group}"), Some(body)).await
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let group = ask.number(self, Step::Remove)?;

    web.ask(self, Method::DELETE, &format!("/chain/groups/{group}"), None).await
  }
}
