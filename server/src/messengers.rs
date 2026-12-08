//! A person's messenger accounts (docs/accounts.md, 「A person's messenger accounts」): the chat services an
//! organisation lets its people use, on the delegation chain as `chat.services`, and, for each service a person
//! is let use, the messenger account they use there, their own login or the one already signed in on a node they
//! reach, kept at their own link of the service's `chat.<service>.account`. The service judges an account's value
//! before the chain keeps it, so no account stands for a service the person is not let use. A node service a unit
//! declared (`crate::node_services`) stands among them as a service read through a node alone, reading no room.

use std::collections::HashMap;

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::get;
use bmo_web_client::{
  ChainKind, ChainLevel, ChainMode, ChainPersonWriter, ChainShape, Messenger, MessengerAccount as Account,
  MessengerNode, MessengerSet, Messengers,
};
use serde_json::{Value, json};

use sea_orm::ConnectionTrait;

use crate::agency::PersonNode;
use crate::chain::{Link, Subject};
use crate::readers::{Reader, reader};
use crate::receiver::{ChatService, Receiver};
use crate::routes::{Answer, Body, user_in};
use crate::units::{company_of, unit_of_user};
use crate::{Refusal, Service};

/// The kind that names the chat services the links below may use.
pub const SERVICES_KIND: &str = "chat.services";

/// The kind a person's messenger account on `service` is kept under.
pub fn account_key(service: &str) -> String {
  format!("chat.{service}.account")
}

/// The chat services the links below may use, out of those the receiver lists, every one where nothing narrows them.
pub fn services_kind(choices: Vec<String>) -> ChainKind {
  let default = Value::Array(choices.iter().cloned().map(Value::String).collect());

  ChainKind {
    key: SERVICES_KIND.to_owned(),
    declared_by: crate::UNIT.to_owned(),
    description: "The chat services the links below may use, narrowing the services offered above them."
      .to_owned(),
    shape: ChainShape::Keys,
    choices,
    mode: ChainMode::Narrowing,
    default: Some(default),
    rules: true,
    levels: vec![ChainLevel::Platform, ChainLevel::Unit],
    unit_permission: crate::units::HEADS.to_owned(),
    person_writer: ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  }
}

/// A person's messenger account on one chat service, kept at their own link and written by this service alone.
pub fn account_kind(service: &str) -> ChainKind {
  ChainKind {
    key: account_key(service),
    declared_by: crate::UNIT.to_owned(),
    description: format!(
      "The messenger account a person uses on {service}: their own login, or their node's."
    ),
    shape: ChainShape::Json,
    choices: vec![],
    mode: ChainMode::Nearest,
    default: None,
    rules: false,
    levels: vec![ChainLevel::Person],
    unit_permission: crate::units::HEADS.to_owned(),
    person_writer: ChainPersonWriter::Both,
    person_raises: false,
    titles: Default::default(),
  }
}

/// A service a person may set a messenger account on: a chat service the receiver lists, or a node service a unit
/// declared, read through a node alone, shown by the name its declaration gives and reading no room.
pub struct Listed {
  pub chat: ChatService,
  pub label: Option<String>,
  pub reads_rooms: bool,
  /// The node an account read through a node connects from where it names none.
  pub unnamed: Unnamed,
}

/// Which of a person's nodes an account read through a node takes where it names none: a chat service's takes the
/// node agency marks their default, else the first they reach; a node service's their own machine alone, the one the
/// unit reading it reads on where the person set nothing, so a person with none chooses one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unnamed {
  Default,
  Own,
}

impl Unnamed {
  fn pick(self, nodes: &[PersonNode]) -> Option<&PersonNode> {
    match self {
      Self::Default => nodes.iter().find(|one| one.default).or_else(|| nodes.first()),
      Self::Own => nodes.iter().find(|one| one.own),
    }
  }
}

impl Listed {
  fn key(&self) -> &str {
    &self.chat.key
  }
}

/// The kinds declared for the services listed now: their offer and an account kind for each.
async fn declared(service: &Service) -> Result<Vec<Listed>, Refusal> {
  declare(&service.db, service.receiver.as_ref()).await
}

