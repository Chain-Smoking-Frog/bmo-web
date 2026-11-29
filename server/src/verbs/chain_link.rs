//! A link of the delegation chain (docs/verbs.md, 「The nouns」): the kinds listed, one link's entry shown, its value
//! and delegation set, its rules added and removed one at a time, and the entry taken away so the link follows
//! above.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, changed_list, member_key};

pub struct ChainLink;

const FIELDS: &[&str] = &["value", "delegation"];
const LISTS: &[&str] = &["rules"];

impl ChainLink {
  /// The entry's path, read off `<kind>/<link>`.
  fn path(&self, ask: &Ask, step: Step) -> Result<String, Refused> {
    let key = ask.key(self, step)?;
    let (kind, link) = key
      .split_once('/')
      .filter(|(kind, link)| !kind.is_empty() && !link.is_empty())
      .ok_or_else(|| Refused::asked(format!("{} is {}, not {key:?}", self.command(), self.key_words())))?;

    Ok(format!("/chain/kinds/{kind}/links/{link}"))
  }
}

#[async_trait::async_trait]
impl Noun for ChainLink {
  fn command(&self) -> &'static str {
    "chain-link"
  }

  fn entry(&self) -> &'static str {
    "chain_link"
  }

  fn description(&self) -> &'static str {
    "A link of the delegation chain: list the kinds, show a link's entry, set its value and delegation and its rules \
     one at a time, or remove the entry so the link follows above."
  }

  fn key_words(&self) -> &'static str {
    "<kind>/<link>, the link platform, unit:<id> or person:<user>"
  }

  fn key_parts(&self) -> usize {
    2
  }

  fn who_may(&self) -> &'static str {
    "The owner sets the platform's link, a head of a unit sets the unit's link and its people's below any lock, on \
     the console's organisation screen; ask a head of the unit, or the owner"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/chain/kinds", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let path = self.path(ask, Step::Show)?;

    web.ask(self, Method::GET, &path, None).await
  }

  async fn add(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Add,
      "a link's entry is written by `chain-link set <kind>/<link> --set value=…`",
    ))
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let path = self.path(ask, Step::Set)?;
    ask.changes(self)?;
    ask.only(self, FIELDS, LISTS)?;
    let mut entry = Value::Null;

    if let Some(value) = ask.set.get("value") {
      entry = web
        .ask(self, Method::PUT, &format!("{path}/value"), Some(json!({ "value": value })))
        .await?;
    }
    if let Some(delegation) = ask.set.get("delegation") {
      let body = json!({ "delegation": delegation });
      entry = web.ask(self, Method::PUT, &format!("{path}/delegation"), Some(body)).await?;
    }
    if ask.add.contains_key("rules") || ask.remove.contains_key("rules") {
      let standing = web.ask(self, Method::GET, &path, None).await?;
      let rules: Vec<Value> = standing["rules"]
        .as_array()
        .map(|rules| {
          rules.iter().map(|rule| json!({ "who": rule["who"], "value": rule["value"] })).collect()
        })
        .unwrap_or_default();
      let rules = changed_list(self, "rules", rules, ask, |rule| member_key(rule, "who"))?;

      entry = web
        .ask(self, Method::PUT, &format!("{path}/rules"), Some(json!({ "rules": rules })))
        .await?;
    }

    Ok(entry)
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let path = self.path(ask, Step::Remove)?;

    web.ask(self, Method::DELETE, &path, None).await
  }
}
