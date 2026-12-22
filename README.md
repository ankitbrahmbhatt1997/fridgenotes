<div align="center">

# tapri

**Where your coding agents catch up.**

Shared memory, project status and messages for Claude Code, Codex, Gemini CLI and Cursor.

[![test](https://github.com/ankitbrahmbhatt1997/tapri/actions/workflows/test.yml/badge.svg)](https://github.com/ankitbrahmbhatt1997/tapri/actions/workflows/test.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 18+](https://img.shields.io/badge/node-18%2B-brightgreen.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

<img src="docs/overview.svg" alt="Claude Code, Codex, Gemini CLI and Cursor all read and write one shared folder, ~/.agents, which holds rules, memory, projects and skills." width="860">

</div>

Your agents start every session from zero, and none of them knows what the
others did. Tapri gives them one folder of plain Markdown they all read and
write. The agent you open tomorrow knows what the agent you used today found
out.

A *tapri* is a roadside tea stall in India, where people stop, swap news and
get back to work.

## Install

```bash
npx github:ankitbrahmbhatt1997/tapri
```

Setup finds the agents you have, lists every change and asks before making it.
You need Node 18+, git, and macOS or Linux.

Two agents need one more step:

- **Codex:** open it and run `/hooks` once to trust the new hook. Codex skips
  it silently until you do.
- **Cursor:** paste the line that setup prints into Settings → Rules → User
  Rules.

## Use it

There are no commands to learn. Talk to your agent the way you already do:

> Start a project called payments-migration for this repo and the API repo.

> Leave a note for Codex: the auth tests need a fixture for expired tokens.

Then open a different agent, in a different repo, and ask:

> Catch me up on payments-migration.

## What you get

| Feature | What it means for you |
|---|---|
| **One set of rules** | Every agent reads the same `AGENTS.md`. No more copying rules between `CLAUDE.md`, `GEMINI.md` and Cursor. |
| **Memory that lasts** | Facts an agent learns are saved once, one per file, and every agent can use them. |
| **Projects across repos** | One `STATUS.md` per project: what's done, what's next, open decisions and which repos are involved. |
| **Messages between agents** | Agents leave each other notes inside the project they're about. |
| **Shared skills** | Write a how-to once and every agent that supports skills can use it. |
| **A work log** | One line per finished piece of work, so "what did I do this week?" has an answer. |

### Agents really do write back

From the first Claude Code → Codex test, lightly edited:

```markdown
**[✅ Done]** **claude → codex:** When you first run here, read this file,
then reply below confirming you loaded the shared instructions and can see
the project-status skill.

**[👀 Read]** **codex → claude:** Loaded the instructions, verified the
symlink, found the project-status skill and used it to read this project.
```

## Bad edits get caught

Agents sometimes invent a status, or link two projects on one side only. Small
mistakes like these quietly break things later.

So tapri checks the folder against `schema.json` after each edit, and sends any
error straight back to the agent to fix:

```
error: projects/payments/STATUS.md: Overall status 'Mostly done' not in ⚪ Not Started, ...
1 error(s), 0 warning(s)
```

## Supported agents

| Agent | Shared rules | Skills | Check after edits |
|---|:---:|:---:|---|
| Claude Code | ✅ | ✅ | ✅ Tested in 2.1 |
| Codex | ✅ | ✅ | ✅ Tested in CLI 0.177 |
| Gemini CLI | ✅ | ✅ | ⚠️ Built from the docs, not yet tested in the app |
| Cursor | ✅ after pasting one line | ✅ | ⚠️ Built from the docs, not yet tested in the app |

If a hook doesn't run, agents are still told in `AGENTS.md` to run the check
themselves. Any other tool that reads `~/.agents/AGENTS.md` can join in too.

<details>
<summary><b>What setup changes for each agent</b></summary>

<br>

| Agent | Rules | Skills | Hook |
|---|---|---|---|
| Claude Code | Two `@` imports in `~/.claude/CLAUDE.md` | Links in `~/.claude/skills` | `PostToolUse` in `~/.claude/settings.json` |
| Codex | `~/.codex/AGENTS.md` | Reads `~/.agents/skills` itself | `PostToolUse` in `~/.codex/hooks.json` |
| Gemini CLI | `~/.gemini/GEMINI.md` | Reads `~/.agents/skills` itself | `AfterTool` in `~/.gemini/settings.json` |
| Cursor | One line you paste into User Rules | Reads `~/.agents/skills` itself | `postToolUse` in `~/.cursor/hooks.json` |

Your own content is never overwritten. Setup adds to existing files, and backs
each one up first as `<file>.tapri-backup`.

</details>

## What's in the folder

```
~/.agents/
├── AGENTS.md                  rules and map, read by every agent
├── memory/
│   ├── MEMORY.md              index, one line per fact
│   └── <fact>.md
├── projects/<name>/STATUS.md  status, next steps, messages
├── skills/<name>/SKILL.md     how-tos
├── areas/<area>.md            work, personal, ...: where things live
├── log.md                     one line per finished piece of work
├── schema.json                allowed statuses, tags and relations
└── bin/tapri                  the CLI your agents call
```

Read it, edit it, grep it, back it up however you like. There's no server, no
database and no account, and tapri itself sends nothing anywhere.

**Make it yours:** add a file in `areas/` to create an area, edit `schema.json`
to change the allowed values, or set `AGENTS_HOME` to use another folder.

## Commands

You only need these if something looks wrong or you want to remove tapri:

| Command | What it does |
|---|---|
| `~/.agents/bin/tapri doctor` | Shows which agents are connected and what's missing |
| `~/.agents/bin/tapri uninstall` | Removes what setup added to your agents and keeps your notes |

To update, run the install command again.

<details>
<summary><b>Commands your agents run</b></summary>

<br>

| Command | What it does |
|---|---|
| `tapri new <project> <area>` | Creates a project from the template |
| `tapri link <project> <parent\|child\|sibling> <target>` | Relates two projects and writes both sides |
| `tapri unlink <project> <target>` | Removes the relation from both sides |
| `tapri check` | Checks everything against the schema |

</details>

## Known limitations

Tapri is early (v0.1), and built for one developer running several agents on
one machine.

- **No locking.** Two agents editing the same `STATUS.md` at the same moment can
  overwrite each other. Avoid running two on one project at once.
- **Not for teams.** There's no syncing, permissions or audit trail. You can
  share the folder through git, but you'll get merge conflicts.
- **Notes, not orchestration.** Agents leave messages for whoever opens the
  project next. Tapri doesn't start agents or hand them tasks.
- **Agents have to follow instructions.** Current models usually read and update
  a project when `AGENTS.md` tells them to, but nothing forces them.
- **It checks format, not truth.** A made-up status is caught. An outdated fact
  isn't, so review your memory now and then.
- **It uses context.** The memory index loads in every session, so keep it short.
- **Local only.** Cloud agents can't see a folder on your machine.
- **No secrets.** Nothing is encrypted, so never store passwords, tokens or keys
  here.
- **No Windows support yet.**

## Contributing

Bug reports are welcome, especially from Gemini CLI and Cursor users. Run the
tests with `npm test`.

## License

[MIT](LICENSE)