async fn declare<C: ConnectionTrait>(db: &C, receiver: &dyn Receiver) -> Result<Vec<Listed>, Refusal> {
  let services = services(db, receiver).await?;
  let keys: Vec<String> = services.iter().map(|one| one.key().to_owned()).collect();

  crate::chain::declare(db, &services_kind(keys)).await?;

  for one in &services {
    crate::chain::declare(db, &account_kind(one.key())).await?;
  }

  Ok(services)
}

/// Every service a person may set an account on: the chat services the receiver lists, then each node service
/// declared whose key no chat service holds.
async fn services<C: ConnectionTrait>(db: &C, receiver: &dyn Receiver) -> Result<Vec<Listed>, Refusal> {
  let mut listed: Vec<Listed> = chat_services(receiver)
    .await?
    .into_iter()
    .map(|chat| Listed {
      chat,
      label: None,
      reads_rooms: true,
      unnamed: Unnamed::Default,
    })
    .collect();

  for declared in crate::node_services::list(db).await? {
    if listed.iter().any(|one| one.key() == declared.key) {
      continue;
    }

    listed.push(Listed {
      chat: ChatService {
        key: declared.key,
        registration: None,
        node_probe: declared.node_probe,
        sign_in: None,
        account_ways: vec!["node".to_owned()],
      },
      label: Some(declared.label),
      reads_rooms: false,
      unnamed: Unnamed::Own,
    });
  }

  Ok(listed)
}

/// The key the receiver names the road it keeps itself by: the record every room stands on, which is no chat service
/// and on which nobody holds a messenger account.
pub const RECORD_ROAD: &str = "record";

/// The chat services the receiver lists, its own record road left out (docs/accounts.md, 「A person's messenger
/// accounts」).
async fn chat_services(receiver: &dyn Receiver) -> Result<Vec<crate::receiver::ChatService>, Refusal> {
  Ok(
    receiver
      .chat_services()
      .await?
      .into_iter()
      .filter(|one| one.key != RECORD_ROAD)
      .collect(),
  )
}

/// The kinds of the chat services the receiver lists, declared as the service stands, so a unit's head may narrow
/// them before anyone reads their messenger accounts; a receiver that cannot be asked then leaves them to the first
/// read, and the journal says so.
pub async fn declare_at_start<C: ConnectionTrait>(db: &C, receiver: &dyn Receiver) {
  // A receiver that lists no chat service and no node service declared give the setting nothing to choose among, so
  // nothing is declared.
  match services(db, receiver).await {
    Ok(services) if services.is_empty() => {}
    Ok(_) => {
      if let Err(why) = declare(db, receiver).await {
        eprintln!(
          "bmo-web-server: the chat services' chain kinds were not declared as the service stood: {why}"
        );
      }
    }
    Err(why) => {
      eprintln!(
        "bmo-web-server: the chat services' chain kinds wait for the first read of messenger accounts: {why}"
      );
    }
  }
}

/// The chat services a person is let use, as the chain resolves them for them.
async fn offered(service: &Service, user: i32) -> Result<Vec<String>, Refusal> {
  let kind = crate::chain::kind(&service.db, SERVICES_KIND).await?;
  let (_, resolved) = crate::chain::resolve(&service.db, &kind, Subject::Person(user)).await?;

  Ok(
    resolved
      .value
      .as_ref()
      .and_then(Value::as_array)
      .into_iter()
      .flatten()
      .filter_map(|key| key.as_str().map(str::to_owned))
      .collect(),
  )
}

/// Every chat service the receiver lists, with whether the person is let use it, the account they set there and,
/// among the nodes they reach where those were read, the one an account naming none would connect from.
pub async fn messengers(
  service: &Service,
  user: i32,
  reached: Option<&[PersonNode]>,
) -> Result<Vec<Messenger>, Refusal> {
  let services = declared(service).await?;
  let offered = offered(service, user).await?;
  let mut listed = Vec::new();

  for one in services {
    let kind = crate::chain::kind(&service.db, &account_key(one.key())).await?;
    let (_, resolved) = crate::chain::resolve(&service.db, &kind, Subject::Person(user)).await?;
    let chat = one.chat;

    listed.push(Messenger {
      offered: offered.contains(&chat.key),
      account: resolved.value.and_then(|value| serde_json::from_value(value).ok()),
      registration: chat.registration,
      sign_in: chat.sign_in,
      account_ways: chat.account_ways,
      label: one.label,
      reads_rooms: one.reads_rooms,
      starts_on: reached.and_then(|nodes| one.unnamed.pick(nodes)).map(|node| node.node.clone()),
      service: chat.key,
    });
  }

  Ok(listed)
}

