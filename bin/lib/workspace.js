'use strict';
// Validate and maintain a fridgenotes workspace (~/.agents) against its schema.json.
// Pure functions over a `root` directory so tests can point them at a temp folder.

const fs = require('fs');
const path = require('path');

const VARIATION_SELECTOR = /\uFE0F/g;
const HEADER_LINE = /^> \*\*(.+?):\*\* ?(.*)$/;
const SECTION_LINE = /^## (.+?)\s*$/;
const RELATED_ITEM = /^\[([^\]]+)\]\(\.\.\/([^/)]+)\/STATUS\.md\) \(([a-z]+)\)$/;
const MESSAGE_LINE = /^\*\*\[(.+?)\]\*\* \*\*(.+?) → (.+?):\*\*/;
const MEMORY_LINK = /\]\(([^)]+)\)/g;
const RELATION_ORDER = { parent: 0, sibling: 1, child: 2 };

/** A requested change would violate the schema. */
class SchemaError extends Error {}

const read = (file) => fs.readFileSync(file, 'utf8');
const lines = (text) => text.split('\n').filter((line, index, all) => index < all.length - 1 || line !== '');

/** Read schema.json from the workspace root. */
function loadSchema(root) {
  return JSON.parse(read(path.join(root, 'schema.json')));
}

/** Strip emoji variation selectors and outer whitespace so ⏸️ and ⏸ compare equal. */
function normalize(text) {
  return text.replace(VARIATION_SELECTOR, '').trim();
}

/** Return the allowed value `raw` equals (or starts with, followed by ' — note'); null if invalid. */
function matchEnum(raw, allowed) {
  const candidate = normalize(raw);
  for (const value of allowed) {
    const expected = normalize(value);
    if (candidate === expected || candidate.startsWith(expected + ' — ')) return value;
  }
  return null;
}

/** Return `> **Field:** value` lines that appear before the first `## ` section. */
function parseHeader(text) {
  const fields = {};
  for (const line of lines(text)) {
    if (SECTION_LINE.test(line)) break;
    const match = HEADER_LINE.exec(line);
    if (match) fields[match[1]] = match[2].trim();
  }
  return fields;
}

/** Map each `## ` section title to its body lines. */
function splitSections(text) {
  const sections = {};
  let current = null;
  for (const line of lines(text)) {
    const match = SECTION_LINE.exec(line);
    if (match) {
      current = match[1];
      sections[current] = [];
    } else if (current !== null) {
      sections[current].push(line);
    }
  }
  return sections;
}

/** Parse a Related value into [project, relation] pairs; throw on any malformed item. */
function parseRelated(value) {
  if (value === 'none') return [];
  return value.split(', ').map((item) => {
    const match = RELATED_ITEM.exec(item.trim());
    if (!match || match[1] !== match[2]) {
      throw new Error(`malformed Related item '${item}'; expected [name](../name/STATUS.md) (relation)`);
    }
    return [match[2], match[3]];
  });
}

/** Render [project, relation] pairs as a canonical, sorted Related value. */
function formatRelated(pairs) {
  if (pairs.length === 0) return 'none';
  const rank = (relation) => (relation in RELATION_ORDER ? RELATION_ORDER[relation] : 9);
  return [...pairs]
    .sort((a, b) => rank(a[1]) - rank(b[1]) || a[0].toLowerCase().localeCompare(b[0].toLowerCase()))
    .map(([name, relation]) => `[${name}](../${name}/STATUS.md) (${relation})`)
    .join(', ');
}

