'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const install = require('../bin/lib/install');
const ws = require('../bin/lib/workspace');

const PACKAGE_BIN = path.join(__dirname, '..', 'bin');
const TEMPLATE = path.join(__dirname, '..', 'template');
const ALL = ['claude', 'codex', 'gemini', 'cursor'];

/** A fake home with all four tools installed and some pre-existing user config. */
function makeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fridgenotes-home-'));
  for (const dir of ['.claude', '.codex', '.gemini', '.cursor']) fs.mkdirSync(path.join(home, dir));
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), '# My rules\nAlways use tabs.\n');
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'),
    JSON.stringify({ model: 'opus', hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] }] } }, null, 2) + '\n');
  fs.writeFileSync(path.join(home, '.gemini', 'GEMINI.md'), 'Be brief.\n');
  return { home, root: path.join(home, '.agents') };
}

function installAll(ctx) {
  install.createWorkspace(TEMPLATE, ctx.root, ctx.home);
  install.installCli(PACKAGE_BIN, ctx.root, process.execPath);
  install.planInstall(ctx, ALL).forEach(install.applyAction);
}

const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

test('install wires all four tools and the workspace is valid', () => {
  const ctx = makeHome();
  installAll(ctx);
  assert.deepStrictEqual(ws.checkWorkspace(ctx.root).errors, []);
  assert.match(read(ctx.home, '.claude', 'CLAUDE.md'), /^# My rules\nAlways use tabs\.\n[\s\S]*@~\/\.agents\/AGENTS\.md/);
  assert.strictEqual(fs.realpathSync(path.join(ctx.home, '.claude', 'skills', 'project-status')), fs.realpathSync(path.join(ctx.root, 'skills', 'project-status')));
  const claude = JSON.parse(read(ctx.home, '.claude', 'settings.json'));
  assert.strictEqual(claude.model, 'opus');
  assert.strictEqual(claude.hooks.PostToolUse.length, 2, 'existing hook kept, ours added');
  assert.strictEqual(fs.readlinkSync(path.join(ctx.home, '.codex', 'AGENTS.md')), path.join(ctx.root, 'AGENTS.md'));
  assert.match(read(ctx.home, '.gemini', 'GEMINI.md'), /^Be brief\.\n[\s\S]*Read ~\/\.agents\/AGENTS\.md/);
  assert.match(JSON.parse(read(ctx.home, '.codex', 'hooks.json')).hooks.PostToolUse[0].hooks[0].command, /fridgenotes" hook --harness codex$/);
  assert.strictEqual(JSON.parse(read(ctx.home, '.cursor', 'hooks.json')).version, 1);
  assert.ok(fs.existsSync(path.join(ctx.home, '.claude', 'settings.json.fridgenotes-backup')));
});

test('install is idempotent: nothing left to do the second time', () => {
  const ctx = makeHome();
  installAll(ctx);
  assert.deepStrictEqual(install.planInstall(ctx, ALL), []);
});

test('a CLAUDE.md the user linked to AGENTS.md is left alone by install and uninstall', () => {
  const ctx = makeHome();
  const claudeMd = path.join(ctx.home, '.claude', 'CLAUDE.md');
  fs.unlinkSync(claudeMd);
  fs.symlinkSync('../.agents/AGENTS.md', claudeMd);
  install.createWorkspace(TEMPLATE, ctx.root, ctx.home);
  const before = read(ctx.root, 'AGENTS.md');
  installAll(ctx);
  assert.strictEqual(read(ctx.root, 'AGENTS.md'), before, 'AGENTS.md must not import itself');
  assert.deepStrictEqual(install.planInstall(ctx, ALL), []);
  install.uninstall(ctx);
  assert.strictEqual(fs.readlinkSync(claudeMd), '../.agents/AGENTS.md');
});

test('an existing workspace is never overwritten', () => {
  const ctx = makeHome();
  fs.mkdirSync(ctx.root);
  fs.writeFileSync(path.join(ctx.root, 'AGENTS.md'), 'my own rules\n');
  install.createWorkspace(TEMPLATE, ctx.root, ctx.home);
  assert.strictEqual(read(ctx.root, 'AGENTS.md'), 'my own rules\n');
  assert.ok(fs.existsSync(path.join(ctx.root, 'schema.json')));
});

test('a custom AGENTS_HOME is written into the copied instructions', () => {
  const ctx = makeHome();
  ctx.root = path.join(ctx.home, 'notes', 'agents');
  install.createWorkspace(TEMPLATE, ctx.root, ctx.home);
  assert.match(read(ctx.root, 'AGENTS.md'), /~\/notes\/agents\/bin\/fridgenotes check/);
});

test('uninstall restores user files exactly and keeps the workspace', () => {
  const ctx = makeHome();
  const before = {
    claudeMd: read(ctx.home, '.claude', 'CLAUDE.md'),
    settings: JSON.parse(read(ctx.home, '.claude', 'settings.json')),
    gemini: read(ctx.home, '.gemini', 'GEMINI.md'),
  };
  installAll(ctx);
  install.uninstall(ctx);
  assert.strictEqual(read(ctx.home, '.claude', 'CLAUDE.md'), before.claudeMd);
  assert.deepStrictEqual(JSON.parse(read(ctx.home, '.claude', 'settings.json')), before.settings);
  assert.strictEqual(read(ctx.home, '.gemini', 'GEMINI.md'), before.gemini);
  assert.ok(!fs.existsSync(path.join(ctx.home, '.codex', 'AGENTS.md')));
  assert.ok(!fs.existsSync(path.join(ctx.home, '.claude', 'skills', 'project-status')));
  assert.ok(!fs.existsSync(path.join(ctx.home, '.cursor', 'hooks.json')), 'file fridgenotes created is removed');
  assert.ok(!fs.existsSync(path.join(ctx.home, '.codex', 'hooks.json')));
  assert.ok(fs.existsSync(path.join(ctx.root, 'AGENTS.md')));
});

test('hook responses match what each tool reads back', () => {
  assert.deepStrictEqual(install.hookResponse('claude', []), { code: 0, stdout: '', stderr: '' });
  const claude = install.hookResponse('claude', ['bad status']);
  assert.strictEqual(claude.code, 2);
  assert.match(claude.stderr, /- bad status/);
  assert.strictEqual(install.hookResponse('codex', ['x']).code, 2);
  assert.match(JSON.parse(install.hookResponse('gemini', ['x']).stdout).hookSpecificOutput.additionalContext, /- x/);
  assert.match(JSON.parse(install.hookResponse('cursor', ['x']).stdout).additional_context, /- x/);
});

test('hook only checks when the edit touched the workspace', () => {
  const root = '/Users/a/.agents';
  assert.ok(install.touchesWorkspace('{"tool_input":{"file_path":"/Users/a/.agents/log.md"}}', root));
  assert.ok(install.touchesWorkspace('{"tool_input":{"command":"cat ~/.agents/log.md"}}', root));
  assert.ok(install.touchesWorkspace('{"cwd":"/Users/a/code","tool_input":{"command":"rm ../.agents/log.md"}}', root));
  assert.ok(!install.touchesWorkspace('{"tool_input":{"file_path":"/Users/a/code/app.js"}}', root));
});

test('end to end: installed launcher runs check and the hook feeds errors back', () => {
  const ctx = makeHome();
  installAll(ctx);
  const launcher = path.join(ctx.root, 'bin', 'fridgenotes');
  const env = Object.assign({}, process.env, { HOME: path.join(ctx.home, 'elsewhere') }); // the launcher knows its own workspace
  delete env.AGENTS_HOME;
  assert.match(execFileSync(launcher, ['check'], { env, encoding: 'utf8' }), /0 error\(s\)/);
  execFileSync(launcher, ['new', 'demo', 'work'], { env });
  const status = path.join(ctx.root, 'projects', 'demo', 'STATUS.md');
  fs.writeFileSync(status, read(status).replace('⚪ Not Started', '🟢 Mostly done'));
  const payload = JSON.stringify({ tool_input: { file_path: status } });
  const result = spawnSync(launcher, ['hook', '--harness', 'claude'], { env, input: payload, encoding: 'utf8' });
  assert.strictEqual(result.status, 2);
  assert.match(result.stderr, /Mostly done/);
});
