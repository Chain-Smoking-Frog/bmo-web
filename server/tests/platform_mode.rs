//! The platform mode (docs/accounts.md, 「The platform mode」): the data root's `env/platform-mode` read as the
//! service starts, a missing file or any other word judged as console mode, and `standalone` refusing the start,
//! since the console stands in console mode alone.

use std::path::Path;

use bmo_web_server::platform_mode::{Mode, console_stands, read_mode};

fn kept(root: &Path, text: &str) {
  std::fs::create_dir_all(root.join("env")).unwrap();
  std::fs::write(root.join("env/platform-mode"), text).unwrap();
}

#[test]
fn the_mode_file_reads_its_two_words_and_anything_else_as_console_mode_said() {
  let root = tempfile::tempdir().unwrap();

  let (mode, note) = read_mode(root.path());
  assert_eq!(mode, Mode::Console);
  assert!(note.unwrap().contains("env/platform-mode"));

  kept(root.path(), "standalone\n");
  assert_eq!(read_mode(root.path()), (Mode::Standalone, None));

  kept(root.path(), " console\n");
  assert_eq!(read_mode(root.path()), (Mode::Console, None));

  for word in ["", "Standalone", "personal"] {
    kept(root.path(), word);
    let (mode, note) = read_mode(root.path());

    assert_eq!(mode, Mode::Console, "{word:?}");
    assert!(note.unwrap().contains("console mode"), "{word:?}");
  }
}

#[test]
fn the_console_refuses_to_start_in_standalone_mode_alone() {
  let root = tempfile::tempdir().unwrap();

  assert!(console_stands(root.path()).unwrap().is_some());

  kept(root.path(), "console\n");
  assert_eq!(console_stands(root.path()), Ok(None));

  kept(root.path(), "standalone\n");
  assert!(console_stands(root.path()).unwrap_err().contains("does not run in standalone mode"));
}
