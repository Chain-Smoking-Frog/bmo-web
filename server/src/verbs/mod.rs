//! The agent verbs (docs/verbs.md): the account service's nouns worked through one grammar, `list`, `show`,
//! `add`, `set` and `remove`, on two roads, the hosted tool and the `bmo-web` command. Every step calls the
//! service's own routes as the account the step is asked for, so each route's checks and refusals stand unchanged; this
//! module supplies the grammar, the call and the refusal, and each noun answers its own steps.

mod account;
mod chain_group;
mod chain_link;
pub mod command;
mod company;
mod invite;
pub mod node_install;
mod org_unit;
mod secret_kind;
mod secret_space;
pub mod tool;

use std::fmt;
use std::path::{Path, PathBuf};

use reqwest::Method;
use serde_json::{Map, Value, json};

/// The file under the data root's `env/` the verbs find the service through (docs/verbs.md, 「The two roads」).
pub const ENV_FILE: &str = "web-verbs.env";
/// The service's address in that file.
pub const ADDRESS_KEY: &str = "WEB_ADDRESS";
/// The service's token in that file.
pub const TOKEN_KEY: &str = "WEB_TOKEN";
/// The console's public address in that file, which a node's install line fetches its script under; written where
/// the console's environment names one.
pub const CONSOLE_KEY: &str = "WEB_CONSOLE_ADDRESS";
/// The console's own setting of its public address, read from the environment `verbs-env` runs in.
pub const CONSOLE_SETTING: &str = "NUXT_PUBLIC_CONSOLE_ADDRESS";
/// The capability a tool record holds to reach the verbs (docs/verbs.md, 「Who may act」).
pub const CAPABILITY: &str = "accounts.manage";

/// Every noun this service's verbs answer, in the order the command and the tool list them.
pub fn nouns() -> Vec<&'static dyn Noun> {
  vec![
    &account::Account,
    &org_unit::OrgUnit,
    &company::Company,
    &invite::Invite,
    &secret_space::SecretSpace,
    &secret_kind::SecretKind,
    &chain_link::ChainLink,
    &chain_group::ChainGroup,
  ]
}

/// The noun a command word or a tool entry names.
pub fn noun_named(name: &str) -> Option<&'static dyn Noun> {
  nouns().into_iter().find(|noun| noun.command() == name || noun.entry() == name)
}

/// One of the five steps every noun is worked through.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
  List,
  Show,
  Add,
  Set,
  Remove,
}

impl Step {
  pub const ALL: [Step; 5] = [Step::List, Step::Show, Step::Add, Step::Set, Step::Remove];

  pub fn word(self) -> &'static str {
    match self {
      Step::List => "list",
      Step::Show => "show",
      Step::Add => "add",
      Step::Set => "set",
      Step::Remove => "remove",
    }
  }

  pub fn named(word: &str) -> Option<Step> {
    Step::ALL.into_iter().find(|step| step.word() == word)
  }
}

/// What one step is asked: the row's key, the fields set, and the members added to and removed from list fields.
#[derive(Clone, Debug, Default)]
pub struct Ask {
  pub key: Option<String>,
  pub set: Map<String, Value>,
  pub add: Map<String, Value>,
  pub remove: Map<String, Value>,
}

