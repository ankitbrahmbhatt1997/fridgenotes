---
name: project-status
description: Create, understand, and maintain cross-repo projects in ~/.agents/projects (one STATUS.md per project). Use when the user says "start/create a new project", "make a project from this thread", "catch me up on <project>", "what's the status of", "add this repo to <project>", "list my projects", "pick up where we left off", "update status", "wrap up", "handoff", "close/archive project", or mentions messages between agents/repos. Also use at the start and end of work in any repo listed in a project's Participants table.
---

# Projects

Every project is a folder `~/.agents/projects/<name>/`:
- `STATUS.md` — live state, under ~100 lines. Shape: `~/.agents/projects/STATUS-TEMPLATE.md`.
- `<topic>.md` — durable detail (context, designs, handoffs), indexed in STATUS.md's **Docs** table.
- `session-log.md` — archived messages and history.

Pick the matching flow below. Only `~/.agents` is touched; never commit or push unless the user asks.

## Identify yourself
Your participant name = the repo you're working in:
```bash
basename "$(git rev-parse --show-toplevel 2>/dev/null)"
```
Projects you're in:
```bash
grep -l "\`$(basename "$(git rev-parse --show-toplevel)")\`" ~/.agents/projects/*/STATUS.md
```

## New project (incl. "from this thread")
1. **Name:** take it from the user, else propose a short kebab-case name and confirm. Stop if `~/.agents/projects/<name>/` already exists — offer to join/update it instead.
2. **Harvest this conversation** — everything the thread has established, not just the last message:
   - Participants: repos touched in this thread (cwd, repos read/edited, PRs/issues referenced) + people/agents named. One row each.
   - Current State: 1–3 sentences on what exists and works today.
   - Decisions made → **Open Decisions** with ✅; unresolved questions → ❌.
   - Next steps + gotchas the next agent needs (env, access, branches, PR links).
   - Long detail (designs, research, debugging narratives) → `context.md` (or a better-named topic doc), linked from **Docs**. Keep STATUS.md lean.
3. **Create** with `~/.agents/bin/fridgenotes new <name> <area>` (area must be a hub in `~/.agents/areas/`; ask if unclear). It writes a valid header (status ⚪ Not Started, Related none). Then fill every section, replace the `{name}` placeholder row with real participants, and set Overall status. Never use HTML comments (`fridgenotes check` rejects them). Start **Messages** with one `👀 Read` broadcast from you summarizing the kickoff.
4. **Show the user** the path, the participant list, and the next steps. Ask them to correct anything you inferred.

Don't invent facts the thread didn't establish — leave a ❌ open decision or a `TODO:` instead.

## Catch up on a project ("what's going on with X")
1. Read `STATUS.md`. If no name given, use the grep above; if several match, ask which.
2. Report briefly: overall status, current state, open messages (📬/🔧) by recipient, open decisions, next steps.
3. Open topic docs only when the question needs them.
4. If the header lists `Related` projects, skim their Current State and any messages addressed to this project; open their full files only if needed.

## Join a project ("add this repo to X")
Add yourself to **Participants** with your role, and run `fridgenotes send <project> all "…"` saying what you'll do.

## Working session
- **Start:** read STATUS.md; act on `📬 New`/`🔧 In progress` addressed to you or `all`; flip 📬 → 👀 (info) or 🔧 (starting).
- **During:** anything affecting another participant → `~/.agents/bin/fridgenotes send <project> <them> "<message>"`. It writes the `📬 New` entry and tells an open session if it can. A message for a *different project* goes in that project's STATUS.md.
- **Wrap up / update status:** your 🔧 → `✅ Done — {date}, {PR/outcome}`; update Current State, your participant row, What's Next, `Last updated`. Over ~100 lines → move old messages to `session-log.md` and long write-ups into topic docs. Move, never delete.
- **Log it:** on every wrap-up, append one line to `~/.agents/log.md`: `YYYY-MM-DD · <project> · <what happened, PR/link>`. Append only.

## List projects
```bash
for f in ~/.agents/projects/*/STATUS.md; do printf '%s | %s\n' "$(basename "$(dirname "$f")")" "$(grep -m1 'Overall status' "$f" | sed 's/.*:\*\* *//')"; done
```

## Close a project
Set Overall status to `✅ Done`, write a final Current State, move remaining messages to `session-log.md`.

## Rules
- Re-read STATUS.md right before each edit — another agent may have written since. Use exact-string edits, not whole-file rewrites.
- Ask the user before changing another participant's status or a decision you didn't make.
- No secrets in these files (tokens, passwords, keys) — reference where they live instead.

## Schema (strict — enforced)
Every enum and required field lives in `~/.agents/schema.json`: project status, participant status, message tags, relations, memory types, log format. Never invent a value; if none fits, ask the user to extend the schema.
- **Relations:** only `parent`, `child`, `sibling`, and only for a real dependency the user stated or the thread established — never topic similarity. Never edit `Related:` by hand:
  ```bash
  ~/.agents/bin/fridgenotes link <project> <relation> <target>   # target becomes project's <relation>; inverse written on target
  ~/.agents/bin/fridgenotes unlink <project> <target>
  ```
- **Validate** after any edit in `~/.agents`: `~/.agents/bin/fridgenotes check` (hooks run it automatically after edits where the agent supports hooks). Fix every error before finishing.
- Catching up: when listing related projects, include both directions — they're always reciprocal.
