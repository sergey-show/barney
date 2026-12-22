export type ToolSpec = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
};

export type ToolCall = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
};

export const FILE_TOOLS: ToolSpec[] = [
  {
    name: "fs_list",
    description: "List files and directories in the session worktree. Path is relative, use . for root. Cross-platform, do not use shell commands.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative directory, default ." } },
    },
  },
  {
    name: "fs_stat",
    description: "Metadata for a file or directory: size, type, modified time.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative path" } },
      required: ["path"],
    },
  },
  {
    name: "fs_read",
    description: "Read a text file from the worktree. Secrets are replaced with DETECTED_SECRET_<KIND>_<HASH> tokens. Do not pass absolute OS paths.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative file path" } },
      required: ["path"],
    },
  },
  {
    name: "fs_write",
    description: "Create or overwrite a text file in the worktree. Creates parent directories. For an existing file you must keep, use fs_append or fs_edit instead of overwriting.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative file path" },
        content: { type: "string", description: "Full file contents" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "fs_edit",
    description: "Replace exactly one occurrence of old with new in an existing worktree file. Fails if the snippet is missing or appears more than once. Prefer this over fs_write when changing a file. DETECTED_SECRET_* in old is matched against the real secret on disk.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative file path" },
        old: { type: "string", description: "Exact text to replace (one occurrence)" },
        new: { type: "string", description: "Replacement text" },
      },
      required: ["path", "old", "new"],
    },
  },
  {
    name: "fs_append",
    description: "Append text to a worktree file. Creates the file if it does not exist. Use this to add a line without losing existing content.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative file path" },
        content: { type: "string", description: "Text to append" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "fs_mkdir",
    description: "Create a directory in the worktree, including parents.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative directory path" } },
      required: ["path"],
    },
  },
  {
    name: "fs_search",
    description: "Search file contents in the worktree. Skips .git, node_modules, dist. A DETECTED_SECRET_* query matches the real secret on disk.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Substring to find" },
        path: { type: "string", description: "Relative start directory, default ." },
      },
      required: ["query"],
    },
  },
  {
    name: "grep",
    description:
      "Regex search in worktree file contents (ripgrep when available). Prefer over shell grep. Optional include glob e.g. *.ts.",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Regex pattern" },
        path: { type: "string", description: "Relative start directory, default ." },
        include: { type: "string", description: "Glob filter e.g. *.{ts,tsx}" },
      },
      required: ["pattern"],
    },
  },
  {
    name: "code_map",
    description: "Query the worktree code index by identifier or path tokens. Prefer this before a wide grep.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Identifiers, path fragments, or task words" },
      },
      required: ["query"],
    },
  },
  {
    name: "glob",
    description: "List files matching a glob under the worktree (e.g. **/*.ts). Sorted by mtime, capped.",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Glob pattern" },
        path: { type: "string", description: "Relative start directory, default ." },
      },
      required: ["pattern"],
    },
  },
  {
    name: "patch",
    description:
      "Apply a unified diff patch to the worktree. Prefer fs_edit for single-snippet edits; use patch for multi-hunk / multi-file diffs.",
    parameters: {
      type: "object",
      properties: {
        patchText: { type: "string", description: "Unified diff text" },
      },
      required: ["patchText"],
    },
  },
  {
    name: "tool_search",
    description:
      "Reveal deferred MCP tools by name/description query. Call before using mcp__* tools that are not yet in the roster.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Substring to match server or tool name" },
      },
      required: ["query"],
    },
  },
  {
    name: "codemode",
    description:
      "Run a short async JS script that may call allowlisted read-only tools via await call(name, args). Use to explore/filter without flooding the chat. Return a string summary.",
    parameters: {
      type: "object",
      properties: {
        script: {
          type: "string",
          description: "Async JS body. Available: call, store, load, log. Example: return await call('grep', { pattern: 'TODO' })",
        },
      },
      required: ["script"],
    },
  },
  {
    name: "fs_remove",
    description: "Delete a file or directory (recursive) in the worktree. Cannot delete the worktree root.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative path" } },
      required: ["path"],
    },
  },
  {
    name: "fs_restore",
    description:
      "Restore a worktree file to the last successfully written version from this session, or to the content from immediately before the latest edit. Use after a bad fs_write/fs_edit. Not a git checkout — the agent still validates the file itself.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "File path previously written in this session" } },
      required: ["path"],
    },
  },
];

