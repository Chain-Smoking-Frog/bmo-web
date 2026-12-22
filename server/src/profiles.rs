//! A user's profile (docs/accounts.md, 「Users and senders」; docs/boundary.md, 「Users and senders」): the
//! person's name, job title, rank, duty, contact details and profile message an account keeps, read and written
//! whole but for the rank, the duty and the message, which a write leaves as they stand where it does not name
//! them. Its holder or an platform
//! administrator keeps it, as sumida holds the user the call names in `Owner-Key`; any other login is
//! refused before a row is read or written.

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::routing::get;
use bmo_web_client::{ProfileAsk, UserProfile};

use crate::routes::{Answer, Body, user_in};
use crate::{Refusal, Service};

/// Whether the call is made by the account's holder or a platform administrator, as sumida holds the user the call
/// names. The key and the path are read as the same whole number the service names a user by.
async fn allowed(service: &Service, headers: &HeaderMap, user: i32) -> Result<(), Refusal> {
  if crate::readers::actor(headers) == Some(user)
    || crate::readers::administers(&service.db, headers).await?
  {
    Ok(())
  } else {
    Err(Refusal::forbidden(
      "a profile is its account's holder's or an administrator's: the call names neither",
    ))
  }
}

/// A user's profile, every field empty where the account keeps none.
async fn read(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
) -> Answer<UserProfile> {
  let user = user_in(&user)?;

  allowed(&service, &headers, user).await?;

  Ok(Json(crate::users::profile_of(&service.db, user).await?))
}

/// A user's profile written whole; the answer is the profile as it now stands.
async fn write(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
  Body(profile): Body<ProfileAsk>,
) -> Answer<UserProfile> {
  let user = user_in(&user)?;

  allowed(&service, &headers, user).await?;
  crate::users::set_profile(&service.db, user, &profile).await?;

  Ok(Json(crate::users::profile_of(&service.db, user).await?))
}

/// The profile's routes, mounted with the service's own.
pub fn routes() -> Router<Service> {
  Router::new().route("/users/{user}/profile", get(read).post(write))
}
