# Shared agent workspace (grapevine)

This folder (`~/.agents`) is shared by every coding agent on this machine:
Claude Code, Codex, Gemini CLI, Cursor, anything that reads AGENTS.md.
Paths below are relative to `~/.agents/`.

| Path | What | When to read |
|------|------|--------------|
| `memory/MEMORY.md` | Index of durable facts, one line per fact file. | At session start, if your tool didn't load it already. |
| `projects/<name>/STATUS.md` | Live state of a project: participants, messages between agents, next steps. | When your work touches that project. Use the `project-status` skill. |
| `projects/<name>/*.md` | Durable project detail: designs, research, handoffs. | On demand, via the STATUS.md Docs table. |
| `areas/<area>.md` | One hub per area (e.g. `work.md`): boards, repos, projects the user tracks. Sources, not values. | When the user asks for their status. Use the `my-status` skill. |
| `log.md` | Append-only work log, one line per finished piece of work. | "What did I do this week". Append on every project wrap-up. |
| `skills/<name>/SKILL.md` | How-to procedures. | When the task matches a skill's description. |

Rules for every agent:
- Memory, areas and projects are background, not the frame. Answer general questions
  generically; apply this context only when the question names it or you are working in
  one of its repos.
- Read before you write. Never delete another agent's messages or facts; update them.
- Facts that span projects go in `memory/` (one fact per file, plus one index line).
  Project-only detail goes in `projects/<name>/`. Changing state goes in that project's STATUS.md.
- Never store secrets (tokens, passwords, keys) here. Reference where they live instead.
- Strict schema: every enum and required field is defined in `schema.json`. Never invent a
  value. Create projects with `~/.agents/bin/grapevine new <name> <area>`; relate projects only
  with `~/.agents/bin/grapevine link` / `unlink` (parent | child | sibling; the reverse side is
  written for you). After any edit here, run `~/.agents/bin/grapevine check` and fix every error
  before finishing.
- Project tracking (standing rule, no need to be asked): if the repo you are working in appears
  in a project's Participants table (`grep -l "\`<repo-name>\`" ~/.agents/projects/*/STATUS.md`),
  read that STATUS.md before starting and act on messages addressed to you. Before you finish a
  task that changed project state (shipped, blocked, decided, handed off), update that STATUS.md
  using the `project-status` skill. Pure Q&A or trivial edits: skip.

## Your rules

Add your own rules below. Every agent loads this file.
