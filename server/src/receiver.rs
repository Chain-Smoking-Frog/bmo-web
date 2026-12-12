//! What the service asks of the receiver (docs/boundary.md, 「Calls the server makes」): the leaders of a room and the
//! supervisors it names, its console members, and a member's rights over its people, which the entry check reads. The receiver keeps the rooms
//! and their members; the service reads none of them itself.

use axum::http::StatusCode;
use serde::Deserialize;

use crate::Refusal;

/// The rights a room member holds over its people, beside its membership, as the receiver keeps them.
#[derive(Clone, Copy, Debug, Default)]
pub struct MemberRights {
  pub let_in: bool,
  pub take_out: bool,
}

/// A chat service as the receiver lists it: its key, and the app registration it declares where it needs one.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq)]
pub struct ChatService {
  pub key: String,
  #[serde(default)]
  pub registration: Option<bmo_web_client::MessengerRegistration>,
  #[serde(default, rename = "nodeProbe")]
  pub node_probe: Option<bmo_web_client::ChatNodeProbe>,
  #[serde(default, rename = "signIn")]
  pub sign_in: Option<bmo_web_client::MessengerSignIn>,
  #[serde(default, rename = "accountWays")]
  pub account_ways: Vec<String>,
}

/// Who leads a room as the receiver answers it: the users who own a supervisor the room names, and the organisation
/// units it names leading it, where its answer names units.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Leadership {
  pub accounts: Vec<i32>,
  pub units: Option<Vec<i32>>,
}

/// The receiver, as the service asks it.
#[async_trait::async_trait]
pub trait Receiver: Send + Sync {
  /// The users who lead a room: those who own a supervisor the room names.
  async fn leaders_of(&self, room: i64) -> Result<Vec<i32>, Refusal>;

  /// Who leads a room, its accounts and, where the receiver's answer names them, its units.
  async fn leadership(&self, room: i64) -> Result<Leadership, Refusal> {
    Ok(Leadership {
      accounts: self.leaders_of(room).await?,
      units: None,
    })
  }

  /// The users the receiver holds among a room's console members.
  async fn members_of(&self, room: i64) -> Result<Vec<i32>, Refusal>;

  /// The rights `account` holds over the room's people. Silence where the receiver cannot answer them, which is no
  /// route, no row or no reply, and leaves the entry check on its baseline, as the console reads them too
  /// (`docs/boundary.md`, 「Gaps the console meets」).
  async fn member_rights(&self, room: i64, account: i32) -> MemberRights;

  /// The chat services a room may be on, by key, each with the app registration it declares, as the receiver lists
  /// its providers.
  async fn chat_services(&self) -> Result<Vec<ChatService>, Refusal> {
    Ok(vec![])
  }

  /// Tell the receiver at the moment a person's messenger account on `service` was set or removed, so the receiver
  /// tells that chat service and it re-reads the accounts list and applies it at once, with no periodic read. The
  /// default does nothing, for a receiver that names no chat service to tell.
  async fn notify_messenger_changed(&self, _service: &str) -> Result<(), Refusal> {
    Ok(())
  }
}

/// The receiver over HTTP, at its base address with its token.
pub struct ReceiverClient {
  base: String,
  token: String,
  key: Option<String>,
  http: reqwest::Client,
}

impl ReceiverClient {
  /// The same client calling under the service's own `key`, where one is held.
  #[must_use]
  pub fn keyed(mut self, key: Option<String>) -> Self {
    self.key = key;
    self
  }

  /// A client of the receiver at a plain `http:` base address; any other address is refused.
  pub fn new(base: &str, token: &str) -> Result<Self, String> {
    if !base.starts_with("http://") {
      return Err(format!("the receiver's address {base} is not an http: address"));
    }

    let base = base.trim_end_matches('/').to_owned();
    // The road is the base's: the receiver's socket where one answers beside the port of its address
    // on this machine, the address itself everywhere else.
    Ok(Self {
      http: bmo_app_transport::apply(reqwest::Client::builder(), &base)
        .build()
        .expect("a client with no TLS always builds"),
      base,
      token: token.to_owned(),
      key: None,
    })
  }
}

#[derive(Deserialize)]
struct Leaders {
  leaders: Vec<i64>,
  #[serde(default)]
  units: Option<Vec<i64>>,
}

#[derive(Deserialize)]
struct Accounts {
  accounts: Vec<Account>,
}