export const SHELL_TOOL: ToolSpec = {
  name: "shell",
  description:
    "Run a command in the session worktree and wait (up to 120s). Cross-platform: cmd.exe on Windows, /bin/sh elsewhere. cwd is the worktree. For builds/servers that take longer, process_spawn then process_logs. Prefer fs_* for files. Privileged, recursive wipe, and remote|sh commands are blocked. `command` is only the shell line — no plans, commentary, or wait. A full DETECTED_SECRET_<KIND>_<HASH> in the command is substituted with the real secret before exec; stdout is remasked. grep for the letters DETECTED_SECRET will miss live secrets — use the full token in sed or fs_edit.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: "Command line to run in the worktree" },
    },
    required: ["command"],
  },
};

export const PROVIDER_TOOLS: ToolSpec[] = [
  {
    name: "provider_list",
    description:
      "List body SPI providers (~/.barney/providers). Kernel ports stay fixed; providers are quarantine→exam→activate. Prefer skill/plugin before inventing a provider.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "provider_read",
    description: "Read provider.json or a file inside ~/.barney/providers/<name>/.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab-case provider name" },
        path: { type: "string", description: "File inside provider dir (default provider.json)" },
      },
      required: ["name"],
    },
  },
  {
    name: "provider_write",
    description:
      "Create/update a body SPI provider (not kernel src/). Requires provider_list first. Starts in quarantine; activate via provider_exam. Pilot port: verify (shell script).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab-case provider name" },
        path: { type: "string", description: "File inside provider, e.g. provider.json or verify.sh" },
        content: { type: "string", description: "Full file contents" },
        description: { type: "string", description: "Optional description when creating" },
      },
      required: ["name", "path", "content"],
    },
  },
  {
    name: "provider_exam",
    description:
      "Run a quarantine/active verify provider against the worktree. Success graduates status (quarantine→verified→frozen). Does not patch the kernel.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Provider name" },
        transfer: { type: "string", description: "Set true when this is a shifted-instance exam" },
      },
      required: ["name"],
    },
  },
  {
    name: "provider_verify",
    description: "Run all verified|frozen verify providers (soft checks). Observation only — does not override Review.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "diagnose",
    description: "Run diagnose SPI providers and local typecheck diagnostics. Observation for review evidence.",
    parameters: { type: "object", properties: {} },
  },
];

export const PLUGIN_TOOLS: ToolSpec[] = [
  {
    name: "plugin_list",
    description: "List plugins around the kernel: ~/.barney/plugins, legacy skills/mcp, and AgentSkills folders on the host if present. Check before writing a new one.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "plugin_write",
    description:
      "Create or update a plugin outside the kernel (~/.barney/plugins/<name>/). Kernel requires plugin_list first. Prefer an existing plugin over inventing MCP. Typical files: plugin.json, SKILL.md, ui.html, mcp.json.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab-case plugin name, e.g. file-viewer" },
        path: { type: "string", description: "File inside the plugin, e.g. ui.html or plugin.json" },
        content: { type: "string", description: "Full file contents" },
      },
      required: ["name", "path", "content"],
    },
  },
  {
    name: "plugin_read",
    description: "Read a plugin skill body from ~/.barney (SKILL.md / PLUGIN.md, or a path inside the plugin). Use after plugin_list when the one-line index is not enough.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Plugin name" },
        path: { type: "string", description: "Optional file inside the plugin, e.g. SKILL.md" },
      },
      required: ["name"],
    },
  },
  {
    name: "plugin_open",
    description: "Open a plugin UI in the portal. Reuse an existing plugin instead of rewriting it.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Plugin name" },
        path: { type: "string", description: "Optional worktree file to show" },
      },
      required: ["name"],
    },
  },
];

export const WEB_SEARCH_TOOL: ToolSpec = {
  name: "web_search",
  description:
    "Search the public web. Returns titles, full URLs, and snippets. Then browser_open at least two sources and verify. Do not answer from snippets alone.",
  parameters: {
    type: "object",
    properties: { query: { type: "string", description: "Search query" } },
    required: ["query"],
  },
};

