//! A call this service makes on another unit: under its own key, and once more under the token the settings name
//! where that unit refuses the key (docs/accounts.md, 「Where it answers」).

use std::path::Path;

use reqwest::{RequestBuilder, Response};

use crate::callers::FOLDER;

/// The key this service calls under, `env/identity/web.token` of the data root; none where the file does not stand,
/// cannot be read or is empty.
pub fn own_key(data_root: &Path) -> Option<String> {
  key_of(data_root, "web")
}

/// The key `env/identity/<namespace>.token` of the data root holds, under the same rule as the service's own.
pub(crate) fn key_of(data_root: &Path, namespace: &str) -> Option<String> {
  let key = std::fs::read_to_string(data_root.join(FOLDER).join(format!("{namespace}.token"))).ok()?;
  let key = key.trim();

  (!key.is_empty()).then(|| key.to_owned())
}

/// `request`, which carries no bearer yet, sent under `key`, and under `token` where no key is held or the unit
/// refuses the key 401 or 403; the answer of the last call stands.
pub(crate) async fn send(
  request: RequestBuilder,
  key: Option<&str>,
  token: &str,
) -> Result<Response, reqwest::Error> {
  let Some(key) = key else {
    return request.bearer_auth(token).send().await;
  };
  let again = request.try_clone();
  let answer = request.bearer_auth(key).send().await?;

  match again {
    Some(again) if matches!(answer.status().as_u16(), 401 | 403) => again.bearer_auth(token).send().await,
    _ => Ok(answer),
  }
}