impl Ask {
  /// The row's key, refused where the step names none.
  pub fn key(&self, noun: &dyn Noun, step: Step) -> Result<&str, Refused> {
    let key = self.key.as_deref().filter(|key| !key.trim().is_empty()).ok_or_else(|| {
      Refused::asked(format!(
        "{} {} names the row it acts on: the key is {}; `{} list` names them",
        noun.command(),
        step.word(),
        noun.key_words(),
        noun.command()
      ))
    })?;

    let shaped = key
      .chars()
      .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ':' | '/'));
    let parts: Vec<&str> = key.split('/').collect();
    let whole = parts.iter().all(|part| !part.is_empty() && *part != "." && *part != "..");

    if shaped && whole && parts.len() <= noun.key_parts() {
      Ok(key)
    } else {
      Err(Refused::asked(format!(
        "{key:?} is no key of {}: its key is {}, of letters, digits, dots, dashes, underscores and colons",
        noun.command(),
        noun.key_words()
      )))
    }
  }

  /// A key that is a whole number, as a user, a unit and a group are named.
  pub fn number(&self, noun: &dyn Noun, step: Step) -> Result<i64, Refused> {
    let key = self.key(noun, step)?;

    key.parse().map_err(|_| {
      Refused::asked(format!(
        "{} is named by its number, not {key:?}: `{} list` names them",
        noun.command(),
        noun.command()
      ))
    })
  }

  /// The same ask with the fields of `fields` that a command line read as numbers or booleans set as the text
  /// written, since those fields hold text.
  pub fn textual(&self, fields: &[&str]) -> Ask {
    let mut ask = self.clone();

    for field in fields {
      if let Some(value) = ask.set.get_mut(*field)
        && (value.is_number() || value.is_boolean())
      {
        *value = Value::String(value.to_string());
      }
    }

    ask
  }

  /// Refused where a `set` names no change at all.
  pub fn changes(&self, noun: &dyn Noun) -> Result<(), Refused> {
    if self.set.is_empty() && self.add.is_empty() && self.remove.is_empty() {
      return Err(Refused::asked(format!(
        "{} set names what it changes: --set field=value, --add list=member or --remove list=member; `{} show` \
         shows a row's fields",
        noun.command(),
        noun.command()
      )));
    }

    Ok(())
  }

  /// The members a list field is changed by, one or several.
  pub fn members(list: &Map<String, Value>, field: &str) -> Vec<Value> {
    match list.get(field) {
      Some(Value::Array(members)) => members.clone(),
      Some(member) => vec![member.clone()],
      None => vec![],
    }
  }

  /// Refused where the step names a field the noun does not take, naming those it does.
  pub fn only(&self, noun: &dyn Noun, fields: &[&str], lists: &[&str]) -> Result<(), Refused> {
    let mut asked: Vec<&String> =
      self.set.keys().filter(|field| !fields.contains(&field.as_str())).collect();
    asked.extend(
      self
        .add
        .keys()
        .chain(self.remove.keys())
        .filter(|field| !lists.contains(&field.as_str())),
    );

    match asked.first() {
      None => Ok(()),
      Some(field) => Err(Refused::asked(format!(
        "{} takes no field {field}: it sets {} and changes the lists {} one member at a time; `{} show` shows a row's \
         fields",
        noun.command(),
        words(fields),
        words(lists),
        noun.command()
      ))),
    }
  }
}

fn words(names: &[&str]) -> String {
  if names.is_empty() { "none".to_owned() } else { names.join(", ") }
}

/// A refusal: the sentence an agent reads, which says why and the step past it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refused(pub String);

impl Refused {
  /// A refusal of what the step was asked, before the service is called.
  pub fn asked(why: impl Into<String>) -> Self {
    Refused(why.into())
  }

  /// A step the noun does not take, with the step or the place that does the work instead.
  pub fn not_taken(noun: &dyn Noun, step: Step, instead: &str) -> Self {
    Refused(format!("{} does not take {}: {instead}", noun.command(), step.word()))
  }
}

impl fmt::Display for Refused {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    f.write_str(&self.0)
  }
}

/// A noun of the account service: its names on each road, its key, who may act on it, and its five steps, each
/// refused where the noun does not take it.
#[async_trait::async_trait]
pub trait Noun: Sync {
  /// Its word on the command line, `bmo <command> <step>`.
  fn command(&self) -> &'static str;
  /// Its tool entry's name, under the namespace `bmo`.
  fn entry(&self) -> &'static str;
  /// What it is, as the tool's entry and the command's help describe it.
  fn description(&self) -> &'static str;
  /// What its key is, in words.
  fn key_words(&self) -> &'static str;
  /// Who may act on it and where, said after a refusal of the service.
  fn who_may(&self) -> &'static str;
  /// How many parts its key holds, joined by slashes; one where it names the row alone.
  fn key_parts(&self) -> usize {
    1
  }

  async fn list(&self, web: &Web, ask: &Ask) -> Result<Value, Refused>;
  async fn show(&self, web: &Web, ask: &Ask) -> Result<Value, Refused>;
  async fn add(&self, web: &Web, ask: &Ask) -> Result<Value, Refused>;
  async fn set(&self, web: &Web, ask: &Ask) -> Result<Value, Refused>;
  async fn remove(&self, web: &Web, ask: &Ask) -> Result<Value, Refused>;
}

/// One step of a noun, asked.
pub async fn act(noun: &dyn Noun, web: &Web, step: Step, ask: &Ask) -> Result<Value, Refused> {
  match step {
    Step::List => noun.list(web, ask).await,
    Step::Show => noun.show(web, ask).await,
    Step::Add => noun.add(web, ask).await,
    Step::Set => noun.set(web, ask).await,
    Step::Remove => noun.remove(web, ask).await,
  }
}

/// The account service as the verbs reach it: its address, its token, the agency's key where the data root holds
/// one, and the account they act as.
pub struct Web {
  address: String,
  token: String,
  agency_key: Option<String>,
  key: String,
  administrator: bool,
  http: reqwest::Client,
}

