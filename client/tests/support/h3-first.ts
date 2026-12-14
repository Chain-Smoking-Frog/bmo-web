// The tests' compiler configuration maps `h3` to its folder, so Bun loads its CommonJS build for a test's own imports
// beside the ES build the app's files load. The CommonJS build requires `uncrypto`, which fails where the other copy
// is loading that module at the same moment; loaded here first, it is in place before any test file.
import "h3";
