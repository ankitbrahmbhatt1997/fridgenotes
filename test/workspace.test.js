'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ws = require('../bin/lib/workspace');

const TEMPLATE = path.join(__dirname, '..', 'template');

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fridgenotes-ws-'));
  fs.cpSync(TEMPLATE, root, { recursive: true });
  for (const name of ['alpha', 'beta', 'gamma']) writeProject(root, name);
  return root;
}

function writeProject(root, name, { status = '🟡 In Progress', extra = '' } = {}) {
  fs.mkdirSync(path.join(root, 'projects', name), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', name, 'STATUS.md'),
    `# ${name}\n\n> **Last updated:** 2026-12-10\n> **Overall status:** ${status}\n> **Area:** work\n> **Related:** none\n\n` +
    '## Participants\n\n| Participant | Repo | Role | Current status |\n|---|---|---|---|\n| `alex` | person | owner | 🟢 Active |\n\n' +
    `## Current State\n\nx\n\n## Messages\n\n${extra}\n\n## What's Next\n\n## Open Decisions\n\n## Docs\n`);
}

const errors = (root) => ws.checkWorkspace(root).errors;
const related = (root, name) =>
  Object.fromEntries(ws.parseRelated(ws.parseHeader(fs.readFileSync(path.join(root, 'projects', name, 'STATUS.md'), 'utf8')).Related));

test('a valid workspace passes', () => {
  assert.deepStrictEqual(errors(makeWorkspace()), []);
});

test('link writes the inverse on both sides, unlink removes both', () => {
  const root = makeWorkspace();
  ws.link(root, 'alpha', 'parent', 'beta');
  assert.deepStrictEqual(related(root, 'alpha'), { beta: 'parent' });
  assert.deepStrictEqual(related(root, 'beta'), { alpha: 'child' });
  ws.link(root, 'alpha', 'sibling', 'gamma');
  assert.deepStrictEqual(related(root, 'gamma'), { alpha: 'sibling' });
  assert.deepStrictEqual(errors(root), []);
  ws.unlink(root, 'beta', 'alpha');
  assert.deepStrictEqual(related(root, 'beta'), {});
  assert.deepStrictEqual(related(root, 'alpha'), { gamma: 'sibling' });
});

test('link rejects unknown relation, self, duplicate and second parent', () => {
  const root = makeWorkspace();
  assert.throws(() => ws.link(root, 'alpha', 'feeds', 'beta'), ws.SchemaError);
  assert.throws(() => ws.link(root, 'alpha', 'parent', 'alpha'), ws.SchemaError);
  ws.link(root, 'alpha', 'parent', 'beta');
  assert.throws(() => ws.link(root, 'beta', 'child', 'alpha'), ws.SchemaError);
  assert.throws(() => ws.link(root, 'alpha', 'parent', 'gamma'), ws.SchemaError);
});

test('one-sided relation is an error', () => {
  const root = makeWorkspace();
  const file = path.join(root, 'projects', 'alpha', 'STATUS.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('**Related:** none', '**Related:** [beta](../beta/STATUS.md) (parent)'));
  assert.match(errors(root).join('\n'), /does not list alpha as child/);
});

test('bad status, area, message tag and comments are errors; notes after a status are fine', () => {
  const root = makeWorkspace();
  writeProject(root, 'alpha', { status: '🟢 Mostly done' });
  writeProject(root, 'beta', { status: '🟡 In Progress — waiting on review', extra: '**[📨 New]** **alex → all:** hi' });
  writeProject(root, 'gamma', { extra: '<!-- **[📬 New]** **alex → all:** hidden -->' });
  const text = errors(root).join('\n');
  assert.match(text, /alpha.*Overall status '🟢 Mostly done'/);
  assert.match(text, /message tag '📨 New'/);
  assert.match(text, /HTML comments/);
  assert.doesNotMatch(text, /beta.*Overall status/);
});

test('new project from the template passes the check', () => {
  const root = makeWorkspace();
  const file = ws.newProject(root, 'delta', 'personal', '2026-12-18');
  assert.match(fs.readFileSync(file, 'utf8'), /\*\*Overall status:\*\* ⚪ Not Started/);
  assert.deepStrictEqual(errors(root), []);
  assert.throws(() => ws.newProject(root, 'delta', 'personal'), ws.SchemaError);
  assert.throws(() => ws.newProject(root, 'epsilon', 'nowhere'), ws.SchemaError);
});

test('memory facts must be indexed and typed; log lines must name a project or area', () => {
  const root = makeWorkspace();
  fs.writeFileSync(path.join(root, 'memory', 'tabs.md'), '---\nname: tabs\nmetadata:\n  type: opinion\n---\nUse tabs.\n');
  fs.appendFileSync(path.join(root, 'log.md'), '2026-12-18 · nowhere · did a thing\n');
  const text = errors(root).join('\n');
  assert.match(text, /tabs.md: type must be one of/);
  assert.match(text, /tabs.md: not listed in memory\/MEMORY.md/);
  assert.match(text, /'nowhere' is not a project or area/);
});
