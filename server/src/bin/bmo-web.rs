//! `bmo-web`, the account service's unit command (docs/verbs.md): its nouns answered to `bmo`, each noun's step
//! run against the service the data root names, and the hosted tool's calls answered on standard input.

use std::io::Read;
use std::process::ExitCode;

use bmo_web_server::verbs::command::{asked, command, noun_lines};
use bmo_web_server::verbs::tool::{Handed, answer};
use bmo_web_server::verbs::{Refused, Web, act, data_root, noun_named};

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
  let matches = command().get_matches();

  match matches.subcommand() {
    Some(("nouns", _)) => {
      print!("{}", noun_lines());
      ExitCode::SUCCESS
    }
    Some(("tool", _)) => {
      let mut text = String::new();
      if let Err(why) = std::io::stdin().read_to_string(&mut text) {
        eprintln!("ERROR: the call could not be read: {why}");
        return ExitCode::FAILURE;
      }
      let handed: Handed = match serde_json::from_str(&text) {
        Ok(handed) => handed,
        Err(why) => {
          eprintln!("ERROR: the call does not read: {why}");
          return ExitCode::FAILURE;
        }
      };

      println!("{}", answer(handed).await);
      ExitCode::SUCCESS
    }
    Some((name, matches)) => {
      let Some(noun) = noun_named(name) else {
        eprintln!("bmo-web: no noun {name}");
        return ExitCode::from(2);
      };
      let done = async {
        let (step, ask) = asked(matches)?;
        let account = matches.get_one::<String>("as").map(String::as_str).unwrap_or_default();
        let web = Web::from_data_root(&data_root(), account).await?;

        act(noun, &web, step, &ask).await
      };

      match done.await {
        Ok(answer) => {
          println!("{}", serde_json::to_string_pretty(&answer).unwrap_or_default());
          ExitCode::SUCCESS
        }
        Err(Refused(why)) => {
          eprintln!("bmo-web: {why}");
          ExitCode::FAILURE
        }
      }
    }
    None => ExitCode::from(2),
  }
}
