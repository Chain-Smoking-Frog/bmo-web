//! The hosted tool (docs/verbs.md, 「The two roads」): one call of the tool host's protocol read off standard input,
//! the noun its entry names worked through the step its arguments ask, and the answer written as an MCP tool
//! result. A record that does not hold the capability the entries ask is refused before the service is called.

use serde::Deserialize;
use serde_json::{Map, Value, json};

use super::{Ask, CAPABILITY, Refused, Step, Web, act, data_root, noun_named};

/// What the host hands a call, the parts this tool reads.
#[derive(Debug, Deserialize)]
pub struct Handed {
  pub kind: String,
  #[serde(default)]
  pub entry: Option<String>,
  #[serde(default)]
  pub arguments: Value,
  #[serde(default)]
  pub session: Record,
}

/// The session record the call is made under, the parts this tool reads.
#[derive(Debug, Default, Deserialize)]
pub struct Record {
  #[serde(default)]
  pub capabilities: Vec<String>,
}

/// One step's arguments, as every entry's input schema holds them.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Arguments {
  step: String,
  #[serde(default)]
  key: Option<Value>,
  #[serde(default)]
  set: Map<String, Value>,
  #[serde(default)]
  add: Map<String, Value>,
  #[serde(default)]
  remove: Map<String, Value>,
}

fn result(text: String, error: bool) -> Value {
  json!({ "content": [{ "type": "text", "text": text }], "isError": error })
}

/// The step a call asks, read off its entry and its arguments.
fn asked(handed: &Handed) -> Result<(&'static dyn super::Noun, Step, Ask), Refused> {
  let entry = handed.entry.as_deref().unwrap_or_default();
  let name = entry.rsplit('/').next().unwrap_or(entry);
  let noun = noun_named(name).ok_or_else(|| Refused(format!("this tool answers no entry {entry}")))?;
  let arguments: Arguments = serde_json::from_value(handed.arguments.clone()).map_err(|why| {
    Refused(format!("the arguments of {entry} do not read: {why}; its manual shows them"))
  })?;
  let step = Step::named(&arguments.step).ok_or_else(|| {
    Refused(format!("{:?} is no step: a step is list, show, add, set or remove", arguments.step))
  })?;
  let key = arguments.key.map(|key| match key {
    Value::String(text) => text,
    other => other.to_string(),
  });

  Ok((
    noun,
    step,
    Ask {
      key,
      set: arguments.set,
      add: arguments.add,
      remove: arguments.remove,
    },
  ))
}

/// The answer to one call the host hands.
pub async fn answer(handed: Handed) -> Value {
  match handed.kind.as_str() {
    "call" => {}
    "claim" => return json!({ "arguments": null }),
    "resources_list" => return json!({ "resources": [] }),
    "resources_read" => return json!({ "error": "this tool keeps no resources" }),
    other => return result(format!("this tool answers no {other}"), true),
  }

  if !handed.session.capabilities.iter().any(|held| held == CAPABILITY) {
    return result(
      format!(
        "Only the owner's supervisors act on accounts and the organisation through this tool (it asks {CAPABILITY}). \
         A person changes their own account and their units in the console's account and organisation screens; ask \
         the owner's supervisor to do it, or do it there."
      ),
      true,
    );
  }

  let (noun, step, ask) = match asked(&handed) {
    Ok(asked) => asked,
    Err(Refused(why)) => return result(why, true),
  };
  let web = match Web::from_data_root(&data_root()).await {
    Ok(web) => web,
    Err(Refused(why)) => return result(why, true),
  };

  match act(noun, &web, step, &ask).await {
    Ok(answer) => result(serde_json::to_string_pretty(&answer).unwrap_or_default(), false),
    Err(Refused(why)) => result(why, true),
  }
}
