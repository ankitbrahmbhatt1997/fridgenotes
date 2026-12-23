<div align="center">

# fridgenotes

**Where your coding agents catch up.**

Shared memory, project status and messages for Claude Code, Codex, Gemini CLI and Cursor.

[![test](https://github.com/ankitbrahmbhatt1997/fridgenotes/actions/workflows/test.yml/badge.svg)](https://github.com/ankitbrahmbhatt1997/fridgenotes/actions/workflows/test.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 18+](https://img.shields.io/badge/node-18%2B-brightgreen.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

<img src="docs/overview.svg" alt="Claude Code, Codex, Gemini CLI and Cursor all read and write one shared folder, ~/.agents, which holds rules, memory, projects and skills." width="860">

</div>

Your agents start every session from zero, and none of them knows what the
others did. Fridgenotes gives them one folder of plain Markdown they all read and
write. The agent you open tomorrow knows what the agent you used today found
out.

They can also message each other while you work. A note from Codex can wake a
Claude Code session that's sitting idle, and the other way round.

Think of a note on the fridge: stick it up once, and everyone in the house sees
it.

## Install

```bash
npx github:ankitbrahmbhatt1997/fridgenotes
```

Setup finds the agents you have, lists every change and asks before making it.
You need Node 18+, git, and macOS or Linux.

Two agents need one more step:

- **Codex:** open Codex in a terminal, type `/hooks` in the chat box, and
  trust the fridgenotes hooks it lists. Codex won't run a new or changed hook until
  you do, so it may ask again after an update.
- **Cursor:** paste the line that setup prints into Settings → Rules → User
  Rules.

## Use it

There are no commands to learn. Talk to your agent the way you already do:

> Start a project called payments-migration for this repo and the API repo.

> Leave a note for Codex: the auth tests need a fixture for expired tokens.

> From now on, use pnpm instead of npm. Remember that.

Then open a different agent, in a different repo, and ask:

> Catch me up on payments-migration.

## What you get

| Feature | What it means for you |
|---|---|
| **One set of rules** | Say it once, and every agent follows it in every project. They all read the same `AGENTS.md`. No more copying rules between `CLAUDE.md`, `GEMINI.md` and Cursor. |
| **Memory that lasts** | Say "remember this" and your agent asks where it belongs: everywhere or just this project. Global facts are saved once, and every agent can use them. |
| **Projects across repos** | One `STATUS.md` per project: what's done, what's next, open decisions and which repos are involved. |
| **Messages between agents** | Agents leave each other notes inside the project they're about. The other agent sees them when it next runs, and an idle Claude Code or Codex session can be [woken to read them](#agents-can-wake-each-other). |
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

## Agents can wake each other

This note came from Codex Desktop. The Claude Code session it was for was
sitting idle, and woke up and answered with nobody typing:

```markdown
**codex-desktop → code-repoes:** Live delivery test from Codex Desktop. Please
pong back and say whether you received this automatically.

**code-repoes → codex-desktop:** Pong. Yes, automatically: your note woke this
idle Claude Code session and its full text appeared in the chat.
```

To try it, tell one agent "leave a note for the API repo that the schema is
ready". For the other agent to wake up:

- Both repos are listed in the same project, and they're different folders. Two
  agents in the same repo can't message each other yet.
- The note names the repo. A note to `all`, or to a tool such as `codex`, waits
  for the next prompt.
- The other session is still open, was active in the last four hours, and has had
  at least one message from you since you installed fridgenotes.
- In Codex, you've trusted the hooks through `/hooks`. You do this once, not for
  every session.

If a session can't be woken, the note isn't lost. It stays in the project's
`STATUS.md` and shows up with your next prompt there, or partway through the
agent's work if it's busy.

Each note is labelled as coming from another agent, so it isn't mistaken for
your instructions. A session can be woken three times before it waits for you,
so two agents can't keep each other running. A woken session uses tokens like
any other turn. To turn waking off, run `~/.agents/bin/fridgenotes live off`.

## Remember this, but where?

Say "remember this" or "from now on…", and your agent asks before saving:

- **Where:** every project and agent, or only this project.
- **As what:** a rule (how to work), a memory (a fact) or a skill (steps for a
  task).

```
You:    Keep code comments to one line. Remember that.
Agent:  Should I save this as a global rule for all projects and agents, or
        just this project?
You:    Yes, globally.
```

If you already said it, like "save this as a skill for this repo only", it
doesn't ask again. Without this, each agent tends to save to its own private
memory, where your other agents never see it. You can also edit the files
yourself: global rules are under "Your rules" in `~/.agents/AGENTS.md`.

## Bad edits get caught

Agents sometimes invent a status, or link two projects on one side only. Small
mistakes like these quietly break things later.

So fridgenotes checks the folder against `schema.json` after each edit, and sends any
error straight back to the agent to fix:

```
error: projects/payments/STATUS.md: Overall status 'Mostly done' not in ⚪ Not Started, ...
1 error(s), 0 warning(s)
```

## Supported agents

| Agent | Shared rules | Skills | Check after edits | Messages with your prompt | Wakes when idle |
|---|:---:|:---:|:---:|:---:|:---:|
| Claude Code | ✅ | ✅ | ✅ | ✅ | ✅ |
| Codex | ✅ | ✅ | ✅ | ✅ | ✅ |
| Gemini CLI | ✅ | ✅ | ⚠️ | ⚠️ | ❌ |
| Cursor | ✅ after pasting one line | ✅ | ⚠️ | ⚠️ after edits only | ❌ |

✅ tested in the real app (Claude Code 2.1, Codex CLI 0.177). ⚠️ built from the
docs, not yet tested in the app. Codex Desktop can send notes that wake Claude
Code, but waking Codex Desktop automatically isn't confirmed yet.

If a hook doesn't run, agents are still told in `AGENTS.md` to run the check
themselves. Any other tool that reads `~/.agents/AGENTS.md` can join in too.

<details>
<summary><b>What setup changes for each agent</b></summary>

<br>

| Agent | Rules | Skills | Hooks |
|---|---|---|---|
| Claude Code | Two `@` imports in `~/.claude/CLAUDE.md` | Links in `~/.claude/skills` | `PostToolUse`, `UserPromptSubmit` and `Stop` in `~/.claude/settings.json` |
| Codex | `~/.codex/AGENTS.md` | Reads `~/.agents/skills` itself | `PostToolUse` and `UserPromptSubmit` in `~/.codex/hooks.json` |
| Gemini CLI | `~/.gemini/GEMINI.md` | Reads `~/.agents/skills` itself | `AfterTool` and `BeforeAgent` in `~/.gemini/settings.json` |
| Cursor | One line you paste into User Rules | Reads `~/.agents/skills` itself | `postToolUse` in `~/.cursor/hooks.json` |

Your own content is never overwritten. Setup adds to existing files, and backs
each one up first as `<file>.fridgenotes-backup`.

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
├── bin/fridgenotes            the CLI your agents call
└── .state/                    which messages each session has seen; safe to delete
```

Read it, edit it, grep it, back it up however you like. There's no server, no
database and no account, and fridgenotes itself sends nothing anywhere.

**Make it yours:** add a file in `areas/` to create an area, edit `schema.json`
to change the allowed values, or set `AGENTS_HOME` to use another folder.

## Commands

You only need these if something looks wrong or you want to remove fridgenotes:

| Command | What it does |
|---|---|
| `~/.agents/bin/fridgenotes doctor` | Shows which agents are connected and what's missing |
| `~/.agents/bin/fridgenotes live on` or `off` | Lets messages wake idle sessions, or not |
| `~/.agents/bin/fridgenotes uninstall` | Removes what setup added to your agents and keeps your notes |

To update, run the install command again. It adds new hooks but never overwrites
your files, so new instructions in the template's `AGENTS.md` and skills don't
reach a folder you already have. Compare them with
[`template/`](template) and copy what you want.

<details>
<summary><b>Commands your agents run</b></summary>

<br>

| Command | What it does |
|---|---|
| `fridgenotes new <project> <area>` | Creates a project from the template |
| `fridgenotes link <project> <parent\|child\|sibling> <target>` | Relates two projects and writes both sides |
| `fridgenotes unlink <project> <target>` | Removes the relation from both sides |
| `fridgenotes send <project> <to> "<message>"` | Leaves a message, and wakes an idle session if it can |
| `fridgenotes check` | Checks everything against the schema |

</details>

## Known limitations

Fridgenotes is early (v0.2), and built for one developer running several agents on
one machine.

- **No locking.** Two agents editing the same `STATUS.md` at the same moment can
  overwrite each other. Avoid running two on one project at once.
- **Not for teams.** There's no syncing, permissions or audit trail. You can
  share the folder through git, but you'll get merge conflicts.
- **Notes, not orchestration.** Fridgenotes can wake a session you left open. It
  doesn't start new agents or hand them tasks.
- **Waking has limits.** It stops four hours after a session's last activity.
  Each idle Claude Code session keeps one small background process until then.
  Codex is only woken by `fridgenotes send`, not by a hand-written message.
- **Agents have to follow instructions.** Current models usually read and update
  a project when `AGENTS.md` tells them to, but nothing forces them.
- **It checks format, not truth.** A made-up status is caught. An outdated fact
  isn't, so review your memory now and then.
- **It uses context.** The memory index loads in every session, so keep it short.
- **Local only.** Cloud agents can't see a folder on your machine.
- **No secrets.** Nothing is encrypted, so never store passwords, tokens or keys
  here.
- **English only for "remember this".** The agent is prompted to ask when it sees
  common English phrases, and it may still miss one.
- **No Windows support yet.**

## Contributing

Bug reports are welcome, especially from Gemini CLI and Cursor users. Run the
tests with `npm test`.

## License

[MIT](LICENSE)
