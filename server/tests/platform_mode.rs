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

/// The `platform-mode` step this repository's deployment runs before the flip, as its declaration carries it.
fn deploy_step() -> String {
  let declaration =
    std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../testbed.toml")).unwrap();
  let declared: toml::Value = toml::from_str(&declaration).unwrap();
  let steps = declared["deploy"]["step"].as_array().expect("the declaration's deploy steps");
  let step = steps
    .iter()
    .find(|step| step["id"].as_str() == Some("platform-mode"))
    .expect("the platform-mode step");
  assert_eq!(
    step["phase"].as_str(),
    Some("before-flip"),
    "written before any unit of the release starts"
  );
  step["command"].as_str().expect("the step's command").to_owned()
}

/// The step run over the data root `root`, as a deployment runs it.
fn deployed(root: &std::path::Path) {
  let ran = std::process::Command::new("sh")
    .arg("-c")
    .arg(deploy_step())
    .env("BMO_DATA_DIR", root)
    .stdin(std::process::Stdio::null())
    .status()
    .expect("the step runs");
  assert!(ran.success(), "the step ended {ran}");
}

/// A deployment writes the mode the install input declares by default, `console`, where the data root holds no
/// word for it, so no unit starts on a value nobody wrote; a word written there is left as it stands.
#[test]
fn a_deployment_writes_the_declared_mode_where_none_stands_and_keeps_a_written_one() {
  let scratch = tempfile::tempdir().unwrap();
  let root = scratch.path();
  let file = root.join("env/platform-mode");
  let _ = std::fs::remove_dir_all(root.join("env"));

  deployed(root);
  assert_eq!(std::fs::read_to_string(&file).unwrap(), "console\n", "a fresh data root");
  assert_eq!(read_mode(root).0, Mode::Console);

  std::fs::write(&file, " \n").unwrap();
  deployed(root);
  assert_eq!(std::fs::read_to_string(&file).unwrap(), "console\n", "a file holding no word");

  std::fs::write(&file, "standalone\n").unwrap();
  deployed(root);
  assert_eq!(std::fs::read_to_string(&file).unwrap(), "standalone\n", "a written word stands");
  assert_eq!(read_mode(root).0, Mode::Standalone);
  drop(scratch);
}
