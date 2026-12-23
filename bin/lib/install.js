'use strict';
// Install fridgenotes into a home directory: create the workspace and wire each agent tool
// (instructions, skills, check-after-edit hook). Every change is a declarative action, so
// the same list drives init (apply), doctor (what's missing) and uninstall (reverse).

const fs = require('fs');
const path = require('path');

const BLOCK_START = '<!-- fridgenotes:start -->';
const BLOCK_END = '<!-- fridgenotes:end -->';
const HOOK_PATTERN = /fridgenotes"? hook --harness/;
const BACKUP_SUFFIX = '.fridgenotes-backup';
const SHOWS_MESSAGES = 'shows new messages and asks where to save things you want remembered';
/** A little over the watcher's own limit (LIVE_HOURS in inbox.js), so it ends by itself. */
const WATCH_TIMEOUT_SECONDS = 4 * 60 * 60 + 60;

/** `~/x` style path for files agents read; absolute paths stay as they are outside home. */
function tildePath(home, file) {
  return file === home || file.startsWith(home + path.sep) ? '~' + file.slice(home.length) : file;
}

const exists = (file) => {
  try {
    fs.lstatSync(file);
    return true;
  } catch (error) {
    return false;
  }
};
const readText = (file) => (exists(file) ? fs.readFileSync(file, 'utf8') : '');
const readJson = (file) => {
  const text = readText(file).trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${error.message}); fix it, then run again`);
  }
};
const linkTarget = (file) => {
  try {
    return path.resolve(path.dirname(file), fs.readlinkSync(file));
  } catch (error) {
    return null;
  }
};

/** Append a marked block to text. */
function addBlock(text, body) {
  const prefix = text === '' || text.endsWith('\n') ? text : text + '\n';
  return `${prefix}${prefix ? '\n' : ''}${BLOCK_START}\n${body}\n${BLOCK_END}\n`;
}

/** Remove the marked block (and the blank line before it) from text. */
function removeBlock(text) {
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END);
  if (start < 0 || end < 0) return text;
  const before = text.slice(0, start).replace(/\n\n$/, '\n');
  return before + text.slice(end + BLOCK_END.length).replace(/^\n/, '');
}

const isOurHook = (handler) => typeof handler.command === 'string' && HOOK_PATTERN.test(handler.command);
const hasOurHook = (config, event) =>
  ((config.hooks || {})[event] || []).some((entry) => isOurHook(entry) || (entry.hooks || []).some(isOurHook));

/** Return config with `entry` added under hooks[event]; existing hooks are kept. */
function addHook(config, event, entry) {
  const next = JSON.parse(JSON.stringify(config));
  next.hooks = next.hooks || {};
  next.hooks[event] = (next.hooks[event] || []).concat([entry]);
  return next;
}

/** Return config with every fridgenotes hook handler removed, dropping groups and events left empty. */
function removeHooks(config) {
  const next = JSON.parse(JSON.stringify(config));
  for (const event of Object.keys(next.hooks || {})) {
    next.hooks[event] = next.hooks[event]
      .filter((entry) => !isOurHook(entry))
      .map((entry) => (entry.hooks ? Object.assign({}, entry, { hooks: entry.hooks.filter((h) => !isOurHook(h)) }) : entry))
      .filter((entry) => !entry.hooks || entry.hooks.length > 0);
    if (next.hooks[event].length === 0) delete next.hooks[event];
  }
  if (next.hooks && Object.keys(next.hooks).length === 0) delete next.hooks;
  return next;
}

/** Instructions for tools without import syntax: link to AGENTS.md if free, else append a pointer block. */
function instructionAction(harness, file, ctx) {
  const agentsFile = path.join(ctx.root, 'AGENTS.md');
  const agentsTilde = tildePath(ctx.home, agentsFile);
  if (!exists(file)) return { harness, type: 'symlink', link: file, target: agentsFile, describe: `link ${tildePath(ctx.home, file)} → ${agentsTilde}` };
  if (linkTarget(file) === agentsFile || readText(file).includes(agentsTilde) || readText(file).includes(agentsFile)) return null;
  const memoryTilde = tildePath(ctx.home, path.join(ctx.root, 'memory', 'MEMORY.md'));
  const body = `Read ${agentsTilde} and ${memoryTilde} at the start of every session: they are the shared instructions and memory for every agent on this machine.`;
  return { harness, type: 'block', file, body, describe: `add a pointer to ${agentsTilde} in ${tildePath(ctx.home, file)}` };
}

function hookAction(harness, file, event, entry, ctx, base, purpose = 'runs fridgenotes check after edits and shows new messages') {
  const config = readJson(file);
  if (hasOurHook(config, event)) return null;
  return { harness, type: 'hook', file, event, entry, base: base || {}, describe: `add the ${event} hook to ${tildePath(ctx.home, file)} that ${purpose}` };
}

/** Every agent tool fridgenotes knows how to wire. `dir` decides whether the tool is installed. */
const HARNESSES = {
  claude: {
    dir: '.claude',
    actions(ctx, command) {
      const claudeDir = path.join(ctx.home, '.claude');
      const claudeMd = path.join(claudeDir, 'CLAUDE.md');
      const agentsTilde = tildePath(ctx.home, path.join(ctx.root, 'AGENTS.md'));
      const memoryTilde = tildePath(ctx.home, path.join(ctx.root, 'memory', 'MEMORY.md'));
      const actions = [];
      // A CLAUDE.md linked to AGENTS.md already loads it; writing through the link would make AGENTS.md import itself.
      const linked = linkTarget(claudeMd) === path.join(ctx.root, 'AGENTS.md');
      if (!linked && !readText(claudeMd).includes(`@${agentsTilde}`)) {
        actions.push({ harness: 'claude', type: 'block', file: claudeMd, body: `@${agentsTilde}\n@${memoryTilde}`, describe: `import ${agentsTilde} and memory in ~/.claude/CLAUDE.md` });
      }
      for (const skill of skillNames(ctx.root)) {
        const linkPath = path.join(claudeDir, 'skills', skill);
        if (!exists(linkPath)) actions.push({ harness: 'claude', type: 'symlink', link: linkPath, target: path.join(ctx.root, 'skills', skill), describe: `link skill ${skill} into ~/.claude/skills` });
      }
      actions.push(hookAction('claude', path.join(claudeDir, 'settings.json'), 'PostToolUse',
        { matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash', hooks: [{ type: 'command', command: `${command} --harness claude` }] }, ctx));
      actions.push(hookAction('claude', path.join(claudeDir, 'settings.json'), 'UserPromptSubmit',
        { hooks: [{ type: 'command', command: `${command} --harness claude` }] }, ctx, {}, SHOWS_MESSAGES));
      // Runs beside an idle session and wakes it (exit 2) when a message arrives.
      actions.push(hookAction('claude', path.join(claudeDir, 'settings.json'), 'Stop',
        { hooks: [{ type: 'command', command: `${command} --harness claude --watch`, asyncRewake: true, timeout: WATCH_TIMEOUT_SECONDS }] }, ctx, {}, 'wakes an idle session when a message arrives (turn off with fridgenotes live off)'));
      return actions;
    },
  },
  codex: {
    dir: '.codex',
    actions(ctx, command) {
      const codexDir = path.join(ctx.home, '.codex');
      return [
        instructionAction('codex', path.join(codexDir, 'AGENTS.md'), ctx),
        hookAction('codex', path.join(codexDir, 'hooks.json'), 'PostToolUse',
          { matcher: 'apply_patch|Edit|Write|Bash', hooks: [{ type: 'command', command: `${command} --harness codex` }] }, ctx),
        hookAction('codex', path.join(codexDir, 'hooks.json'), 'UserPromptSubmit',
          { hooks: [{ type: 'command', command: `${command} --harness codex` }] }, ctx, {}, SHOWS_MESSAGES),
      ];
    },
    note: 'Codex skips new hooks until you trust them: open Codex and run /hooks once.',
  },
  gemini: {
    dir: '.gemini',
    actions(ctx, command) {
      const geminiDir = path.join(ctx.home, '.gemini');
      return [
        instructionAction('gemini', path.join(geminiDir, 'GEMINI.md'), ctx),
        hookAction('gemini', path.join(geminiDir, 'settings.json'), 'AfterTool',
          { matcher: 'write_file|replace|run_shell_command', hooks: [{ type: 'command', name: 'fridgenotes-check', command: `${command} --harness gemini` }] }, ctx),
        hookAction('gemini', path.join(geminiDir, 'settings.json'), 'BeforeAgent',
          { hooks: [{ type: 'command', name: 'fridgenotes-messages', command: `${command} --harness gemini` }] }, ctx, {}, SHOWS_MESSAGES),
      ];
    },
  },
  cursor: {
    dir: '.cursor',
    actions(ctx, command) {
      return [hookAction('cursor', path.join(ctx.home, '.cursor', 'hooks.json'), 'postToolUse', { command: `${command} --harness cursor` }, ctx, { version: 1 })];
    },
    // ponytail: Cursor keeps global rules in its settings UI, not a file; the fridgenotes skill covers most of it.
    note: 'Cursor has no global instructions file. Paste this into Cursor Settings → Rules → User Rules:\n  Read ~/.agents/AGENTS.md at the start of every task and follow it.',
  },
};

function skillNames(root) {
  const dir = path.join(root, 'skills');
  return exists(dir) ? fs.readdirSync(dir).filter((name) => exists(path.join(dir, name, 'SKILL.md'))).sort() : [];
}

/** Names of the agent tools installed under `home`. */
function detectHarnesses(home) {
  return Object.keys(HARNESSES).filter((name) => exists(path.join(home, HARNESSES[name].dir)));
}

/** The hook command each tool runs; quoted absolute path so it works without ~ expansion. */
function hookCommand(root) {
  return `"${path.join(root, 'bin', 'fridgenotes')}" hook`;
}

/** Actions still needed to wire `harnesses`; an empty list means fully installed. */
function planInstall(ctx, harnesses) {
  const command = hookCommand(ctx.root);
  return harnesses.flatMap((name) => HARNESSES[name].actions(ctx, command)).filter(Boolean);
}

/** Keep one copy of the user's own file; a file fridgenotes already changed or created is not an original. */
function backup(file) {
  const ours = /hook --harness/.test(readText(file)) || readText(file).includes(BLOCK_START);
  if (exists(file) && !ours && !exists(file + BACKUP_SUFFIX)) fs.copyFileSync(file, file + BACKUP_SUFFIX);
}

/** Apply one action. Existing files are backed up once and never overwritten wholesale. */
function applyAction(action) {
  const file = action.file || action.link;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (action.type === 'symlink') {
    fs.symlinkSync(action.target, action.link);
  } else if (action.type === 'block') {
    backup(action.file);
    fs.writeFileSync(action.file, addBlock(readText(action.file), action.body));
  } else if (action.type === 'hook') {
    backup(action.file);
    const config = Object.assign({}, action.base, readJson(action.file));
    fs.writeFileSync(action.file, JSON.stringify(addHook(config, action.event, action.entry), null, 2) + '\n');
  }
}

/** Copy template files that don't exist yet into the workspace; never overwrite. Returns created paths. */
function createWorkspace(templateDir, root, home) {
  const created = [];
  const rootTilde = tildePath(home, root);
  const walk = (from, to) => {
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const source = path.join(from, entry.name);
      const destination = path.join(to, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(destination, { recursive: true });
        walk(source, destination);
      } else if (!exists(destination)) {
        const text = fs.readFileSync(source, 'utf8');
        fs.writeFileSync(destination, rootTilde === '~/.agents' ? text : text.split('~/.agents').join(rootTilde));
        created.push(destination);
      }
    }
  };
  fs.mkdirSync(root, { recursive: true });
  walk(templateDir, root);
  return created;
}

/** Copy the CLI into <root>/bin and write a launcher pinned to this Node binary and this workspace. */
function installCli(packageBin, root, nodePath) {
  const bin = path.join(root, 'bin');
  fs.mkdirSync(path.join(bin, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(packageBin, 'fridgenotes.js'), path.join(bin, 'fridgenotes.js'));
  for (const file of fs.readdirSync(path.join(packageBin, 'lib'))) {
    fs.copyFileSync(path.join(packageBin, 'lib', file), path.join(bin, 'lib', file));
  }
  // ponytail: pinned to the Node that ran init; `fridgenotes doctor` flags it if that Node is removed.
  const launcher = path.join(bin, 'fridgenotes');
  fs.writeFileSync(launcher, `#!/bin/sh\nbin="$(cd "$(dirname "$0")" && pwd)"\nexport AGENTS_HOME="\${AGENTS_HOME:-$(dirname "$bin")}"\nexec "${nodePath}" "$bin/fridgenotes.js" "$@"\n`);
  fs.chmodSync(launcher, 0o755);
  return launcher;
}

