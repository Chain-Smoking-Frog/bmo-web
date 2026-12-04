//! How this service takes a picture it keeps and hands it back (docs/accounts.md, 「A person's BMO profile」 and
//! 「A unit's picture」): the bytes as they are, a PNG, JPEG, WebP or GIF of at most 10 MB, answered with their type.

use axum::body::Bytes;
use axum::extract::rejection::{BytesRejection, FailedToBufferBody};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};

use crate::Refusal;

/// The most bytes a picture may hold.
pub const PICTURE_MOST: usize = 10 * 1024 * 1024;

/// The type of a picture's bytes, read off their first bytes: a PNG, JPEG, WebP or GIF, or none.
pub fn picture_type(bytes: &[u8]) -> Option<&'static str> {
  if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
    Some("image/png")
  } else if bytes.starts_with(b"\xff\xd8\xff") {
    Some("image/jpeg")
  } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
    Some("image/gif")
  } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
    Some("image/webp")
  } else {
    None
  }
}

/// A picture sent as the request's body, with its type; refused where it is no picture or larger than 10 MB.
pub fn picture_in(body: Result<Bytes, BytesRejection>) -> Result<(Vec<u8>, &'static str), Refusal> {
  let bytes = body.map_err(|why| match why {
    BytesRejection::FailedToBufferBody(FailedToBufferBody::LengthLimitError(_)) => {
      Refusal::new(StatusCode::PAYLOAD_TOO_LARGE, format!("a picture holds at most {PICTURE_MOST} bytes"))
        .coded("picture-too-large")
    }
    other => Refusal::bad(format!("the picture does not read: {}", other.body_text())),
  })?;
  let kind = picture_type(&bytes).ok_or_else(|| {
    Refusal::bad("the bytes are no PNG, JPEG, WebP or GIF picture").coded("not-a-picture")
  })?;

  Ok((bytes.to_vec(), kind))
}

/// A picture's bytes answered with their type.
pub fn picture_answer(bytes: Vec<u8>, kind: String) -> Response {
  ([(header::CONTENT_TYPE, kind)], bytes).into_response()
}
