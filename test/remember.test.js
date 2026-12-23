'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { rememberNote } = require('../bin/lib/remember');

test('prompts that ask to keep something get the note', () => {
  for (const prompt of ['Remember this', 'From now on use tabs', 'always use pnpm', 'Save that as a skill', 'use tabs in every project', 'I keep having to tell you this', 'make this into a global rule']) {
    assert.match(rememberNote(prompt, '/w'), /one short question[\s\S]*\/w\/AGENTS\.md/, prompt);
  }
});

test('ordinary prompts do not', () => {
  for (const prompt of ['fix the login bug', 'add a skill level field', 'save the file as config.json', 'explain memory management']) {
    assert.strictEqual(rememberNote(prompt, '/w'), '', prompt);
  }
});
