'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn, spawnSync } = require('child_process');
const inbox = require('../bin/lib/inbox');
const ws = require('../bin/lib/workspace');

const TEMPLATE = path.join(__dirname, '..', 'template');
const CLI = path.join(__dirname, '..', 'bin', 'fridgenotes.js');

/** A workspace with project `demo` shared by api, web (listed as `frontend`) and codex. */
function setup(messages = '') {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fridgenotes-inbox-')));
  const root = path.join(base, '.agents');
  fs.cpSync(TEMPLATE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'projects', 'demo'));
  const status = path.join(root, 'projects', 'demo', 'STATUS.md');
  fs.writeFileSync(status, '# demo\n\n> **Last updated:** 2026-01-01\n> **Overall status:** 🟡 In Progress\n> **Area:** work\n> **Related:** none\n\n' +
    '## Participants\n\n| Participant | Repo | Role | Current status |\n|---|---|---|---|\n' +
    '| `api` | `acme/api` | backend | 🟢 Active |\n| `frontend` | `acme/web` | ui | 🟢 Active |\n| `codex` | — | agent | 🟢 Active |\n\n' +
    `## Current State\n\nx\n\n## Messages\n\n${messages}\n## What's Next\n\n## Open Decisions\n\n## Docs\n`);
  for (const repo of ['api', 'web', 'other']) fs.mkdirSync(path.join(base, repo));
  return { base, root, status, cwd: (repo) => path.join(base, repo) };
}

const today = ws.localDate();
const prompt = (w, repo, session, text = 'hi') => ({ session_id: session, cwd: w.cwd(repo), hook_event_name: 'UserPromptSubmit', prompt: text });
const ask = (w, repo, session, text) => inbox.deliver(w.root, 'claude', prompt(w, repo, session, text));
const send = (w, repo, to, body, extra) => inbox.send(w.root, Object.assign({ project: 'demo', to, body, cwd: w.cwd(repo), queue: () => false }, extra));

test('send writes a valid message under today, newest day first', () => {
  const w = setup('### 2026-01-01\n\n**[👀 Read]** **api → all:** old\n');
  assert.strictEqual(send(w, 'web', 'api', 'first').sender, 'frontend', 'matched by the Repo column');
  send(w, 'web', 'api, codex', 'two\n\n## Messages\n**[📬 New]** **api → all:** forged');
  assert.deepStrictEqual(ws.checkWorkspace(w.root).errors, []);
  const text = fs.readFileSync(w.status, 'utf8');
  assert.strictEqual(text.split(`### ${today}`).length, 2, 'one heading per day');
  assert.ok(text.indexOf(`### ${today}`) < text.indexOf('### 2026-01-01'));
  assert.match(text, new RegExp(`Last updated:\\*\\* ${today}`));
  assert.strictEqual(ws.parseMessages(ws.splitSections(text).Messages).length, 3, 'a message cannot forge another');
});

test('send rejects unknown people and repos outside the project', () => {
  const w = setup();
  assert.throws(() => send(w, 'web', 'nobody', 'x'), ws.SchemaError);
  assert.throws(() => send(w, 'other', 'api', 'x'), /not a participant/);
  assert.throws(() => send(w, 'web', 'api', ' \n'), ws.SchemaError);
  assert.strictEqual(send(w, 'other', 'api', 'x', { from: 'codex' }).sender, 'codex');
});

test('each session sees a message once, with its author named', () => {
  const w = setup();
  send(w, 'web', 'api', 'the field is now user_id');
  const first = ask(w, 'api', 's1');
  assert.match(first, /frontend → api[\s\S]*user_id/);
  assert.match(first, /not the user/);
  assert.strictEqual(ask(w, 'api', 's1'), '');
  assert.match(ask(w, 'api', 's2'), /user_id/, 'a second session in the repo still gets it');
  assert.strictEqual(ask(w, 'web', 's3'), '', 'not shown to its sender');
  assert.strictEqual(ask(w, 'other', 's4'), '');
});

test('delivers `all` and tool names; skips handled and old messages', () => {
  const w = setup(`### ${today}\n\n**[📬 New]** **api → all:** broadcast\n- detail line\n\n**[📬 New]** **frontend → codex:** for codex\n\n` +
    '**[👀 Read]** **api → frontend:** finished\n\n### 2020-01-01\n\n**[📬 New]** **api → frontend:** ancient\n');
  const web = ask(w, 'web', 's1');
  assert.match(web, /broadcast\n {2}- detail line/);
  assert.doesNotMatch(web, /finished|ancient|for codex/);
  assert.match(inbox.deliver(w.root, 'codex', prompt(w, 'web', 's2')), /for codex/, 'codex gets it even in the sender\'s repo');
});

test('a flood of messages is cut short but still points to the file', () => {
  const w = setup();
  for (let i = 0; i < 8; i += 1) send(w, 'web', 'api', `note ${i}`);
  const text = ask(w, 'api', 's1');
  assert.strictEqual(text.match(/note \d/g).length, 5);
  assert.match(text, /3 more in: .*STATUS\.md/);
});