/// What the data root's `env/web-verbs.env` holds (docs/verbs.md, 「The two roads」).
#[derive(Debug, Clone)]
pub struct VerbsEnv {
  pub address: String,
  pub token: String,
  /// The console's public address, none where the deployment named none.
  pub console: Option<String>,
  /// The agency's key, `env/identity/agency.token`, under which the hosted tool and the command call.
  pub agency_key: Option<String>,
}

impl VerbsEnv {
  pub fn read(data_root: &Path) -> Result<Self, Refused> {
    let path = data_root.join("env").join(ENV_FILE);
    let text = std::fs::read_to_string(&path).map_err(|why| {
      Refused(format!(
        "the account service's address stands in no file this call reads ({}: {why}); the web console's \
         deployment writes it",
        path.display()
      ))
    })?;
    let value = |key: &str| {
      text.lines().find_map(|line| {
        line
          .split_once('=')
          .filter(|(name, _)| name.trim() == key)
          .map(|(_, v)| v.trim().to_owned())
      })
    };

    Ok(VerbsEnv {
      address: value(ADDRESS_KEY)
        .ok_or_else(|| Refused(format!("{} names no {ADDRESS_KEY}", path.display())))?,
      token: value(TOKEN_KEY).ok_or_else(|| Refused(format!("{} names no {TOKEN_KEY}", path.display())))?,
      console: value(CONSOLE_KEY).filter(|console| !console.is_empty()),
      agency_key: crate::keyed::key_of(data_root, "agency"),
    })
  }
}

impl Web {
  /// The service at `address` under `token`, acting as the account `account` names; the platform administrator's
  /// role is claimed only where sumida holds that account one, asked of the service at once.
  pub async fn reach(address: &str, token: &str, account: &str) -> Result<Self, Refused> {
    Web::as_owner(address, token, account.trim()).standing().await
  }

  async fn standing(mut self) -> Result<Self, Refused> {
    if self.key.is_empty() {
      return Err(Refused("no account is named for the step to act as".into()));
    }

    let standing = self.call(Method::GET, &format!("/users/{}", self.key), None).await?;
    self.administrator = standing["administrator"] == true;

    Ok(self)
  }

  /// The service the data root's `env/web-verbs.env` names (docs/verbs.md, 「The two roads」), acting as `account`.
  pub async fn from_data_root(data_root: &Path, account: &str) -> Result<Self, Refused> {
    let env = VerbsEnv::read(data_root)?;

    Web::as_owner(&env.address, &env.token, account.trim())
      .keyed(env.agency_key)
      .standing()
      .await
  }

  /// The same, calling under `agency_key` and once more under the token where the service refuses the key.
  pub fn keyed(mut self, agency_key: Option<String>) -> Self {
    self.agency_key = agency_key;
    self
  }

  /// The service at `address` under `token`, acting as the account `owner` names and claiming no role, so each
  /// route judges the call as that person's own.
  pub fn as_owner(address: &str, token: &str, owner: &str) -> Self {
    let address = address.trim_end_matches('/').to_owned();

    Web {
      http: bmo_app_transport::apply(reqwest::Client::builder(), &address)
        .build()
        .expect("a client with no TLS always builds"),
      address,
      token: token.to_owned(),
      agency_key: None,
      key: owner.to_owned(),
      administrator: false,
    }
  }

  /// The account the verbs act as, the user id `Owner-Key` names.
  pub fn acting_as(&self) -> &str {
    &self.key
  }

  /// One call of the service's route, as the account the verbs act as; its answer, or its refusal in words.
  pub async fn call(&self, method: Method, path: &str, body: Option<Value>) -> Result<Value, Refused> {
    let mut request = self.http.request(method.clone(), format!("{}{path}", self.address));

    if !self.key.is_empty() {
      request = request.header("owner-key", &self.key);
    }
    // The role is claimed only while the account service stands the user a platform administrator.
    if self.administrator {
      request = request.header("owner-role", "administrator");
    }
    if let Some(body) = body {
      request = request.json(&body);
    }

    let answer = crate::keyed::send(request, self.agency_key.as_deref(), &self.token)
      .await
      .map_err(|why| Refused(format!("the account service did not answer {method} {path}: {why}")))?;
    let status = answer.status();
    let bytes = answer.bytes().await.unwrap_or_default();
    let said: Value = if bytes.is_empty() {
      Value::Null
    } else {
      serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };

    if status.is_success() {
      return Ok(if said.is_null() { json!({ "done": true }) } else { said });
    }

    let code = said["code"].as_str().unwrap_or("failed");
    let why = said["error"].as_str().unwrap_or("no reason given");

    Err(Refused(format!(
      "the account service refused {method} {path} ({} {code}): {why}",
      status.as_u16()
    )))
  }

