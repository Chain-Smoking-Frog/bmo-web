//! An organisation unit (docs/verbs.md, 「The nouns」): listed, shown, made, changed field by field, its heads,
//! org memory writers and posts changed one person at a time and its acting appointment set or ended; deleted for
//! good only in the console.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, member_key, picked};

pub struct OrgUnit;

const SHAPE: &[&str] = &["name", "parent", "kind", "shortName", "reportsTo"];
const FIELDS: &[&str] = &["name", "parent", "kind", "shortName", "reportsTo", "agentPermission", "acting"];
const LISTS: &[&str] = &["heads", "memoryWriters", "posts"];
const TEXT: &[&str] = &["name", "kind", "shortName"];

impl OrgUnit {
  /// One person's grant of a list field put on the unit or taken from it.
  async fn member(
    &self,
    web: &Web,
    unit: i64,
    list: &str,
    member: &Value,
    on: bool,
  ) -> Result<(), Refused> {
    let user = member_key(member, "user");
    if user.is_empty() || !user.chars().all(|c| c.is_ascii_digit()) {
      return Err(Refused::asked(format!("{list} names a person by their user id, not {member}")));
    }

    let method = if on { Method::PUT } else { Method::DELETE };
    let (path, body) = match list {
      "heads" => (format!("/units/{unit}/heads/{user}"), None),
      "memoryWriters" => (format!("/units/{unit}/memory-writers/{user}"), None),
      _ => {
        // A post standing is never written over: what it carries would be lost to what the add left unnamed.
        if on {
          let posts = web.ask(self, Method::GET, &format!("/users/{user}/posts"), None).await?;
          let standing =
            posts["posts"].as_array().into_iter().flatten().any(|post| post["unit"]["id"] == unit);
          if standing {
            return Err(Refused::asked(format!(
              "{user} holds a post in {unit} already: --remove posts={user}, then --add posts with its role and head"
            )));
          }
        }
        let body = on.then(|| {
          json!({ "role": member.get("role").cloned().unwrap_or(Value::Null),
          "head": member.get("head").and_then(Value::as_bool).unwrap_or(false) })
        });
        (format!("/units/{unit}/posts/{user}"), body)
      }
    };

    web.ask(self, method, &path, body).await?;

    Ok(())
  }
}

#[async_trait::async_trait]
impl Noun for OrgUnit {
  fn command(&self) -> &'static str {
    "org-unit"
  }

  fn entry(&self) -> &'static str {
    "org_unit"
  }

  fn description(&self) -> &'static str {
    "An organisation unit: list, show, add, set its fields, acting appointment, heads, org memory writers and posts \
     one person at a time; deleting one for good stays in the console."
  }

  fn key_words(&self) -> &'static str {
    "the unit's id"
  }

  fn who_may(&self) -> &'static str {
    "A head of the unit or of a unit above changes it on the console's organisation screen, and the owner makes and \
     changes units; ask a head of the unit, or the owner"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/units", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let unit = ask.number(self, Step::Show)?;

    web.ask(self, Method::GET, &format!("/units/{unit}"), None).await
  }

  async fn add(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let ask = &ask.textual(TEXT);
    ask.only(self, SHAPE, &[])?;
    if !ask.set.contains_key("name") {
      return Err(Refused::asked(
        "org-unit add names the unit: --set name=<name>, and --set parent=<unit> under a unit",
      ));
    }

    web.ask(self, Method::POST, "/units", Some(Value::Object(picked(ask, SHAPE)))).await
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let unit = ask.number(self, Step::Set)?;
    let ask = &ask.textual(TEXT);
    ask.changes(self)?;
    ask.only(self, FIELDS, LISTS)?;

    let change = picked(ask, SHAPE);
    if !change.is_empty() {
      web
        .ask(self, Method::PATCH, &format!("/units/{unit}"), Some(Value::Object(change)))
        .await?;
    }
    if let Some(setting) = ask.set.get("agentPermission") {
      let body = json!({ "setting": setting });
      web
        .ask(self, Method::PUT, &format!("/units/{unit}/agent-permission"), Some(body))
        .await?;
    }
    match ask.set.get("acting") {
      Some(Value::Null) => {
        web.ask(self, Method::DELETE, &format!("/units/{unit}/acting"), None).await?;
      }
      Some(acting) => {
        let body = json!({ "user": member_key(acting, "user"), "until": acting.get("until").cloned() });
        web.ask(self, Method::PUT, &format!("/units/{unit}/acting"), Some(body)).await?;
      }
      None => {}
    }

    for list in LISTS {
      for member in Ask::members(&ask.remove, list) {
        self.member(web, unit, list, &member, false).await?;
      }
      for member in Ask::members(&ask.add, list) {
        self.member(web, unit, list, &member, true).await?;
      }
    }

    self.show(web, ask).await
  }

  async fn remove(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Remove,
      "a unit is deleted for good only in the console's organisation screen, after it counts what every service \
       keeps of it and the owner types its name; ask the owner",
    ))
  }
}
