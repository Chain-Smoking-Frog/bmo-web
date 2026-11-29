//! The names in a secret space (docs/verbs.md, 「The nouns」): the platform's space or a unit's, its names listed,
//! one shown and one emptied. A value is never handed through an agent, so nothing is written here.

use reqwest::Method;
use serde_json::Value;

use super::{Ask, Noun, Refused, Step, Web};

pub struct SecretSpace;

/// Where a space's routes stand, read off its name: `platform`, the administrator's own space, or `unit:<id>`.
fn space_path(web: &Web, noun: &dyn Noun, space: &str) -> Result<String, Refused> {
  match space.split_once(':') {
    None if space == "platform" => Ok(format!("/users/{}/secrets", web.acting_as())),
    Some(("unit", unit)) if !unit.is_empty() && unit.chars().all(|c| c.is_ascii_digit()) => {
      Ok(format!("/units/{unit}/secrets"))
    }
    _ => Err(Refused::asked(format!(
      "{space:?} names no secret space: {} is {}",
      noun.command(),
      noun.key_words()
    ))),
  }
}

/// A space and one name in it, `<space>/<name>`.
fn one_secret<'a>(noun: &dyn Noun, key: &'a str) -> Result<(&'a str, &'a str), Refused> {
  key.rsplit_once('/').filter(|(_, name)| !name.is_empty()).ok_or_else(|| {
    Refused::asked(format!("{} names one secret as <space>/<name>, such as platform/{key}", noun.command()))
  })
}

#[async_trait::async_trait]
impl Noun for SecretSpace {
  fn command(&self) -> &'static str {
    "secret-space"
  }

  fn entry(&self) -> &'static str {
    "secret_space"
  }

  fn description(&self) -> &'static str {
    "The names in a secret space, the platform's or a unit's: list them, show one, or remove one; never a value."
  }

  fn key_words(&self) -> &'static str {
    "platform or unit:<id>, and <space>/<name> for one secret"
  }

  fn key_parts(&self) -> usize {
    2
  }

  fn who_may(&self) -> &'static str {
    "A person keeps their own secrets on the console's secret screen, and a head of a unit keeps the unit's there; \
     ask a head of the unit, or the owner"
  }

  async fn list(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let space = ask.key.as_deref().unwrap_or("platform");
    let path = space_path(web, self, space)?;

    web.ask(self, Method::GET, &path, None).await
  }

  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let (space, name) = one_secret(self, ask.key(self, Step::Show)?)?;
    let listed = web.ask(self, Method::GET, &space_path(web, self, space)?, None).await?;

    listed["secrets"]
      .as_array()
      .and_then(|secrets| secrets.iter().find(|secret| secret["name"] == name))
      .cloned()
      .ok_or_else(|| {
        Refused::asked(format!("{space} holds no secret {name}: `secret-space list {space}` names them"))
      })
  }

  async fn add(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Add,
      "a secret's value is never handed through an agent: `bmo/secret_request` gives the console's link where the \
       person saves it",
    ))
  }

  async fn set(&self, _web: &Web, _ask: &Ask) -> Result<Value, Refused> {
    Err(Refused::not_taken(
      self,
      Step::Set,
      "a secret's value is never handed through an agent: `bmo/secret_request` gives the console's link where the \
       person saves it again",
    ))
  }

  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused> {
    let (space, name) = one_secret(self, ask.key(self, Step::Remove)?)?;
    let path = format!("{}/{name}", space_path(web, self, space)?);

    web.ask(self, Method::DELETE, &path, None).await
  }
}