/** Write `text`, or delete the file if fridgenotes created it (no backup) and nothing else is left. */
function writeOrDelete(file, text, emptyForms) {
  const empty = [].concat(emptyForms).includes(text);
  if (empty && !exists(file + BACKUP_SUFFIX)) fs.unlinkSync(file);
  else fs.writeFileSync(file, text);
}

/** Undo everything fridgenotes added to the agent tools under `home`. Returns what was removed. */
function uninstall(ctx) {
  const removed = [];
  for (const name of Object.keys(HARNESSES)) {
    const dir = path.join(ctx.home, HARNESSES[name].dir);
    if (!exists(dir)) continue;
    const skills = path.join(dir, 'skills');
    if (exists(skills)) {
      for (const entry of fs.readdirSync(skills)) {
        const file = path.join(skills, entry);
        const target = linkTarget(file);
        if (target && target.startsWith(path.join(ctx.root, 'skills') + path.sep)) {
          fs.unlinkSync(file);
          removed.push(file);
        }
      }
    }
    for (const entry of fs.readdirSync(dir)) {
      const file = path.join(dir, entry);
      if (linkTarget(file) === path.join(ctx.root, 'AGENTS.md')) {
        if (name === 'claude') continue; // setup never links CLAUDE.md, so this link is the user's
        fs.unlinkSync(file);
        removed.push(file);
      } else if (entry.endsWith('.md') && readText(file).includes(BLOCK_START)) {
        writeOrDelete(file, removeBlock(readText(file)), '');
        removed.push(file);
      } else if (entry.endsWith('.json') && readText(file).includes('hook --harness')) {
        writeOrDelete(file, JSON.stringify(removeHooks(readJson(file)), null, 2) + '\n', ['{}\n', '{\n  "version": 1\n}\n']);
        removed.push(file);
      }
    }
  }
  return removed;
}

