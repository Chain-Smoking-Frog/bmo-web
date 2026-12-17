//! The command (docs/verbs.md, 「The two roads」): `bmo-web <noun> <step> [<key>] --set field=value --add
//! list=member --remove list=member`, its nouns answered to `bmo-web nouns` and its tool served by `bmo-web tool`.
//! The command line is read by clap, built from the nouns this service answers.

use clap::{Arg, ArgAction, ArgMatches, Command};
use serde_json::{Map, Value};

use super::{Ask, Refused, Step, nouns};

/// One noun's command: its step, its key and its changes.
fn noun_command(noun: &dyn super::Noun) -> Command {
  let pairs = |id: &'static str, help: &'static str| {
    Arg::new(id).long(id).value_name("field=value").action(ArgAction::Append).help(help)
  };

  Command::new(noun.command())
    .about(noun.description())
    .arg(
      Arg::new("step")
        .required(true)
        .value_parser(Step::ALL.map(Step::word))
        .help("list, show, add, set or remove"),
    )
    .arg(Arg::new("key").help(noun.key_words()))
    .arg(pairs("set", "A field set, its value read as JSON where it reads as JSON"))
    .arg(pairs("add", "One member added to a list field"))
    .arg(pairs("remove", "One member removed from a list field"))
}

/// The whole command line.
pub fn command() -> Command {
  let mut command = Command::new("bmo-web")
    .about("The account service's nouns for an agent: one grammar, list, show, add, set and remove.")
    .subcommand_required(true)
    .arg(
      Arg::new("via")
        .long("via")
        .global(true)
        .hide(true)
        .help("The road bmo was told the send is read on"),
    )
    .arg(
      Arg::new("as")
        .long("as")
        .global(true)
        .env("BMO_WEB_ACCOUNT")
        .value_name("user")
        .help("The account the step acts as, its user id; the service judges the step as that account's"),
    )
    .subcommand(Command::new("nouns").about("Prints the nouns bmo dispatches to this command, one a line."))
    .subcommand(
      Command::new("tool").about("Answers one call of the tool host's protocol on standard input."),
    );

  for noun in nouns() {
    command = command.subcommand(noun_command(noun));
  }

  command
}

/// What `nouns` prints: each noun with the mark `home`, its commands acting on the operations machine.
pub fn noun_lines() -> String {
  nouns().into_iter().map(|noun| format!("{}\thome\n", noun.command())).collect()
}

/// A value as written after `=`: JSON where it reads as JSON, text otherwise.
fn value_of(text: &str) -> Value {
  serde_json::from_str(text).unwrap_or_else(|_| Value::String(text.to_owned()))
}

/// The pairs one option was given, as an object; a list field named twice gathers its members.
fn pairs(matches: &ArgMatches, id: &str, gather: bool) -> Result<Map<String, Value>, Refused> {
  let mut object = Map::new();

  for pair in matches.get_many::<String>(id).into_iter().flatten() {
    let (field, value) = pair
      .split_once('=')
      .ok_or_else(|| Refused::asked(format!("--{id} {pair:?} is written field=value")))?;
    let value = value_of(value);

    // A list field takes one member, or several written as one JSON array.
    let added = match value {
      Value::Array(members) if gather => members,
      value => vec![value],
    };

    match object.get_mut(field) {
      Some(Value::Array(members)) if gather => members.extend(added),
      _ if gather => {
        object.insert(field.to_owned(), Value::Array(added));
      }
      _ => {
        object.insert(field.to_owned(), added.into_iter().next().unwrap_or(Value::Null));
      }
    }
  }

  Ok(object)
}

/// The step and the ask a noun's command line names.
pub fn asked(matches: &ArgMatches) -> Result<(Step, Ask), Refused> {
  let step = matches
    .get_one::<String>("step")
    .and_then(|step| Step::named(step))
    .ok_or_else(|| Refused::asked("the command names no step: list, show, add, set or remove"))?;
  let ask = Ask {
    key: matches.get_one::<String>("key").cloned(),
    set: pairs(matches, "set", false)?,
    add: pairs(matches, "add", true)?,
    remove: pairs(matches, "remove", true)?,
  };

  Ok((step, ask))
}