/** Return [name, status, repo] for each data row of the Participants table. */
function parseParticipants(sectionLines) {
  const rows = sectionLines.filter((line) => line.trim().startsWith('|'));
  return rows.slice(2).flatMap((row) => {
    const cells = row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
    return cells.length >= 4 ? [[cells[0].replace(/`/g, ''), cells[3], cells[1]]] : [];
  });
}

/** Return { tag, sender, recipients, date, body } for each well-formed message in a Messages section. */
function parseMessages(sectionLines) {
  const messages = [];
  let date = null;
  let current = null;
  for (const line of sectionLines) {
    const heading = /^### +(.*)$/.exec(line);
    const match = MESSAGE_LINE.exec(line);
    if (heading) {
      date = (/^\d{4}-\d{2}-\d{2}/.exec(heading[1]) || [null])[0];
      current = null;
    } else if (match) {
      current = { tag: match[1], sender: match[2], recipients: match[3].split(',').map((name) => name.trim()), date, body: line.slice(match[0].length) };
      messages.push(current);
    } else if (line.startsWith('**[')) {
      current = null;
    } else if (current) {
      current.body += `\n${line}`;
    }
  }
  messages.forEach((message) => { message.body = message.body.trim(); });
  return messages;
}

/** Write through a temp file, so a reader never sees half a file. */
function writeAtomic(file, text) {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, text);
  fs.renameSync(temporary, file);
}

/** Today's date where the user is, as YYYY-MM-DD. */
function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

const projectDirs = (root) => {
  const dir = path.join(root, 'projects');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => fs.existsSync(path.join(dir, name, 'STATUS.md'))).sort();
};

/** Projects under schema enforcement: folders with a STATUS.md that are not legacy. */
function managedProjects(root, schema) {
  const legacy = new Set(schema.project.legacy || []);
  return projectDirs(root).filter((name) => !legacy.has(name));
}

/** Valid areas are the hub files in areas/. */
function areaNames(root) {
  const dir = path.join(root, 'areas');
  if (!fs.existsSync(dir)) return new Set();
  return new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)));
}

const statusFile = (root, name) => path.join(root, 'projects', name, 'STATUS.md');

/** Validate one project's STATUS.md; return { errors, warnings }. */
function checkProject(root, schema, name, projects, areas) {
  const rules = schema.project;
  const text = read(statusFile(root, name));
  const where = `projects/${name}/STATUS.md`;
  const errors = [];
  const warnings = [];
  if (text.includes('<!--')) {
    // Comments hide text from readers and from these checks, so a bad edit inside one would pass silently.
    errors.push(`${where}: HTML comments (<!-- -->) are not allowed; put the text in the file or delete it`);
  }

  const header = parseHeader(text);
  for (const field of rules.header_fields) {
    if (!(field in header)) errors.push(`${where}: missing header field \`${field}\``);
  }
  if ('Last updated' in header && !/^\d{4}-\d{2}-\d{2}$/.test(header['Last updated'])) {
    errors.push(`${where}: Last updated must be YYYY-MM-DD, got '${header['Last updated']}'`);
  }
  if ('Overall status' in header && !matchEnum(header['Overall status'], rules.status)) {
    errors.push(`${where}: Overall status '${header['Overall status']}' not in ${rules.status.join(', ')}`);
  }
  if ('Area' in header && !areas.has(header.Area)) {
    errors.push(`${where}: Area '${header.Area}' has no hub in areas/; valid: ${[...areas].sort().join(', ')}`);
  }

  if ('Related' in header) {
    let related = [];
    try {
      related = parseRelated(header.Related);
    } catch (error) {
      errors.push(`${where}: ${error.message}`);
    }
    const inverse = rules.relation_inverse;
    let parents = 0;
    for (const [other, relation] of related) {
      if (!(relation in inverse)) {
        errors.push(`${where}: relation '${relation}' not in ${Object.keys(inverse).sort().join(', ')}`);
        continue;
      }
      if (relation === 'parent') parents += 1;
      if (other === name) {
        errors.push(`${where}: project cannot relate to itself`);
      } else if (!projects.has(other)) {
        errors.push(`${where}: related project '${other}' does not exist or is legacy`);
      } else {
        let back = {};
        try {
          back = Object.fromEntries(parseRelated(parseHeader(read(statusFile(root, other))).Related || 'none'));
        } catch (error) {
          back = {};
        }
        if (back[name] !== inverse[relation]) {
          errors.push(`${where}: ${other} is ${relation} but ${other} does not list ${name} as ${inverse[relation]} (use \`fridgenotes link\`)`);
        }
      }
    }
    if (parents > rules.max_parents) errors.push(`${where}: ${parents} parents; max ${rules.max_parents}`);
  }

  const sections = splitSections(text);
  for (const section of rules.sections) {
    if (!(section in sections)) errors.push(`${where}: missing section \`## ${section}\``);
  }

  const participants = parseParticipants(sections.Participants || []);
  for (const [participant, status] of participants) {
    if (!matchEnum(status, rules.participant_status)) {
      errors.push(`${where}: participant '${participant}' status '${status}' not in ${rules.participant_status.join(', ')}`);
    }
  }
  const known = new Set(participants.map(([participant]) => participant).concat('all'));

  for (const line of sections.Messages || []) {
    if (!line.startsWith('**[')) continue;
    const match = MESSAGE_LINE.exec(line);
    if (!match) {
      errors.push(`${where}: malformed message line '${line.slice(0, 60)}'; expected **[tag]** **sender → recipient:**`);
      continue;
    }
    const [, tag, sender, recipients] = match;
    if (!matchEnum(tag, rules.message_tag)) errors.push(`${where}: message tag '${tag}' not in ${rules.message_tag.join(', ')}`);
    for (const who of [sender, ...recipients.split(',').map((r) => r.trim())]) {
      if (!known.has(who)) errors.push(`${where}: message party '${who}' is not a participant (or \`all\`)`);
    }
  }

  const lineCount = lines(text).length;
  if (lineCount > rules.max_lines) {
    warnings.push(`${where}: ${lineCount} lines (> ${rules.max_lines}); move old messages to session-log.md`);
  }
  return { errors, warnings };
}

/** Validate memory frontmatter and that the index and fact files match one-to-one. */
function checkMemory(root, schema) {
  const memory = path.join(root, 'memory');
  const indexFile = path.join(memory, 'MEMORY.md');
  if (!fs.existsSync(indexFile)) return ['memory/MEMORY.md: missing'];
  const errors = [];
  const linked = new Set();
  for (const [, target] of read(indexFile).matchAll(MEMORY_LINK)) {
    const resolved = path.resolve(memory, target);
    if (!fs.existsSync(resolved)) errors.push(`memory/MEMORY.md: link target '${target}' does not exist`);
    linked.add(resolved);
  }
  const facts = fs.readdirSync(memory).filter((f) => f.endsWith('.md') && f !== 'MEMORY.md').sort();
  for (const fact of facts) {
    const where = `memory/${fact}`;
    const stem = fact.slice(0, -3);
    const text = read(path.join(memory, fact));
    const frontmatter = text.startsWith('---') && text.split('---').length >= 3 ? text.split('---')[1] : '';
    if (!frontmatter) {
      errors.push(`${where}: missing frontmatter`);
      continue;
    }
    const name = /^name: *(.+)$/m.exec(frontmatter);
    const type = /^\s*type: *(\S+)/m.exec(frontmatter);
    if (!name || name[1].trim() !== stem) errors.push(`${where}: frontmatter name must equal '${stem}'`);
    if (!type || !schema.memory.type.includes(type[1])) errors.push(`${where}: type must be one of ${schema.memory.type.join(', ')}`);
    if (!linked.has(path.resolve(memory, fact))) errors.push(`${where}: not listed in memory/MEMORY.md`);
  }
  return errors;
}

/** Validate that every dated log line matches the pattern and names a known project or area. */
function checkLog(root, schema, names) {
  const file = path.join(root, 'log.md');
  if (!fs.existsSync(file)) return [];
  const pattern = new RegExp(schema.log.line_pattern);
  const errors = [];
  lines(read(file)).forEach((line, index) => {
    if (!/^\d/.test(line)) return;
    if (!pattern.test(line)) {
      errors.push(`log.md:${index + 1}: expected \`YYYY-MM-DD · <project|area> · <what>\``);
    } else if (!names.has(line.split(' · ')[1])) {
      errors.push(`log.md:${index + 1}: '${line.split(' · ')[1]}' is not a project or area`);
    }
  });
  return errors;
}

/** Validate the whole workspace; return { errors, warnings }. */
function checkWorkspace(root) {
  const schema = loadSchema(root);
  const projects = managedProjects(root, schema);
  const areas = areaNames(root);
  const errors = [];
  const warnings = [];
  for (const name of projects) {
    const result = checkProject(root, schema, name, new Set(projects), areas);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
  }
  errors.push(...checkMemory(root, schema));
  errors.push(...checkLog(root, schema, new Set([...projectDirs(root), ...areas])));
  return { errors, warnings };
}

/** Path of a managed project's STATUS.md; throw SchemaError if it is not managed. */
function managedStatusPath(root, project) {
  const managed = managedProjects(root, loadSchema(root));
  if (!managed.includes(project)) throw new SchemaError(`'${project}' is not a managed project (${managed.join(', ')})`);
  return statusFile(root, project);
}

function readRelated(file) {
  try {
    return parseRelated(parseHeader(read(file)).Related || 'none');
  } catch (error) {
    throw new SchemaError(`${file}: ${error.message}; fix it before linking`);
  }
}

function writeRelated(file, pairs) {
  const fileLines = lines(read(file));
  const newLine = `> **Related:** ${formatRelated(pairs)}`;
  const existing = fileLines.findIndex((line) => line.startsWith('> **Related:**'));
  if (existing >= 0) {
    fileLines[existing] = newLine;
  } else {
    fileLines.splice(fileLines.findIndex((line) => line.startsWith('> **Area:**')) + 1, 0, newLine);
  }
  fs.writeFileSync(file, fileLines.join('\n') + '\n');
}

/** Make `target` the `relation` of `project`, and write the inverse on `target`. */
function link(root, project, relation, target) {
  const { relation_inverse: inverse, max_parents: maxParents } = loadSchema(root).project;
  if (!(relation in inverse)) throw new SchemaError(`relation '${relation}' not in ${Object.keys(inverse).sort().join(', ')}`);
  if (project === target) throw new SchemaError('a project cannot relate to itself');
  const projectPath = managedStatusPath(root, project);
  const targetPath = managedStatusPath(root, target);
  const projectPairs = readRelated(projectPath);
  const targetPairs = readRelated(targetPath);
  if (projectPairs.some(([n]) => n === target) || targetPairs.some(([n]) => n === project)) {
    throw new SchemaError(`${project} and ${target} are already related; run \`fridgenotes unlink ${project} ${target}\` first`);
  }
  for (const [pairs, owner, newRelation] of [[projectPairs, project, relation], [targetPairs, target, inverse[relation]]]) {
    if (newRelation === 'parent' && pairs.filter(([, r]) => r === 'parent').length >= maxParents) {
      throw new SchemaError(`${owner} already has ${maxParents} parent(s)`);
    }
  }
  writeRelated(projectPath, projectPairs.concat([[target, relation]]));
  writeRelated(targetPath, targetPairs.concat([[project, inverse[relation]]]));
}

/** Remove any relation between `project` and `target` on both sides. */
function unlink(root, project, target) {
  const projectPath = managedStatusPath(root, project);
  const targetPath = managedStatusPath(root, target);
  const projectPairs = readRelated(projectPath);
  const targetPairs = readRelated(targetPath);
  if (!projectPairs.some(([n]) => n === target) && !targetPairs.some(([n]) => n === project)) {
    throw new SchemaError(`${project} and ${target} are not related`);
  }
  writeRelated(projectPath, projectPairs.filter(([n]) => n !== target));
  writeRelated(targetPath, targetPairs.filter(([n]) => n !== project));
}

/** Create projects/<project>/STATUS.md from the template with a valid header; return its path. */
function newProject(root, project, area, today) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(project)) throw new SchemaError('project name must be letters, digits and hyphens');
  const areas = areaNames(root);
  if (!areas.has(area)) throw new SchemaError(`area '${area}' has no hub in areas/; valid: ${[...areas].sort().join(', ')}`);
  const folder = path.join(root, 'projects', project);
  if (fs.existsSync(folder)) throw new SchemaError(`projects/${project} already exists`);
  const replacements = {
    'Last updated': today || localDate(),
    'Overall status': loadSchema(root).project.status[0],
    Area: area,
    Related: 'none',
  };
  const template = read(path.join(root, 'projects', 'STATUS-TEMPLATE.md'));
  const output = lines(template).map((line) => {
    const match = HEADER_LINE.exec(line);
    const filled = match && match[1] in replacements ? `> **${match[1]}:** ${replacements[match[1]]}` : line;
    return filled.replace('{Project Name}', project);
  });
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'STATUS.md');
  fs.writeFileSync(file, output.join('\n') + '\n');
  return file;
}

