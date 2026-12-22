//! A person's account (docs/verbs.md, 「The nouns」): listed, shown with its profile, unit, posts and console
//! sections, changed field by field, and marked left; made only by an invitation.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Ask, Noun, Refused, Step, Web, changed_list, member_key, picked};

pub struct Account;

const PROFILE: &[&str] =
  &["fullName", "jobTitle", "rank", "duty", "landline", "mobile", "email", "message"];
const FIELDS: &[&str] = &[
  "name",
  "fullName",
  "jobTitle",
  "rank",
  "duty",
  "landline",
  "mobile",
  "email",
  "message",
  "unit",
  "enabled",
  "agentPermission",
];
const LISTS: &[&str] = &["sections", "writes"];

impl Account {
  async fn sections(&self, web: &Web, user: i64, ask: &Ask) -> Result<(), Refused> {
    let standing = web.ask(self, Method::GET, &format!("/users/{user}/sections"), None).await?;
    let mut rows: Vec<Value> = standing["sections"].as_array().cloned().unwrap_or_default();
    let granted = |rows: &[Value], read: bool| -> Vec<Value> {
      rows
        .iter()
        .filter(|row| if read { row["read"] == true } else { row["write"] == true })
        .map(|row| row["section"].clone())
        .collect()
    };
    let reads = changed_list(self, "sections", granted(&rows, true), ask, |m| member_key(m, "section"))?;
    // A section no longer read is no longer written either.
    let unread: Vec<String> =
      Ask::members(&ask.remove, "sections").iter().map(|m| member_key(m, "section")).collect();
    let writes: Vec<Value> =
      changed_list(self, "writes", granted(&rows, false), ask, |m| member_key(m, "section"))?
        .into_iter()
        .filter(|section| !unread.contains(&member_key(section, "section")))
        .collect();
    let holds = |list: &[Value], section: &Value| {
      list.iter().any(|one| member_key(one, "section") == member_key(section, "section"))
    };
    let known: Vec<String> = rows.iter().map(|row| member_key(&row["section"], "section")).collect();
    for asked in LISTS.iter().flat_map(|list| Ask::members(&ask.add, list)) {
      let section = member_key(&asked, "section");
      if !known.contains(&section) {
        return Err(Refused::asked(format!(
          "no console section is named {section}: the sections are {}",
          known.join(", ")
        )));
      }
    }

    for row in &mut rows {
      let section = row["section"].clone();
      let write = holds(&writes, &section);

      row["write"] = json!(write);
      row["read"] = json!(write || holds(&reads, &section));
    }

    web
      .ask(self, Method::PUT, &format!("/users/{user}/sections"), Some(json!({ "sections": rows })))
      .await?;

    Ok(())
  }
}

#[async_trait::async_trait]
impl Noun for Account {
  fn command(&self) -> &'static str {
    "account"
  }

  fn entry(&self) -> &'static str {
    "account"
  }

  fn description(&self) -> &'static str {
    "A person's account: list, show, set its login, profile, unit, standing and console sections, or remove it, \
     marking it left."
  }

  fn key_words(&self) -> &'static str {
    "the user's id"
  }

  fn who_may(&self) -> &'static str {
    "A person changes their own login, password and profile on the console's account screen; a head of their unit, \
     or the owner, changes their unit, sections and standing on the console's organisation screen"
  }

  async fn list(&self, web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    web.ask(self, Method::GET, "/users", None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let user = ask.number(self, Step::Show)?;
    let mut shown = web.ask(self, Method::GET, &format!("/users/{user}"), None).await?;

    for (field, path) in
      [("profile", "profile"), ("unit", "unit"), ("posts", "posts"), ("sections", "sections")]
    {
      shown[field] = web.ask(self, Method::GET, &format!("/users/{user}/{path}"), None).await?;
    }

    Ok(shown)
  }

  async fn add(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Add,
      "an account is made when a person accepts an invitation; `invite add --set unit=<unit>` makes one to hand them",
    ))
  }

  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let user = ask.number(self, Step::Set)?;
    ask.changes(self)?;

    if ask.set.contains_key("password") {
      return Err(Refused::asked(
        "a password is never handed through an agent: the person sets it on the console's account screen, or a head \
         sends a reset mail from the console's organisation screen",
      ));
    }
    ask.only(self, FIELDS, LISTS)?;

    let ask = &ask
      .textual(&["name", "fullName", "jobTitle", "rank", "duty", "landline", "mobile", "email", "message"]);
    if let Some(name) = ask.set.get("name") {
      web
        .ask(self, Method::POST, &format!("/users/{user}/name"), Some(json!({ "name": name })))
        .await?;
    }

    let profile = picked(ask, PROFILE);
    if !profile.is_empty() {
      let mut standing = web.ask(self, Method::GET, &format!("/users/{user}/profile"), None).await?;
      for (field, value) in profile {
        standing[field] = value;
      }
      web.ask(self, Method::POST, &format!("/users/{user}/profile"), Some(standing)).await?;
    }

    if let Some(unit) = ask.set.get("unit") {
      web
        .ask(self, Method::PUT, &format!("/users/{user}/unit"), Some(json!({ "unit": unit })))
        .await?;
    }
    if let Some(enabled) = ask.set.get("enabled") {
      web
        .ask(
          self,
          Method::PUT,
          &format!("/users/{user}/enabled"),
          Some(json!({ "enabled": enabled })),
        )
        .await?;
    }
    if let Some(setting) = ask.set.get("agentPermission") {
      let body = json!({ "setting": setting });
      web
        .ask(self, Method::PUT, &format!("/users/{user}/agent-permission"), Some(body))
        .await?;
    }

    if LISTS.iter().any(|list| ask.add.contains_key(*list) || ask.remove.contains_key(*list)) {
      self.sections(web, user, ask).await?;
    }

    self.show(web, ask).await
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let user = ask.number(self, Step::Remove)?;

    web.ask(self, Method::POST, &format!("/users/{user}/leave"), None).await?;

    Ok(
      json!({ "user": user.to_string(), "left": true, "kept": "the account is marked left and its record kept; \
      deleting it for good is the console's permanent delete" }),
    )
  }
}