/** Format check errors the way each tool feeds hook output back to the agent. */
function hookResponse(harness, errors) {
  if (errors.length === 0) return { code: 0, stdout: '', stderr: '' };
  const message = 'fridgenotes check failed. Fix these before continuing (allowed values are in schema.json):\n' +
    errors.map((error) => `- ${error}`).join('\n');
  if (harness === 'gemini' || harness === 'cursor') return contextResponse(harness, 'AfterTool', message);
  return { code: 2, stdout: '', stderr: message }; // Claude Code and Codex: exit 2 sends stderr to the agent
}

/** Pass `text` to the agent as extra context, the way each tool reads it. */
function contextResponse(harness, event, text) {
  if (!text) return { code: 0, stdout: '', stderr: '' };
  const output = harness === 'cursor' ? { additional_context: text }
    : { hookSpecificOutput: { hookEventName: event, additionalContext: text } };
  return { code: 0, stdout: JSON.stringify(output), stderr: '' };
}

/** Whether a hook payload (raw stdin) mentions the workspace; edits elsewhere skip the check. */
function touchesWorkspace(rawPayload, root) {
  // ponytail: matches the folder name so relative paths count too; a stray match only costs one extra check.
  return rawPayload.includes(path.basename(root));
}

module.exports = {
  HARNESSES,
  addBlock,
  removeBlock,
  addHook,
  removeHooks,
  detectHarnesses,
  planInstall,
  applyAction,
  createWorkspace,
  installCli,
  uninstall,
  hookResponse,
  contextResponse,
  touchesWorkspace,
  tildePath,
};
