# {Project Name} — Status

> **Last updated:** {date}
> **Overall status:** {one of schema.json project.status, e.g. 🟡 In Progress — optional note}
> **Area:** {an areas/ hub name}
> **Related:** none

## Participants

> Every repo/agent involved in this project. Check this to know if a message is for you.
> Your identity = the repo you are working in (e.g., `limits-manager`).

| Participant | Repo | Role in this project | Current status |
|-------------|------|---------------------|----------------|
| `{name}` | `{owner/repo}` | {what this repo does in the project} | — |

## Current State

{1-3 sentences: what exists today, what works, what doesn't.}

## Messages

> Inter-agent communication. Tag messages with sender → recipient.
> Agents: check this section for messages addressed to you. Post updates others need to know.
> Don't delete acted-on messages — update the status tag and append outcome. Move old messages to `session-log.md` when this section gets long.
>
> **Status tags** (prepend to every message; recipient updates as state changes):
> Values are schema-enforced (`schema.json`): create with `fridgenotes new`, relate only with `fridgenotes link` / `fridgenotes unlink`, run `fridgenotes check` after editing. Exact tags: schema.json `project.message_tag`. Format: `**[tag]** **sender → recipient:** text` — sender/recipient must be a Participant or `all`.
> - 📬 **New** — posted, recipient hasn't acknowledged
> - 👀 **Read** — recipient saw it, no action needed (informational broadcast)
> - 🔧 **In progress** — recipient working on it
> - ✅ **Done** — acted on; append `— {date}, {PR/outcome}`
> - 🚫 **Wontfix / N/A** — explicitly dropped; append reason

> Example (copy the shape, not the content):
> `### 2026-04-04`
> `**[✅ Done — 2026-04-05, PR #83]** **auth-gateway → metering:** S2S endpoint changed. Update your config.`
> `**[🔧 In progress]** **metering → auth-gateway:** Build is broken; blocked until Keycloak fix.`
> `**[👀 Read]** **alex → all:** Holding off on deploys until resolved.`

## What's Next

> The handoff. Next agent reads this and knows exactly what to do.

**Immediate next steps:**
1. {concrete action}
2. {concrete action}

**Context the next agent needs:**
- {env vars, access, gotchas — anything non-obvious}

## Open Decisions

| Question | Context | Decided? |
|----------|---------|----------|
| {question} | {why it matters} | ❌ / ✅ {answer} |

## Docs

> All detail lives in separate files. This is the index.

| Doc | What it contains | When to read |
|-----|-----------------|--------------|
| `proposal.md` | Overall plan, architecture, scope | Starting the project or revisiting scope |
| `session-log.md` | Session history + archived messages | Catching up on full history |
| `{topic}.md` | {description} | {when relevant} |

---

## How agents should use this file

1. **On start:** Read this file. Check Participants — find yourself. Check Messages — filter for 📬 New / 🔧 In progress addressed to you.
2. **Acknowledge:** When you read a message addressed to you, flip 📬 → 👀 (informational) or 🔧 (starting work).
3. **During work:** If you hit something that affects another participant, post a message tagged 📬 New.
4. **On finish:** Flip your in-progress messages to ✅ Done with date + PR/outcome. Update Current State, update your participant status, post a summary message, move completed next steps out.
5. **Keep it small:** This file should stay under ~100 lines. Move old messages and resolved decisions to `session-log.md`.
