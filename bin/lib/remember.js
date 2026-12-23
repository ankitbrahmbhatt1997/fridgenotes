'use strict';
// When a prompt sounds like something to keep, tell the agent to ask where it belongs before saving.
// Without this, agents save it to their own memory, which no other agent (and often no other project) sees.

const path = require('path');

// ponytail: plain words, English only. A false match costs one short note the agent is told to ignore.
const LASTING = /\b(remember|don'?t forget|from now on|going forward|always|never|(every|all|any) (project|repo)s?|globally|(as|into) an? (\w+ )?(rule|memory|skill)|keep (having to )?(tell|remind)(ing)? you|save (this|that|it))\b/i;

/** The note for a prompt that may ask to keep something; '' for any other prompt. */
function rememberNote(prompt, root) {
  if (!LASTING.test(prompt)) return '';
  const global = (...parts) => path.join(root, ...parts);
  return `fridgenotes: the user may be asking to keep something for later. "Remember X" means keep X, even when it comes with another task. If so, don't save it to your built-in memory, and don't save it yet. Do any other work first, then end your reply with one short question that includes your suggestion:
- where: global (every project and agent) or only this project
- as what: a rule (how to work), a memory (a fact) or a skill (steps for a task)
Skip whatever they already told you; if both are clear, just save it. Save only what they agree to, then say where it went:
- global rule: one line under "Your rules" in ${global('AGENTS.md')}
- global memory: ${global('memory', '<name>.md')} plus a line in ${global('memory', 'MEMORY.md')} (frontmatter: name, description, metadata.type from ${global('schema.json')})
- global skill: ${global('skills', '<name>', 'SKILL.md')}; if ~/.claude/skills exists, symlink the folder there too
- project rule or memory: this repo's AGENTS.md or CLAUDE.md, whichever it uses
- project skill: this repo's .agents/skills/<name>/SKILL.md, with .claude/skills/<name> symlinked to it for Claude Code
If the prompt isn't about keeping something, ignore this note.`;
}

module.exports = { rememberNote };