/// A person's account on a chat service set, refused `not-offered` where the chain does not let them use it and
/// `unknown-service` for a service neither the receiver lists nor a unit declared; the account as kept, an account read through a node
/// naming the node taken, or none where it was taken away.
pub async fn set(
  service: &Service,
  user: i32,
  chat: &str,
  account: Option<&Account>,
  by: i32,
) -> Result<Option<Account>, Refusal> {
  let services = declared(service).await?;

  if !services.iter().any(|one| one.key() == chat) {
    return Err(Refusal::bad(format!("no chat service is named {chat}")).coded("unknown-service"));
  }

  if account.is_some() && !offered(service, user).await?.iter().any(|one| one == chat) {
    return Err(
      Refusal::forbidden(format!(
        "{chat} is not among the chat services this person's organisation lets them use; a head of their unit lets it on the chat services setting"
      ))
      .coded("not-offered"),
    );
  }

  // A way the service does not read an account by is refused; a service naming no way reads both.
  if let Some(account) = account {
    let ways = services
      .iter()
      .find(|one| one.key() == chat)
      .map(|one| one.chat.account_ways.clone())
      .unwrap_or_default();
    let way = match account.mode {
      bmo_web_client::MessengerMode::Own => "own",
      bmo_web_client::MessengerMode::Node => "node",
    };

    if !ways.is_empty() && !ways.iter().any(|one| one == way) {
      return Err(Refusal::bad(format!("{chat} reads no account by the way `{way}`")).coded("bad-mode"));
    }
  }

  // An account read through a node names one the person reaches, the service's own pick where it names none, and asks that
  // node holds the service's app (its declared probe): a node that answers that it does not is refused, saying what
  // to install, and one that cannot be asked is not.
  let account = match account {
    Some(account) if account.mode == bmo_web_client::MessengerMode::Node => {
      let unnamed = services
        .iter()
        .find(|one| one.key() == chat)
        .map_or(Unnamed::Default, |one| one.unnamed);
      let node = connecting(&reached(service, user).await?, account.node.as_deref(), unnamed)?;

      if let Some(probe) = services
        .iter()
        .find(|one| one.key() == chat)
        .and_then(|one| one.chat.node_probe.clone())
        && service.node_probe.holds(&node, user, &probe).await == Some(false)
      {
        return Err(
          Refusal::new(
            StatusCode::CONFLICT,
            format!(
              "{chat} reads the account through {}, which the node {node} does not hold",
              probe.missing
            ),
          )
          .coded("not-installed"),
        );
      }

      Some(Account {
        node: Some(node),
        ..account.clone()
      })
    }
    Some(account) => Some(Account {
      node: None,
      ..account.clone()
    }),
    None => None,
  };

  let value = account.as_ref().map(|account| json!(account));
  let kind = crate::chain::kind(&service.db, &account_key(chat)).await?;

  crate::chain::put_value(&service.db, &kind, Link::Person(user), value.as_ref(), Some(by)).await?;

  // The save stands; tell the receiver now so the chat service re-reads the accounts list and applies it at once.
  // A receiver that does not answer is not a refusal of the save, which stands, so the word is best-effort.
  if let Err(refusal) = service.receiver.notify_messenger_changed(chat).await {
    eprintln!(
      "the word that the messenger accounts changed was not told to the receiver: {}",
      refusal.detail
    );
  }

  Ok(account)
}

/// The nodes a person reaches, which an account of theirs read through a node may connect from, as agency's records
/// name them: their own machine first, then the nodes they co-own, then those designated to them, each group by name;
/// refused where those records cannot be read.
async fn reached(service: &Service, user: i32) -> Result<Vec<PersonNode>, Refusal> {
  let mut nodes = service.agency.person_nodes(&user.to_string()).await?;

  nodes.sort_by(|one, other| standing(one).cmp(&standing(other)).then_with(|| one.node.cmp(&other.node)));

  Ok(nodes)
}

