#!/usr/bin/env node
'use strict';

const USAGE = `fridgenotes: shared memory, skills and project status for your coding agents.

You run:
  fridgenotes [init] [--yes]        create ~/.agents and connect your agent tools (default)
  fridgenotes doctor                show what's connected and what's missing
  fridgenotes live on|off           let messages wake idle Claude Code and Codex sessions (default on)
  fridgenotes uninstall [--yes]     remove what init added to your agent tools; your notes stay

Your agents run:
  fridgenotes check                              validate the workspace; exit 1 on errors
  fridgenotes new <project> <area>               create a project from the template
  fridgenotes link <project> <relation> <target> make <target> the <relation> of <project>; inverse written
  fridgenotes unlink <project> <target>          remove the relation from both sides
  fridgenotes send <project> <to> <message>      leave a message, from the participant for this repo (or --from <name>)
  fridgenotes hook --harness <name>              hook adapter: check edits, deliver messages (payload on stdin)

Set AGENTS_HOME to use a folder other than ~/.agents.`;

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error(`fridgenotes needs Node 18 or newer (this is ${process.version}).`);
  process.exit(1);
}

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const workspace = require('./lib/workspace');
const install = require('./lib/install');
const inbox = require('./lib/inbox');
const { rememberNote } = require('./lib/remember');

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
  if (!fs.existsSync(templateDir)) throw new Error('run npx github:ankitbrahmbhatt1997/fridgenotes to install or update; this copy has no template');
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
    console.log('\nChanges to your agent tools (existing files are backed up once as *.fridgenotes-backup):');
    actions.forEach((action) => console.log(`  ${action.harness}: ${action.describe}`));
    if (!(await confirm('Apply these changes?', assumeYes))) return 1;
    actions.forEach(install.applyAction);
  }
  harnesses.filter((name) => install.HARNESSES[name].note).forEach((name) => console.log(`\n${name}: ${install.HARNESSES[name].note}`));
  console.log(`\nCheck the setup any time with ${install.tildePath(home, path.join(root, 'bin', 'fridgenotes'))} doctor`);
  console.log(`\nDone. Open any agent and try: "Start a project called demo in the personal area."`);
  return printCheck();
}

function doctor() {
  const launcher = path.join(root, 'bin', 'fridgenotes');
  let healthy = fs.existsSync(path.join(root, 'AGENTS.md'));
  console.log(`${healthy ? '✓' : '✗'} workspace ${install.tildePath(home, root)}`);
  const pinnedNode = fs.existsSync(launcher) ? (/exec "([^"]+)"/.exec(fs.readFileSync(launcher, 'utf8')) || [])[1] : null;
  const cliOk = Boolean(pinnedNode && fs.existsSync(pinnedNode));
  console.log(`${cliOk ? '✓' : '✗'} CLI ${install.tildePath(home, launcher)}${cliOk ? '' : ' (missing or its Node is gone; run npx github:ankitbrahmbhatt1997/fridgenotes)'}`);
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
  console.log(`Removes what fridgenotes added to your agent tools. ${install.tildePath(home, root)} (your notes) is kept.`);
  if (!(await confirm('Continue?', assumeYes))) return 1;
  install.uninstall(ctx).forEach((file) => console.log(`  cleaned ${install.tildePath(home, file)}`));
  return 0;
}

async function hook(harness, watching) {
  const raw = fs.readFileSync(0, 'utf8');
  const payload = JSON.parse(raw);
  if (watching) {
    // `claude -p` waits for this hook before it exits, so only watch sessions a person keeps open.
    if (process.env.CLAUDE_CODE_SESSION_ATTENDED !== '1') return 0;
    const text = await inbox.watch(root, harness, payload);
    if (text) process.stderr.write(text + '\n');
    return text ? 2 : 0; // for this background hook, exit 2 wakes the idle session
  }
  const prompting = typeof payload.prompt === 'string';
  const fromUser = prompting && !payload.prompt.startsWith(inbox.WAKE_MARK);
  const errors = !prompting && install.touchesWorkspace(raw, root) ? workspace.checkWorkspace(root).errors : [];
  // A subagent shares its parent's session id; a message shown there would never reach the main agent.
  const response = errors.length || payload.agent_id ? install.hookResponse(harness, errors)
    : install.contextResponse(harness, payload.hook_event_name,
      [inbox.deliver(root, harness, payload), fromUser ? rememberNote(payload.prompt, root) : ''].filter(Boolean).join('\n\n'));
  if (response.stdout) process.stdout.write(response.stdout + '\n');
  if (response.stderr) process.stderr.write(response.stderr + '\n');
  return response.code;
}

/** Remove `name <value>` from args and return the value. */
function takeOption(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
}

function send(args) {
  const from = takeOption(args, '--from');
  if (args.length !== 3) throw new Error('usage: fridgenotes send <project> <to> <message> [--from <participant>]');
  const [project, to, body] = args;
  const { file, sender, woken } = inbox.send(root, { project, to, body, from, cwd: process.cwd() });
  console.log(`sent as ${sender}: ${install.tildePath(home, file)}`);
  woken.forEach(([recipient, tool]) => console.log(tool === 'claude' ? `${recipient}: an idle Claude session is being woken` : `${recipient}: queued for the latest Codex session`));
  if (!woken.length) console.log('no open session to notify; the message is shown at the next prompt there');
  return 0;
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
    if (command === 'send') return send(rest);
    if (command === 'live' && ['on', 'off'].includes(rest[0])) {
      inbox.setLive(root, rest[0] === 'on');
      console.log(rest[0] === 'on' ? 'messages can wake idle sessions' : "messages wait for a session's next prompt");
      return 0;
    }
    if (command === 'hook') return await hook(takeOption(rest, '--harness') || 'claude', rest.includes('--watch'));
  } catch (error) {
    console.error(`error: ${error.message}`);
    return 1;
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
