//! The mark every secret the service issues begins with (docs/accounts.md, 「Account security」): a phone's key,
//! an account link's token, a sign-in ticket, a remembered browser's token and a desktop pairing's id are each
//! written as the mark followed by their random part, so the platform's secret shapes (bmo-chat's
//! `secret-shapes`, the `sk-key` shape) know them by their start alone. Every reader looks such a secret up or
//! compares it whole, so one issued before the mark, bare, still answers.

use rand::RngCore;

/// The mark, ahead of a secret's random part.
pub const MARK: &str = "sk-bmo-";

/// A secret as it is issued: the mark, then `random`, which keeps to letters, digits, `_` and `-`.
pub fn marked(random: &str) -> String {
  format!("{MARK}{random}")
}

/// 24 random bytes in hex, for the secrets that carry no mark.
pub(crate) fn unmarked() -> String {
  let mut bytes = [0u8; 24];

  rand::rng().fill_bytes(&mut bytes);
  bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