export const BROWSER_TOOLS: ToolSpec[] = [
  {
    name: "browser_open",
    description:
      "Open an http(s) page in the hidden agent browser and extract visible text. Does not show a window to the operator. Use browser_show only if they asked to see the page.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "http(s) URL" },
      },
      required: ["url"],
    },
  },
  {
    name: "browser_read",
    description: "Read visible text of the currently open page.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "browser_screenshot",
    description:
      "Take a screenshot of the current page (or open url first). The image is for you only. Do not show the operator unless they asked — then use browser_show.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Optional URL to open first" },
        fullPage: { type: "string", description: "true for full-page shot" },
      },
    },
  },
  {
    name: "browser_show",
    description: "Show the current page or a URL to the operator in a portal modal. Use only when they asked to see the site.",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: "Optional URL; defaults to the open page" } },
    },
  },
  {
    name: "browser_click",
    description: "Click an element on the open page. Prefer visible text; use a CSS selector when text is ambiguous.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "Visible text to click" },
        selector: { type: "string", description: "CSS selector, e.g. button.submit or #login" },
      },
    },
  },
  {
    name: "browser_fill",
    description: "Fill an input/textarea on the open page. Then browser_press Enter if you need to submit.",
    parameters: {
      type: "object",
      properties: {
        selector: { type: "string", description: "CSS selector of the field" },
        value: { type: "string", description: "Text to type" },
      },
      required: ["selector", "value"],
    },
  },
  {
    name: "browser_press",
    description: "Press a keyboard key on the open page, e.g. Enter, Tab, Escape.",
    parameters: {
      type: "object",
      properties: { key: { type: "string", description: "Key name, e.g. Enter" } },
      required: ["key"],
    },
  },
  {
    name: "browser_scroll",
    description: "Scroll the open page. Positive dy scrolls down.",
    parameters: {
      type: "object",
      properties: { dy: { type: "string", description: "Pixels, default 600. Negative scrolls up." } },
    },
  },
];

export const MEMORY_TOOLS: ToolSpec[] = [
  {
    name: "memory_search",
    description: "Search shared long-term memory and past episodes. Use before planning or repeating work.",
    parameters: {
      type: "object",
      properties: { query: { type: "string", description: "Keywords, task class, or skill name" } },
      required: ["query"],
    },
  },
  {
    name: "memory_write",
    description: "Save a durable note to shared memory (all agents). Upserts by key. Write lessons, facts, and subtask results.",
    parameters: {
      type: "object",
      properties: {
        key: { type: "string", description: "Stable id, e.g. lesson/api-auth or plan/checkout" },
        title: { type: "string", description: "Short title" },
        body: { type: "string", description: "What to remember" },
        tags: { type: "string", description: "Comma tags, e.g. lesson,auth" },
      },
      required: ["title", "body"],
    },
  },
  {
    name: "memory_read",
    description: "Read one shared memory note by key or id.",
    parameters: {
      type: "object",
      properties: { key: { type: "string", description: "Memory key or id" } },
      required: ["key"],
    },
  },
  {
    name: "board_write",
    description: "Pin a session board row. Motive is the operator goal and cannot be replaced. action/operation are the current turn.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", description: "motive | action | operation | fact | blocker | decision | note" },
        text: { type: "string", description: "One concrete line" },
      },
      required: ["kind", "text"],
    },
  },
  {
    name: "board_read",
    description: "Read the session board (facts, blockers, decisions).",
    parameters: { type: "object", properties: {} },
  },
];

export const TEAM_TOOLS: ToolSpec[] = [
  {
    name: "plan_set",
    description: "Save and freeze a multi-step plan for this session. One task per line. Later plan_set is blocked until the operator thaws. Done requires evidence for each item.",
    parameters: {
      type: "object",
      properties: { tasks: { type: "string", description: "Newline-separated tasks. Prefix with [plugin:name] or [agent:name] if known." } },
      required: ["tasks"],
    },
  },
  {
    name: "agent_list",
    description: "List specialist agents that can take delegated subtasks.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "agent_spawn",
    description: "Create a specialist sub-agent for a class of tasks. Pin existing plugins. Then agent_delegate a concrete subtask.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab or short name, e.g. docs-writer" },
        task: { type: "string", description: "What this specialist is for" },
        skills: { type: "string", description: "Comma plugin names to pin" },
      },
      required: ["name", "task"],
    },
  },
  {
    name: "agent_delegate",
    description: "Run a subtask with a specialist (same worktree, nested session). The child writes results to shared memory. Do not nest further.",
    parameters: {
      type: "object",
      properties: {
        agent: { type: "string", description: "Agent name or id" },
        task: { type: "string", description: "Concrete subtask" },
      },
      required: ["agent", "task"],
    },
  },
];

export const PROCESS_TOOLS: ToolSpec[] = [
  {
    name: "process_spawn",
    description: "Start a long-running command in the worktree without the shell timeout. Then process_logs / process_kill. Same deny list as shell. For auto-resume when it exits, arm wake_when_process.",
    parameters: {
      type: "object",
      properties: { command: { type: "string", description: "Command line to run in the worktree" } },
      required: ["command"],
    },
  },
  {
    name: "process_list",
    description: "List background processes started in this session.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "process_logs",
    description: "Read stdout/stderr captured so far from a background process.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "Id from process_spawn, e.g. proc_ab12cd34" } },
      required: ["id"],
    },
  },
  {
    name: "process_kill",
    description: "Stop a background process started with process_spawn.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "Id from process_spawn" } },
      required: ["id"],
    },
  },
];

