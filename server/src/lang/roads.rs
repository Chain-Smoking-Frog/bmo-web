//! What the service says of itself where a person reads it (`lang/<language>/roads.yaml`), each line with the
//! `{name}` marks its file names.

use serde::Deserialize;

/// The service's own lines.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoadWords {
  pub service: Service,
}

/// The lines the service says as itself rather than in the chat agent's voice, kept as fixed lines and drawn as system
/// lines, so none opens with a mark.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Service {
  pub stopping: Stopping,
}

/// What the service says as it stops.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stopping {
  pub deploying: String,
  pub items: String,
  pub restarting: String,
}

crate::part!(pub ROAD_WORDS: RoadWords = "roads");
