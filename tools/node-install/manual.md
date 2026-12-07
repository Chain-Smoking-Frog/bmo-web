# The node install line

`bmo/node_install_command` makes a node install for the person this session stands for and answers two one-line
installs: one for Linux or WSL (bash), one for Windows (PowerShell or the command prompt). It takes no arguments.

- Use it when the person asks how to install Jake on their PC, or to add their PC as a node of their own.
- Hand them both lines as code blocks, in their language, saying which runs where. The lines carry an install code
  alone, never a secret, so they may be shown in the room.
- A line works for one PC and stays open for 24 hours. Once it has run, the PC attaches to the hub under a name
  that is the person's, and the console sets it as their node on its own: nothing is registered, linked or typed
  by hand.
- A line run after it closed says so; call the tool again for a fresh one.
- A session that stands for no person's account, such as a unit's supervisor, is refused; the person presses Add
  node in the console's settings, under the machine section, instead.