  /// A call of a noun's step: a refusal of the service carries who may act and where.
  pub async fn ask(
    &self,
    noun: &dyn Noun,
    method: Method,
    path: &str,
    body: Option<Value>,
  ) -> Result<Value, Refused> {
    self
      .call(method, path, body)
      .await
      .map_err(|Refused(why)| Refused(format!("{why}. {}", noun.who_may())))
  }
}

/// The data root a call reads: `BMO_DATA_DIR`, else the deployment's own under the home folder, refused where
/// neither is set.
pub fn data_root() -> Result<PathBuf, Refused> {
  std::env::var_os("BMO_DATA_DIR")
    .filter(|root| !root.is_empty())
    .map(PathBuf::from)
    .or_else(|| {
      std::env::var_os("HOME")
        .filter(|home| !home.is_empty())
        .map(|home| PathBuf::from(home).join(".local/share/bmo/data"))
    })
    .ok_or_else(|| {
      Refused("neither BMO_DATA_DIR nor HOME is set, so the data root is not known".to_owned())
    })
}

/// A list field's members changed one at a time: each added member put last, or at its `place` counted from 1, and each removed one taken out by the key `key_of` reads; refused where a member added stands already or a
/// member removed does not.
pub fn changed_list(
  noun: &dyn Noun,
  field: &str,
  mut members: Vec<Value>,
  ask: &Ask,
  key_of: impl Fn(&Value) -> String,
) -> Result<Vec<Value>, Refused> {
  for removed in Ask::members(&ask.remove, field) {
    let key = key_of(&removed);
    let before = members.len();

    members.retain(|member| key_of(member) != key);
    if members.len() == before {
      return Err(Refused::asked(format!(
        "{field} holds no {key}: `{} show` shows what it holds",
        noun.command()
      )));
    }
  }

  for added in Ask::members(&ask.add, field) {
    let key = key_of(&added);

    if members.iter().any(|member| key_of(member) == key) {
      return Err(Refused::asked(format!(
        "{field} holds {key} already: --remove {field}={key} takes it out",
      )));
    }

    let place = added.get("place").and_then(Value::as_u64).map(|place| place as usize);
    let mut added = added;
    if let Some(object) = added.as_object_mut() {
      object.remove("place");
    }

    match place {
      Some(place) if place >= 1 && place <= members.len() => members.insert(place - 1, added),
      _ => members.push(added),
    }
  }

  Ok(members)
}

/// A member's key: the text of a string or a number, or the `field` of an object.
pub fn member_key(member: &Value, field: &str) -> String {
  match member {
    Value::String(text) => text.clone(),
    Value::Number(number) => number.to_string(),
    Value::Object(object) => object.get(field).map(|key| member_key(key, field)).unwrap_or_default(),
    other => other.to_string(),
  }
}

/// The fields of `ask.set` among `fields`, as one object.
pub fn picked(ask: &Ask, fields: &[&str]) -> Map<String, Value> {
  ask
    .set
    .iter()
    .filter(|(field, _)| fields.contains(&field.as_str()))
    .map(|(f, v)| (f.clone(), v.clone()))
    .collect()
}

/// The lines of `env/web-verbs.env` for the service `settings` stand, with the console's public address where
/// `NUXT_PUBLIC_CONSOLE_ADDRESS` names one (docs/verbs.md, 「The two roads」), or why
/// they name none.
pub fn env_lines(settings: &crate::settings::Settings) -> Result<String, String> {
  let token = settings
    .server
    .token
    .as_deref()
    .filter(|token| !token.trim().is_empty())
    .ok_or("the settings name no `server.token` for the verbs to call the service with")?;

  let console = std::env::var(CONSOLE_SETTING).ok().map(|console| console.trim().to_owned());
  let console = match console.filter(|console| !console.is_empty()) {
    Some(console) => format!("{CONSOLE_KEY}={console}\n"),
    None => String::new(),
  };

  Ok(format!("{ADDRESS_KEY}={}\n{TOKEN_KEY}={token}\n{console}", settings.server.address()))
}

/// `env/web-verbs.env` written whole beside the store's other files, mode 600, through a hidden file moved onto
/// the name so no reader meets half of it.
pub fn write_env(folder: &Path, lines: &str) -> std::io::Result<PathBuf> {
  use std::io::Write as _;
  use std::os::unix::fs::OpenOptionsExt as _;

  std::fs::create_dir_all(folder)?;
  let path = folder.join(ENV_FILE);
  let hidden = folder.join(format!(".{ENV_FILE}.{}", std::process::id()));
  let mut file = std::fs::OpenOptions::new()
    .write(true)
    .create(true)
    .truncate(true)
    .mode(0o600)
    .open(&hidden)?;

  file.write_all(lines.as_bytes())?;
  file.sync_all()?;
  std::fs::rename(&hidden, &path)?;

  Ok(path)
}