/// Where a record stands among a person's nodes: their own machine, a node they co-own, a node designated to them.
fn standing(record: &PersonNode) -> u8 {
  match (record.own, record.co_owned) {
    (true, _) => 0,
    (false, true) => 1,
    (false, false) => 2,
  }
}

/// The nodes a person reaches as the list answers them, each by the label the node service keeps for it, else its
/// name; none where agency's records of them could not be read, so no account's node is taken for one not reached.
fn listed_nodes(
  nodes: Option<&[PersonNode]>,
  labels: Option<HashMap<String, String>>,
) -> Option<Vec<MessengerNode>> {
  let labels = labels.unwrap_or_default();

  Some(
    nodes?
      .iter()
      .cloned()
      .map(|record| MessengerNode {
        label: labels.get(&record.node).cloned().unwrap_or_else(|| record.node.clone()),
        node: record.node,
        default: record.default,
      })
      .collect(),
  )
}

/// The node an account read through a node connects from: the one it names, which the person must reach, else the one
/// its service picks (`Unnamed`); refused `not-your-node` for a node they do not reach and `no-node` where they reach
/// none.
fn connecting(nodes: &[PersonNode], named: Option<&str>, unnamed: Unnamed) -> Result<String, Refusal> {
  if let Some(named) = named.map(str::trim).filter(|named| !named.is_empty()) {
    return match nodes.iter().find(|one| one.node == named) {
      Some(one) => Ok(one.node.clone()),
      None => Err(
        Refusal::new(StatusCode::CONFLICT, format!("the node {named} is none the person reaches"))
          .coded("not-your-node"),
      ),
    };
  }

  unnamed.pick(nodes).map(|one| one.node.clone()).ok_or_else(|| {
    Refusal::new(
      StatusCode::CONFLICT,
      "the account names no node and the service takes none of the person's for it",
    )
    .coded("no-node")
  })
}

// The person a call reads or writes the messenger accounts of: the reader themself, and the platform
// administrator anyone of his own company or of a company that made him a head of its own unit.
async fn whose(service: &Service, headers: &HeaderMap, user: &str) -> Result<(i32, i32), Refusal> {
  let reader = reader(&service.db, headers).await?;
  let user = user_in(user)?;

  if reader.user != user && !(reader.administrator && reaches(service, &reader, user).await?) {
    return Err(Refusal::forbidden("a person's messenger accounts are their own to read and set"));
  }

  Ok((user, reader.user))
}

/// Whether the reader reaches the company a person stands in. A person standing in no unit, or in one no
/// company holds, is reached by nobody beside themselves.
async fn reaches(service: &Service, reader: &Reader, user: i32) -> Result<bool, Refusal> {
  let Some(home) = unit_of_user(&service.db, user).await? else {
    return Ok(false);
  };

  match company_of(&service.db, home).await? {
    Some(company) => reader.reaches_company(&service.db, company).await,
    None => Ok(false),
  }
}

async fn list_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
) -> Answer<Messengers> {
  let (user, _) = whose(&service, &headers, &user).await?;
  let (reached, labels) = tokio::join!(reached(&service, user), service.agency.node_labels());
  let reached = reached
    .inspect_err(|refusal| {
      eprintln!("the nodes person {user} reaches could not be read: {}", refusal.detail)
    })
    .ok();

  Ok(Json(Messengers {
    items: messengers(&service, user, reached.as_deref()).await?,
    nodes: listed_nodes(reached.as_deref(), labels),
  }))
}

async fn put_route(
  State(service): State<Service>,
  Path((user, chat)): Path<(String, String)>,
  headers: HeaderMap,
  Body(account): Body<Account>,
) -> Answer<MessengerSet> {
  let (user, by) = whose(&service, &headers, &user).await?;

  let account = set(&service, user, &chat, Some(&account), by).await?.unwrap_or(account);

  Ok(Json(MessengerSet {
    service: chat,
    account,
  }))
}

async fn delete_route(
  State(service): State<Service>,
  Path((user, chat)): Path<(String, String)>,
  headers: HeaderMap,
) -> Result<StatusCode, Refusal> {
  let (user, by) = whose(&service, &headers, &user).await?;

  set(&service, user, &chat, None, by).await?;

  Ok(StatusCode::NO_CONTENT)
}

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/{user}/messengers", get(list_route))
    .route("/users/{user}/messengers/{service}", axum::routing::put(put_route).delete(delete_route))
}