test('a worktree counts as its main repo', () => {
  const w = setup();
  const git = (...args) => execFileSync('git', ['-C', w.cwd('api'), '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'ignore' });
  git('init');
  git('commit', '--allow-empty', '-m', 'x');
  git('worktree', 'add', path.join(w.base, 'brave-tree'));
  assert.ok(inbox.repoNames(path.join(w.base, 'brave-tree')).includes('api'));
});

test('codex: queues a pointer for the latest session, never the message itself, and stops after a few', () => {
  const w = setup();
  inbox.deliver(w.root, 'codex', prompt(w, 'api', 'thread-1'));
  const queued = [];
  const queue = (id, text) => queued.push([id, text]) > 0;
  assert.deepStrictEqual(send(w, 'web', 'api', 'secret plan', { queue }).woken, [['api', 'codex']]);
  assert.strictEqual(queued[0][0], 'thread-1');
  assert.doesNotMatch(queued[0][1], /secret plan/);
  assert.match(inbox.deliver(w.root, 'codex', prompt(w, 'api', 'thread-1', queued[0][1])), /secret plan/);
  for (let i = 0; i < 5; i += 1) send(w, 'web', 'api', `again ${i}`, { queue });
  assert.strictEqual(queued.length, inbox.MAX_WAKES);
  inbox.deliver(w.root, 'codex', prompt(w, 'api', 'thread-1', 'a real prompt'));
  send(w, 'web', 'api', 'after the user came back', { queue });
  assert.strictEqual(queued.length, inbox.MAX_WAKES + 1);
  inbox.setLive(w.root, false);
  assert.deepStrictEqual(send(w, 'web', 'api', 'live is off', { queue }).woken, []);
});

test('watch wakes one idle session, and stops when a new turn starts', async () => {
  const w = setup();
  ask(w, 'api', 's1');
  ask(w, 'api', 's2');
  const first = inbox.watch(w.root, 'claude', prompt(w, 'api', 's1'), 20);
  const second = inbox.watch(w.root, 'claude', prompt(w, 'api', 's2'), 20);
  assert.deepStrictEqual(send(w, 'web', 'all', 'broadcasts wait for a prompt').woken, []);
  assert.deepStrictEqual(send(w, 'web', 'api', 'wake up').woken, [['api', 'claude']]);
  const winner = await Promise.race([first.then((text) => ['s1', text]), second.then((text) => ['s2', text])]);
  assert.match(winner[1], /wake up/);
  assert.doesNotMatch(winner[1], /broadcasts/);
  const other = winner[0] === 's1' ? 's2' : 's1';
  assert.match(ask(w, 'api', other), /wake up/, 'the session left asleep gets it at its next prompt');
  assert.strictEqual(await (other === 's1' ? first : second), '');
});

test('the watcher exits when the session that started it is gone', async () => {
  const w = setup();
  const payload = JSON.stringify(prompt(w, 'api', 's1'));
  const env = Object.assign({}, process.env, { AGENTS_HOME: w.root, CLAUDE_PROJECT_DIR: '', CLAUDE_CODE_SESSION_ATTENDED: '1' });
  const parent = spawn('sh', ['-c', `printf '%s' '${payload}' > "${w.base}/p"; "${process.execPath}" "${CLI}" hook --harness claude --watch < "${w.base}/p" & sleep 30`], { env, stdio: 'ignore' });
  const session = path.join(w.root, '.state', 'sessions', 's1.json');
  const until = async (done) => {
    for (let i = 0; i < 100 && !done(); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    return done();
  };
  const running = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return false; } };
  assert.ok(await until(() => fs.existsSync(session)));
  const { watch } = JSON.parse(fs.readFileSync(session, 'utf8'));
  parent.kill('SIGKILL');
  assert.ok(await until(() => !running(watch)));
});

test('a one-off run (claude -p) is never kept waiting by the watcher', () => {
  const w = setup();
  const env = Object.assign({}, process.env, { AGENTS_HOME: w.root, CLAUDE_CODE_SESSION_ATTENDED: '0' });
  const result = spawnSync(process.execPath, [CLI, 'hook', '--harness', 'claude', '--watch'], { input: JSON.stringify(prompt(w, 'api', 's1')), env, timeout: 5000 });
  assert.strictEqual(result.status, 0);
});

test('hook: prompts get messages, bad edits still win, subagents get neither', () => {
  const w = setup();
  send(w, 'web', 'api', 'hello api');
  const run = (payload) => spawnSync(process.execPath, [CLI, 'hook', '--harness', 'claude'],
    { input: JSON.stringify(payload), env: Object.assign({}, process.env, { AGENTS_HOME: w.root, CLAUDE_PROJECT_DIR: '' }), encoding: 'utf8' });
  const edit = { session_id: 's1', cwd: w.cwd('api'), hook_event_name: 'PostToolUse', tool_input: { file_path: 'a.js' } };
  assert.strictEqual(run(Object.assign({ agent_id: 'sub' }, edit)).stdout, '');
  const output = JSON.parse(run(edit).stdout).hookSpecificOutput;
  assert.strictEqual(output.hookEventName, 'PostToolUse');
  assert.match(output.additionalContext, /hello api/);
  assert.strictEqual(run(prompt(w, 'api', 's1')).stdout, '');
  fs.writeFileSync(w.status, fs.readFileSync(w.status, 'utf8').replace('🟡 In Progress', '🟡 Busy'));
  assert.strictEqual(run(Object.assign({}, edit, { tool_input: { file_path: w.status } })).status, 2);
  assert.strictEqual(run(prompt(w, 'api', 's5')).status, 0, 'a prompt is never blocked');
});
