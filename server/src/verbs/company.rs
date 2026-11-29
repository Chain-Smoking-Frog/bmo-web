//! A company's catalogues (docs/verbs.md, 「The nouns」): the companies listed, a company's roles and unit kinds
//! shown, and each catalogue changed one entry at a time. A company itself is an organisation unit with no parent.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, changed_list, member_key};

pub struct Company;

const LISTS: &[&str] = &["roles", "unitKinds"];

#[async_trait::async_trait]
impl Noun for Company {
  fn command(&self) -> &'static str {
    "company"
  }

  fn entry(&self) -> &'static str {
    "company"
  }

  fn description(&self) -> &'static str {
    "A company's catalogues: list the companies, show one's roles and unit kinds, and set them one entry at a time."
  }

  fn key_words(&self) -> &'static str {
    "the company's unit id"
  }

  fn who_may(&self) -> &'static str {
    "A head of the company's own unit, or the owner, changes its roles and unit kinds on the console's organisation \
     screen; anyone of the company reads them"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/people/companies", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let company = ask.number(self, Step::Show)?;
    let roles = web.ask(self, Method::GET, &format!("/companies/{company}/roles"), None).await?;
    let kinds = web.ask(self, Method::GET, &format!("/companies/{company}/unit-kinds"), None).await?;

    Ok(json!({ "company": company, "roles": roles["roles"], "unitKinds": kinds["kinds"] }))
  }

  async fn add(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Add,
      "a company is an organisation unit with no parent: `org-unit add --set name=<name>`",
    ))
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let company = ask.number(self, Step::Set)?;
    ask.changes(self)?;
    ask.only(self, &[], LISTS)?;
    let shown = self.show(web, ask).await?;

    for (list, path, field) in [("roles", "roles", "roles"), ("unitKinds", "unit-kinds", "kinds")] {
      if !ask.add.contains_key(list) && !ask.remove.contains_key(list) {
        continue;
      }

      let standing: Vec<Value> = shown[list]
        .as_array()
        .map(|entries| {
          entries
            .iter()
            .map(|entry| json!({ "key": entry["key"], "name": entry["name"] }))
            .collect()
        })
        .unwrap_or_default();
      let entries = changed_list(self, list, standing, ask, |entry| member_key(entry, "key"))?;

      web
        .ask(
          self,
          Method::PUT,
          &format!("/companies/{company}/{path}"),
          Some(json!({ field: entries })),
        )
        .await?;
    }

    self.show(web, ask).await
  }

  async fn remove(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Remove,
      "a company is deleted for good only in the console's organisation screen, as any unit is; ask the owner",
    ))
  }
}