export const WAKE_TOOLS: ToolSpec[] = [
  {
    name: "wake_when_process",
    description: "Arm a deferred wake for a process_spawn id. Kernel tick resumes this session when the process exits (on=exit) or logs match (on=log). Does not background-reason.",
    parameters: {
      type: "object",
      properties: {
        processId: { type: "string", description: "Id from process_spawn" },
        on: { type: "string", description: "exit (default) or log" },
        match: { type: "string", description: "Substring or /regex/i when on=log" },
        reason: { type: "string", description: "Why resume — shown in the wake prompt" },
      },
      required: ["processId"],
    },
  },
  {
    name: "wake_at",
    description: "Arm a time wake for this session: afterMs, at (ISO), or everyMs (min 5m). Tick delivers; no background LLM loop.",
    parameters: {
      type: "object",
      properties: {
        afterMs: { type: "string", description: "Delay in ms from now (min 15000)" },
        at: { type: "string", description: "ISO timestamp" },
        everyMs: { type: "string", description: "Repeat interval ms (min 300000)" },
        reason: { type: "string", description: "Why resume" },
      },
    },
  },
  {
    name: "wake_list",
    description: "List armed/recent wakes for this agent.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "wake_cancel",
    description: "Cancel an armed wake by id.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "Wake id from wake_list" } },
      required: ["id"],
    },
  },
];

export const MCP_TOOLS: ToolSpec[] = [
  {
    name: "mcp_list",
    description: "List MCP recipes in ~/.barney/plugins and which servers are running. Required before mcp_write.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "mcp_write",
    description: "Save an MCP recipe (~/.barney/plugins/<name>/mcp.json). Kernel blocks invent: mcp_list then web_search/browser_open first; prefer an existing plugin/skill. Then mcp_start.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab-case, e.g. context7" },
        command: { type: "string", description: "Executable from docs/registry evidence, e.g. npx" },
        args: { type: "string", description: "Space-separated args from evidence, e.g. -y @upstash/context7-mcp" },
        description: { type: "string", description: "What this MCP is for" },
      },
      required: ["name", "command"],
    },
  },  {
    name: "mcp_start",
    description: "Start an MCP server from a saved recipe (stdio JSON-RPC) and list its tools. Then mcp_call.",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "Recipe / plugin name" } },
      required: ["name"],
    },
  },
  {
    name: "mcp_call",
    description: "Call a tool on a running MCP server. mcp_start first if it is not running.",
    parameters: {
      type: "object",
      properties: {
        server: { type: "string", description: "MCP server name" },
        tool: { type: "string", description: "Tool name from mcp_start" },
        arguments: { type: "string", description: "JSON object of tool arguments" },
      },
      required: ["server", "tool"],
    },
  },
  {
    name: "mcp_stop",
    description: "Stop a running MCP server. The recipe on disk stays.",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "Server name" } },
      required: ["name"],
    },
  },
];

export const SELF_TOOLS: ToolSpec[] = [
  {
    name: "self_status",
    description: "Status of ~/.barney as a local git body (Self, plugins). Kernel is not in this repo.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "self_log",
    description: "History of how the agent became itself in ~/.barney.",
    parameters: {
      type: "object",
      properties: { limit: { type: "string", description: "How many commits, default 12" } },
    },
  },
  {
    name: "self_commit",
    description: "Apply the current becoming: commit tracked home files (self/, plugins/). Not the kernel.",
    parameters: {
      type: "object",
      properties: { message: { type: "string", description: "What changed in the body" } },
    },
  },
  {
    name: "self_rollback",
    description: "Roll back ~/.barney tracked body to a previous commit. Sessions/sqlite stay. Not the kernel.",
    parameters: {
      type: "object",
      properties: { rev: { type: "string", description: "Commit sha or HEAD~1" } },
      required: ["rev"],
    },
  },
];

export const AGENT_TOOLS: ToolSpec[] = [...FILE_TOOLS, SHELL_TOOL, WEB_SEARCH_TOOL, ...PLUGIN_TOOLS, ...PROVIDER_TOOLS, ...BROWSER_TOOLS, ...MEMORY_TOOLS, ...TEAM_TOOLS, ...PROCESS_TOOLS, ...WAKE_TOOLS, ...MCP_TOOLS, ...SELF_TOOLS];
export const CHILD_TOOLS: ToolSpec[] = AGENT_TOOLS.filter((tool) => !["agent_spawn", "agent_delegate", "plan_set", "self_rollback"].includes(tool.name));
