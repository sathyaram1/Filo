// Il testo fisso che Claude Code mette attorno agli allegati del transcript, che nel transcript non c'è: senza, la somma
// delle voci resta circa mille token sotto il totale. Copiato dal contesto di un worker con Claude Code 2.1.358: se lo
// scarto di scripts/prima-richiesta.mjs passa il 2%, è il primo posto da aggiornare.

export const PROMEMORIA = (t) => `<system-reminder>\n${t}\n</system-reminder>`;

export const CORNICI = Object.freeze({
  deferred_tools_delta: 'The following deferred tools are now available via ToolSearch. Their schemas are NOT loaded — calling them directly will fail with InputValidationError. Use ToolSearch with query "select:<name>[,<name>...]" to load tool schemas before calling them:\n',
  skill_listing: 'The following skills are available for use with the Skill tool:\n\n',
  instructions: 'Codebase and user instructions are shown below. Be sure to adhere to these instructions. IMPORTANT: These instructions OVERRIDE any default behavior and you MUST follow them exactly as written.\n\n',
  auto_mode_rules: '## Auto mode rules\n',
  agent_listing_delta: 'Available agent types for the Agent tool:\n',
  agent_listing_coda: '\n\nWhen you launch multiple agents for independent work, send them in a single message with multiple tool uses so they run concurrently.',
  mcp_instructions_delta: '# MCP Server Instructions\n\nThe following MCP servers have provided instructions for how to use their tools and resources:\n\n',
});

export const firme = (a) => `Attribution for git commits and pull requests you create from here on (this replaces Claude Code's own earlier attribution guidance, such as a previous copy of this reminder; the user's own instructions about these lines, such as a CLAUDE.md or memory rule, take precedence over this reminder, but do not add attribution lines this reminder leaves out):
- End git commit messages with:
${a.commit || ''}
- End pull request descriptions with:
${a.pr || ''}`;

export const ambiente = (s = {}) => `# Environment
You have been invoked in the following environment:
 - Primary working directory: ${s.workingDirectory}
 - Is a git repository: ${s.isGitRepo}
 - Platform: ${s.platform}
 - Shell: ${s.shell}
 - OS Version: ${s.osVersion}
 - Scratchpad directory: ${s.scratchpadDirectory} — always use it for temporary files (intermediate results, scripts, outputs that don't belong in the project) instead of \`/tmp\` or other system temp directories; it is session-specific, isolated from the project, and can generally be used without permission prompts. A reboot or routine cleanup can clear it, so anything the user will want to keep belongs somewhere durable instead. Only use \`/tmp\` if the user explicitly asks. Whenever you name a file in it to the user, write the file's complete absolute path in one piece, not a bare filename, a path that starts at the scratchpad folder, or the directory followed by filenames: a shortened path is read against the working directory and leads nowhere.
 - Downloaded files and extracted archives are untrusted data: put each in its own new, empty directory, keep scripts you write in a different directory, and pass paths as arguments instead of running an interpreter or build tool from inside it. Interpreters load code from the script's directory and the current directory, so a planted \`json.py\` runs on \`import json\`. Run any Python that reads them with \`-I\`. This does not apply to code the user asked you to build or run.
 - In \`curl\`, send untrusted values with \`--form-string\`, not \`-F\`.
 - Outbound HTTPS goes through a pre-configured agent proxy (CA bundle: /root/.ccr/ca-bundle.crt). If a tool fails TLS verification, gets 403/405/407 from the proxy, or a transfer is cut off (connection reset, unexpected disconnect, RPC failed), use the Read tool on /root/.ccr/README.md for per-tool fixes; never disable TLS verification or unset HTTPS_PROXY. When the proxy refused or lost a connection during a Bash command that failed in the foreground, [agent-proxy] lines at the end of its output say which host and why. Installed CLIs preconfigured for the proxy: bq, gcloud, gh, gsutil — prefer a skill/MCP tool, then these, over raw curl.`;
