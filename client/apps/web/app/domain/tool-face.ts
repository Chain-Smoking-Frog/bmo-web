// What a tool is called where a person reads it: the CLI's own tool names said as the act the call performed, and an MCP
// call by its server and tool. An unknown tool or server stands under the name it came with. The vocabulary is code,
// since every key here has to match what the CLI sends.

import { mcpCallOf } from "#shared/mcp-names";

import type { Translate } from "#shared/wording";

// The CLI's own tools in the words the work is talked about in. What a call did is what a reader asks, so each is named by the act rather than by the class that runs it. Each
// tool holds the key of its word.
const TOOL_FACES: Record<string, string> = {
  Bash: "tool.label.bash",
  BashOutput: "tool.label.bash_output",
  KillShell: "tool.label.kill_shell",
  Read: "tool.label.read",
  Write: "tool.label.write",
  Edit: "tool.label.edit",
  NotebookEdit: "tool.label.notebook_edit",
  Glob: "tool.label.glob",
  Grep: "tool.label.grep",
  Task: "tool.label.coworker",
  Agent: "tool.label.coworker",
  TaskOutput: "tool.label.task_output",
  TaskStop: "tool.label.task_stop",
  Workflow: "tool.label.workflow",
  ToolSearch: "tool.label.tool_search",
  Skill: "tool.label.skill",
  Monitor: "tool.label.monitor",
  SendMessage: "tool.label.send_message",
  ScheduleWakeup: "tool.label.schedule_wakeup",
  TodoWrite: "tool.label.todo_write",
  WebSearch: "tool.label.web_search",
  WebFetch: "tool.label.web_fetch"
};

// The MCP servers this machine puts on an agent's line, by what a reader would call them. A
// server not named here keeps the name it registered under: the shape still says which server
// and which tool, and inventing a word for a server nobody has met would say less.
const SERVER_FACES: Record<string, string> = {
  "chrome-devtools": "tool.label.server_chrome_devtools",
  toolbook: "tool.label.server_toolbook",
  web: "tool.label.server_web"
};

// Between the halves of a name: a server and its tool.
const JOIN = " · ";

export function toolFace(t: Translate, name: string): string {
  // An MCP tool, by the server and the tool its logged name says, whichever road wrote it.
  const mcp = mcpCallOf(name);

  if (mcp !== null) {
    const face = SERVER_FACES[mcp.server];

    return `${face === undefined ? mcp.server : t(face)}${JOIN}${mcp.tool}`;
  }

  const face = TOOL_FACES[name];

  return face === undefined ? name : t(face);
}
