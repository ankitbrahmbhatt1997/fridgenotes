---
name: my-status
description: Show the user's live status for an area of their work or life (e.g. work, personal): boards they track, open PRs and review requests, active projects, recent work log. Use when the user asks "what's my status", "what am I working on", "what's on my plate", "what did I do this week", or asks to start/stop tracking a board, repo or source in an area hub.
---

# My status

Area hubs live in `~/.agents/areas/<area>.md`. A hub lists **sources**, never values. Always fetch live.

## Show status
1. Pick the hub: the area the user named; if none, the only hub; else ask. `ls ~/.agents/areas/`
2. Run every source in the hub, in parallel where possible. If one fails (auth, network), show `⚠ <source>: <error>` and keep going.
3. Print one compact view, sections in hub order, most urgent first:
   ```
   <Area> — <date>
   Needs you: <review requests, blocked projects, overdue items>
   Board: <in progress>, <todo count>
   PRs: <n> open · <m> awaiting your review
   Projects: <name> <status> → <next step>
   This week: <log lines, condensed>
   ```
4. Read-only. Don't edit boards, PRs or STATUS files from this skill.

## "What did I do this <period>?"
Filter `~/.agents/log.md` by date. Optionally add merged PRs:
`gh search prs --author @me --merged-at ">=<YYYY-MM-DD>" --json number,title,repository`.

## Track / untrack a source
Add or remove one line in the hub, with the exact command or skill to use. Show the user the diff.

## New area
Create `~/.agents/areas/<area>.md` with the same shape. The file name becomes a valid `Area` value.