#[derive(Deserialize)]
struct Account {
  account: i64,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Rights {
  let_in: bool,
  take_out: bool,
}

fn unreached(call: &str, why: impl std::fmt::Display) -> Refusal {
  Refusal::new(StatusCode::BAD_GATEWAY, format!("the receiver did not answer {call}: {why}"))
}

impl ReceiverClient {
  /// One read of the receiver's, `call` naming it where the receiver does not answer.
  async fn read<T: serde::de::DeserializeOwned>(&self, path: &str, call: &str) -> Result<T, Refusal> {
    let answer =
      crate::keyed::send(self.http.get(format!("{}{path}", self.base)), self.key.as_deref(), &self.token)
        .await
        .map_err(|why| unreached(call, why))?;

    if !answer.status().is_success() {
      return Err(unreached(call, format!("it answered {}", answer.status())));
    }

    answer.json::<T>().await.map_err(|why| unreached(call, why))
  }

  /// Tell the receiver at the moment a person's messenger account on `service` was set or removed, so the
  /// receiver tells that chat service and it re-reads the accounts list and applies it at once. A receiver that
  /// does not answer is not a refusal of the save, which stands; the word is best-effort, for the service also
  /// re-reads where a call names an account the last list does not read.
  pub async fn notify_messenger_changed(&self, service: &str) -> Result<(), Refusal> {
    let answer = crate::keyed::send(
      self
        .http
        .post(format!("{}{}", self.base, "/messenger-changed"))
        .json(&serde_json::json!({ "service": service })),
      self.key.as_deref(),
      &self.token,
    )
    .await
    .map_err(|why| unreached("the word that the messenger accounts changed", why))?;

    if !answer.status().is_success() {
      return Err(unreached(
        "the word that the messenger accounts changed",
        format!("it answered {}", answer.status()),
      ));
    }

    Ok(())
  }
}

/// The users among a receiver's account numbers; a number no user can carry is none of them.
fn users(accounts: impl IntoIterator<Item = i64>) -> Vec<i32> {
  accounts.into_iter().filter_map(|account| i32::try_from(account).ok()).collect()
}

#[async_trait::async_trait]
impl Receiver for ReceiverClient {
  async fn leaders_of(&self, room: i64) -> Result<Vec<i32>, Refusal> {
    Ok(self.leadership(room).await?.accounts)
  }

  async fn leadership(&self, room: i64) -> Result<Leadership, Refusal> {
    let leaders = self.read::<Leaders>(&format!("/rooms/{room}/leaders"), "a room's leaders").await?;

    Ok(Leadership {
      accounts: users(leaders.leaders),
      units: leaders.units.map(users),
    })
  }

  async fn members_of(&self, room: i64) -> Result<Vec<i32>, Refusal> {
    let members = self.read::<Accounts>(&format!("/rooms/{room}/accounts"), "a room's members").await?;

    Ok(users(members.accounts.into_iter().map(|member| member.account)))
  }

  async fn member_rights(&self, room: i64, account: i32) -> MemberRights {
    let path = format!("/rooms/{room}/accounts/{account}/grants?by={account}");

    match self.read::<Rights>(&path, "a member's rights").await {
      Ok(rights) => MemberRights {
        let_in: rights.let_in,
        take_out: rights.take_out,
      },
      // No route for rights, no row, or no reply: the member holds nothing, and the baseline stands alone.
      Err(_) => MemberRights::default(),
    }
  }

  async fn chat_services(&self) -> Result<Vec<ChatService>, Refusal> {
    #[derive(Deserialize)]
    struct Providers {
      #[serde(default)]
      items: Vec<ChatService>,
    }

    Ok(self.read::<Providers>("/providers", "the chat services").await?.items)
  }

  async fn notify_messenger_changed(&self, service: &str) -> Result<(), Refusal> {
    ReceiverClient::notify_messenger_changed(self, service).await
  }
}

/// The receiver where the settings name none: no room has a leader, a member or a grant, so only the administrator
/// lets a person in.
pub struct NoReceiver;

#[async_trait::async_trait]
impl Receiver for NoReceiver {
  async fn leaders_of(&self, _room: i64) -> Result<Vec<i32>, Refusal> {
    Ok(vec![])
  }

  async fn members_of(&self, _room: i64) -> Result<Vec<i32>, Refusal> {
    Ok(vec![])
  }

  async fn member_rights(&self, _room: i64, _account: i32) -> MemberRights {
    MemberRights::default()
  }
}
