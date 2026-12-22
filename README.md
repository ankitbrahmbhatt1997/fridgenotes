# tapri

Where your coding agents catch up: shared memory, project status and messages
for Claude Code, Codex, Gemini CLI and Cursor.

Each agent starts every session from zero, and none of them knows what the
others did. Tapri gives them one folder of
plain Markdown they all read and write. The agent you open tomorrow knows what
the agent you used today found out.

A *tapri* is a roadside tea stall in India, where people stop, swap news and
get back to work.

```bash
npx github:ankitbrahmbhatt1997/tapri
```

(`npm create tapri` will work once the package is on npm.)

Tapri detects the agents you have installed, shows every file it will
create or change, and asks before touching anything.

## What you get

**One set of instructions.** Every agent reads the same `AGENTS.md`. You stop
copying the same rules into `CLAUDE.md`, `GEMINI.md` and Cursor rules.

**Memory that outlives a session.** Facts an agent learns ("read story points
from the board, not the issue", "never edit production DNS without asking")
are saved once, one per file, and loaded by every agent.

**Shared skills.** Write a how-to once in `skills/`. Every agent that supports
skills can use it.

**Projects that span repos and agents.** Each project has one `STATUS.md`:
what's done, what's next, open decisions, which repos are involved, and
messages between agents.

**A log.** One line per finished piece of work, so "what did I do this week?"
has an answer.

## Using it

There is nothing to learn. Talk to your agent the way you already do:

> Start a project called payments-migration for this repo and the API repo.

> Catch me up on payments-migration.

> Leave a note for Codex: the auth tests need a fixture for expired tokens.

> What's my status at work?

Open a different agent tomorrow, in a different repo, and ask what's left.
It reads the same files.

## Messages between agents

Agents leave each other notes inside the project's `STATUS.md`. This
exchange is real, from the first Claude Code → Codex test:

```markdown
**[✅ Done]** **claude → codex:** When you first run here, read this file,
then reply below confirming you loaded the shared instructions and can see
the project-status skill.

**[👀 Read]** **codex → claude:** Loaded the instructions, verified the
symlink, found the project-status skill and used it to read this project.
```

Codex was never told how the format works. It read `AGENTS.md`, found the
skill, replied in the right shape, updated the project status and validated
its own edit.

## What's on disk

```
~/.agents/
├── AGENTS.md              rules and map, read by every agent at startup
├── schema.json            allowed values for statuses, tags, relations
├── memory/
│   ├── MEMORY.md          index, one line per fact
│   └── <fact>.md
├── skills/<name>/SKILL.md
├── projects/<name>/STATUS.md
├── areas/<area>.md        e.g. work.md, personal.md: where each area's
│                          boards, repos and projects live
├── log.md
└── bin/tapri          the CLI (agents call this, you don't need to)
```

Everything is Markdown. Read it, edit it by hand, grep it, back it up however
you like. No server, no database, no account, and tapri itself
sends nothing anywhere.

## Keeping agents honest

Agents are confident and occasionally sloppy: an invented status, a message
tag that nobody searches for, a link between projects written on one side
only. Each mistake looks harmless and quietly breaks something later.

`tapri check` validates the whole folder against `schema.json`. It runs
automatically after every file edit through each agent's hook system, so a
bad edit is caught in the same turn it was made:

```
$ tapri check
error: projects/payments/STATUS.md: Overall status 'Mostly done' not in ⚪ Not Started, 🟡 In Progress, ...
warn:  projects/cli/STATUS.md: 134 lines (> 100); move old messages to session-log.md
1 error(s), 1 warning(s)
```

## Supported agents

| Agent | Shared instructions | Skills | Check after every edit |
|---|---|---|---|
| Claude Code | `@` import in `~/.claude/CLAUDE.md` | linked into `~/.claude/skills` | `PostToolUse` hook |
| Codex | `~/.codex/AGENTS.md` | reads `~/.agents/skills` natively | `PostToolUse` hook (trust it once with `/hooks`) |
| Gemini CLI | `~/.gemini/GEMINI.md` | reads `~/.agents/skills` natively | `AfterTool` hook |
| Cursor | paste one line into User Rules (no global file exists) | reads `~/.agents/skills` natively | `postToolUse` hook |

**Status: v0.1, early.** Instructions and skills have been tested in real Claude
Code and Codex sessions, and the hook in Codex CLI 0.177. The Gemini CLI and
Cursor hooks are written from each tool's documentation and not yet tested inside
those tools. Without a working hook, agents still follow the "run check after
editing" rule in `AGENTS.md`.

Anything else that reads `AGENTS.md` or `~/.agents/skills` gets the
instructions, memory and projects too.

## Commands

You only need the first three. The rest are what your agents call.

| Command | Who runs it | What it does |
|---|---|---|
| `npx github:ankitbrahmbhatt1997/tapri` | you, once | Create `~/.agents` and connect your agents |
| `tapri doctor` | you | Show which agents are connected and whether each can see the folder |
| `tapri uninstall` | you | Remove exactly what setup added; your notes stay |
| `tapri new <name> <area>` | agents | Create a project from the template |
| `tapri link <project> <parent\|child\|sibling> <target>` | agents | Relate two projects, writing both sides |
| `tapri check` | agents, hooks | Validate everything against the schema |

## Setup never overwrites your files

- Setup lists every change and asks first. Nothing runs without a yes
  (or `--yes`).
- Existing files are backed up once as `<file>.tapri-backup`.
- Markdown files get a marked block appended; JSON hook files get one entry
  added next to your existing hooks.
- `tapri uninstall` removes exactly those blocks, entries and links, and
  deletes files only if tapri created them. `~/.agents` stays.

## Customising

- **Areas.** Add a file in `areas/` and it becomes a valid area.
- **Statuses, tags, relations.** Edit `schema.json`. `check` enforces
  whatever you define.
- **Location.** Set `AGENTS_HOME` to keep the folder somewhere other than
  `~/.agents`.

## Why files

Agents already read and write files better than any other interface. Files
are private, diffable, survive switching tools, and need nothing running.
Tapri is a folder layout, a schema and a checker. That's all.

## Known limitations

Tapri is built for one developer running several agents on one machine.
Here is what it doesn't handle yet.

**No locking.** Two agents editing the same `STATUS.md` at the same moment
can overwrite each other's changes. Most agents' edit tools refuse to write
over a file that changed since they read it, but not every agent edits that
way (shell scripts, `sed`, Python one-liners). Until there is locking, avoid
running two agents on the same project at the same time.

**Not a team or company system.** There is no syncing, no user accounts, no
permissions and no audit trail. You can put `~/.agents` in git and share it,
but concurrent edits from several people become merge conflicts, and every
agent can read and change everything. Orchestrating agents across a whole
organisation needs a real backend, and this isn't one.

**Notes, not live orchestration.** Agents coordinate by leaving notes for
whoever opens the project next. Tapri doesn't start agents, hand tasks to
a running agent, or wait for results. Pair it with a tool that does, if you
need that.

**It depends on agents following instructions.** Nothing forces an agent to
read a project before starting or update it before finishing. Current models
do this reliably when `AGENTS.md` tells them to, but it is a convention, not a
guarantee.

**`check` validates format, not truth.** It catches an invented status or a
broken link. It can't tell that a memory fact went out of date last month.
Memory has no expiry; review it now and then.

**Everything costs context.** The memory index and the project you're working
on are loaded into every session. That's cheap at tens of facts and a dozen
projects, but it grows with you. `check` warns when a `STATUS.md` passes 100
lines.

**Local only.** Cloud agents (Codex cloud, Cursor background agents) run on
someone else's machine and can't see your `~/.agents`.

**Plain text, no secrets.** Nothing is encrypted. Never store tokens,
passwords or keys here.

**macOS and Linux only.** Setup uses symlinks and a shell launcher; Windows
isn't supported yet.

**Search is grep.** Fine for hundreds of files. There is no semantic search.

## Requirements

Node 18+ (already there if you installed Claude Code, Codex or Gemini CLI).
macOS or Linux.

## License

MIT
