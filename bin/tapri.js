#!/usr/bin/env node
'use strict';

const USAGE = `tapri: shared memory, skills and project status for your coding agents.

You run:
  tapri [init] [--yes]        create ~/.agents and connect your agent tools (default)
  tapri doctor                show what's connected and what's missing
  tapri uninstall [--yes]     remove what init added to your agent tools; your notes stay

Your agents run:
  tapri check                              validate the workspace; exit 1 on errors
  tapri new <project> <area>               create a project from the template
  tapri link <project> <relation> <target> make <target> the <relation> of <project>; inverse written
  tapri unlink <project> <target>          remove the relation from both sides
  tapri hook --harness <name>              after-edit hook adapter (payload on stdin)

Set AGENTS_HOME to use a folder other than ~/.agents.`;

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error(`tapri needs Node 18 or newer (this is ${process.version}).`);
  process.exit(1);
}

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const workspace = require('./lib/workspace');
const install = require('./lib/install');

const home = os.homedir();
const root = path.resolve(process.env.AGENTS_HOME || path.join(home, '.agents'));
const ctx = { home, root };

function confirm(question, assumeYes) {
  if (assumeYes) return Promise.resolve(true);
  if (!process.stdin.isTTY) {
    console.error('Not an interactive terminal; re-run with --yes to apply.');
    return Promise.resolve(false);
  }
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => prompt.question(`${question} [y/N] `, (answer) => {
    prompt.close();
    resolve(/^y(es)?$/i.test(answer.trim()));
  }));
}

function printCheck() {
  const { errors, warnings } = workspace.checkWorkspace(root);
  warnings.forEach((warning) => console.log(`warn: ${warning}`));
  errors.forEach((error) => console.log(`error: ${error}`));
  console.log(`${errors.length} error(s), ${warnings.length} warning(s)`);
  return errors.length ? 1 : 0;
}

async function init(assumeYes) {
  const templateDir = path.join(__dirname, '..', 'template');
  if (!fs.existsSync(templateDir)) throw new Error('run npx github:ankitbrahmbhatt1997/tapri to install or update; this copy has no template');
  const harnesses = install.detectHarnesses(home);
  const fresh = !fs.existsSync(path.join(root, 'AGENTS.md'));
  console.log(fresh ? `Will create ${install.tildePath(home, root)} (shared instructions, memory, projects, skills).`
    : `Using existing ${install.tildePath(home, root)}; only missing files are added, nothing is overwritten.`);
  console.log(`Agent tools found: ${harnesses.length ? harnesses.join(', ') : 'none'}`);
  if (!(await confirm('Continue?', assumeYes))) return 1;

  install.createWorkspace(templateDir, root, home);
  install.installCli(__dirname, root, process.execPath);
  const actions = install.planInstall(ctx, harnesses);
  if (actions.length) {
    console.log('\nChanges to your agent tools (existing files are backed up once as *.tapri-backup):');
    actions.forEach((action) => console.log(`  ${action.harness}: ${action.describe}`));
    if (!(await confirm('Apply these changes?', assumeYes))) return 1;
    actions.forEach(install.applyAction);
  }
  harnesses.filter((name) => install.HARNESSES[name].note).forEach((name) => console.log(`\n${name}: ${install.HARNESSES[name].note}`));
  console.log(`\nCheck the setup any time with ${install.tildePath(home, path.join(root, 'bin', 'tapri'))} doctor`);
  console.log(`\nDone. Open any agent and try: "Start a project called demo in the personal area."`);
  return printCheck();
}

function doctor() {
  const launcher = path.join(root, 'bin', 'tapri');
  let healthy = fs.existsSync(path.join(root, 'AGENTS.md'));
  console.log(`${healthy ? '✓' : '✗'} workspace ${install.tildePath(home, root)}`);
  const pinnedNode = fs.existsSync(launcher) ? (/exec "([^"]+)"/.exec(fs.readFileSync(launcher, 'utf8')) || [])[1] : null;
  const cliOk = Boolean(pinnedNode && fs.existsSync(pinnedNode));
  console.log(`${cliOk ? '✓' : '✗'} CLI ${install.tildePath(home, launcher)}${cliOk ? '' : ' (missing or its Node is gone; run npx github:ankitbrahmbhatt1997/tapri)'}`);
  healthy = healthy && cliOk;
  for (const name of install.detectHarnesses(home)) {
    const missing = healthy ? install.planInstall(ctx, [name]) : [];
    console.log(`${missing.length ? '✗' : '✓'} ${name}`);
    missing.forEach((action) => console.log(`    missing: ${action.describe}`));
    if (install.HARNESSES[name].note) console.log(`    note: ${install.HARNESSES[name].note.split('\n').join('\n    ')}`);
    healthy = healthy && missing.length === 0;
  }
  if (fs.existsSync(path.join(root, 'schema.json'))) healthy = printCheck() === 0 && healthy;
  return healthy ? 0 : 1;
}

async function uninstall(assumeYes) {
  console.log(`Removes what tapri added to your agent tools. ${install.tildePath(home, root)} (your notes) is kept.`);
  if (!(await confirm('Continue?', assumeYes))) return 1;
  install.uninstall(ctx).forEach((file) => console.log(`  cleaned ${install.tildePath(home, file)}`));
  return 0;
}

function hook(harness) {
  const raw = fs.readFileSync(0, 'utf8');
  if (!install.touchesWorkspace(raw, root)) return 0;
  const response = install.hookResponse(harness, workspace.checkWorkspace(root).errors);
  if (response.stdout) process.stdout.write(response.stdout + '\n');
  if (response.stderr) process.stderr.write(response.stderr + '\n');
  return response.code;
}

async function main(argv) {
  const assumeYes = argv.includes('--yes') || argv.includes('-y');
  const args = argv.filter((arg) => arg !== '--yes' && arg !== '-y');
  const command = args[0] || 'init';
  const rest = args.slice(1);
  try {
    if (command === 'init') return await init(assumeYes);
    if (command === 'doctor') return doctor();
    if (command === 'uninstall') return await uninstall(assumeYes);
    if (command === 'check') return printCheck();
    if (command === 'new' && rest.length === 2) {
      console.log(`created ${workspace.newProject(root, rest[0], rest[1])}`);
      return 0;
    }
    if (command === 'link' && rest.length === 3) {
      workspace.link(root, rest[0], rest[1], rest[2]);
      console.log(`linked: ${rest[2]} is ${rest[0]}'s ${rest[1]} (inverse written)`);
      return 0;
    }
    if (command === 'unlink' && rest.length === 2) {
      workspace.unlink(root, rest[0], rest[1]);
      console.log(`unlinked ${rest[0]} ↔ ${rest[1]}`);
      return 0;
    }
    if (command === 'hook') {
      const at = rest.indexOf('--harness');
      return hook(at >= 0 ? rest[at + 1] : 'claude');
    }
  } catch (error) {
    console.error(`error: ${error.message}`);
    return 1;
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