/** Post a new message in a project's STATUS.md under today's heading. Returns the recipients. */
function addMessage(root, project, sender, to, body, today = localDate()) {
  const file = managedStatusPath(root, project);
  const fileLines = lines(read(file));
  const known = parseParticipants(splitSections(fileLines.join('\n') + '\n').Participants || []).map(([name]) => name);
  const recipients = to.split(',').map((name) => name.trim()).filter(Boolean);
  // One line: a message can't open a new section or forge another message.
  const text = body.replace(/\s*\n\s*/g, ' ').trim();
  if (!text || !recipients.length) throw new SchemaError('a message needs a recipient and some text');
  if (text.includes('<!--')) throw new SchemaError('HTML comments (<!-- -->) are not allowed in a message');
  for (const who of [sender, ...recipients.filter((name) => name !== 'all')]) {
    if (!known.includes(who)) throw new SchemaError(`'${who}' is not a participant in ${project} (${known.join(', ')})`);
  }
  const start = fileLines.findIndex((line) => /^## Messages\s*$/.test(line));
  if (start < 0) throw new SchemaError(`${file} has no \`## Messages\` section`);
  const next = fileLines.findIndex((line, index) => index > start && SECTION_LINE.test(line));
  const end = next < 0 ? fileLines.length : next;
  const find = (test) => fileLines.findIndex((line, index) => index > start && index < end && test(line));
  const entry = `**[${loadSchema(root).project.message_tag[0]}]** **${sender} → ${recipients.join(', ')}:** ${text}`;
  const todayAt = find((line) => line.startsWith(`### ${today}`));
  const firstDate = find((line) => line.startsWith('### '));
  if (todayAt >= 0) {
    fileLines.splice(todayAt + 1, 0, '', entry);
  } else {
    const at = firstDate >= 0 ? firstDate : end;
    fileLines.splice(at, 0, ...(fileLines[at - 1] === '' ? [] : ['']), `### ${today}`, '', entry, '');
  }
  const updated = fileLines.findIndex((line) => line.startsWith('> **Last updated:**'));
  if (updated >= 0) fileLines[updated] = `> **Last updated:** ${today}`;
  writeAtomic(file, fileLines.join('\n') + '\n');
  return recipients;
}

module.exports = {
  SchemaError,
  loadSchema,
  matchEnum,
  parseHeader,
  splitSections,
  parseParticipants,
  parseMessages,
  projectDirs,
  managedProjects,
  managedStatusPath,
  statusFile,
  writeAtomic,
  localDate,
  addMessage,
  parseRelated,
  formatRelated,
  checkWorkspace,
  link,
  unlink,
  newProject,
};
