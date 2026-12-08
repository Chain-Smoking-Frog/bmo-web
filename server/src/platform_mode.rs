//! The platform mode (docs/accounts.md, 「The platform mode」): the one start setting that says whether the units
//! judge permissions, `console` where BMO is used with this console and `standalone` where the units run without
//! it. The install keeps it as a bare word in the data root's `env/platform-mode`. The account service is the
//! console's own, so it stands in console mode alone: it reads the file once as it starts and refuses to start where
//! the file says `standalone`.

use std::path::{Path, PathBuf};

/// The file under the data root the mode is kept in.
pub const MODE_FILE: &str = "env/platform-mode";

/// How a unit judges permissions.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
  /// No console stands and nothing is judged.
  Standalone,
  /// Used with the console: only an explicit relation allows.
  Console,
}

/// The mode file's place under a data root.
pub fn mode_file(data_root: &Path) -> PathBuf {
  data_root.join(MODE_FILE)
}

/// The mode a data root's file says, and the line to log where the file did not name a mode: `standalone` and
/// `console` as written, the text trimmed; a missing, unreadable or empty file, or any other word, is console mode.
pub fn read_mode(data_root: &Path) -> (Mode, Option<String>) {
  let file = mode_file(data_root);
  let held = std::fs::read_to_string(&file);

  match held.as_deref().map(str::trim) {
    Ok("standalone") => (Mode::Standalone, None),
    Ok("console") => (Mode::Console, None),
    Ok(other) => (
      Mode::Console,
      Some(format!(
        "{} names no platform mode (`{other}`), so permissions are judged as in console mode",
        file.display()
      )),
    ),
    Err(why) => (
      Mode::Console,
      Some(format!(
        "{} cannot be read ({}), so permissions are judged as in console mode",
        file.display(),
        why.kind()
      )),
    ),
  }
}

/// Whether the console's account service stands on a data root: refused, saying why, where its mode file says
/// `standalone`, since the console does not run in standalone mode. The line to log where the file named no mode
/// is answered with the standing.
pub fn console_stands(data_root: &Path) -> Result<Option<String>, String> {
  match read_mode(data_root) {
    (Mode::Standalone, _) => Err(format!(
      "the console does not run in standalone mode, which {} names; the console's units judge permissions in \
       console mode alone",
      mode_file(data_root).display()
    )),
    (Mode::Console, note) => Ok(note),
  }
}
