// Folio for Claude (Desktop connector and Claude plugin): a local MCP server over stdio, no dependencies, no network.
// Every tool works inside one folder. FOLIO-FIX-2: while the Folio window is open that is the
// open model's staging folder in your user Library (Application Support/Narla/Folio/models/<key>),
// named by the pointer file the extension writes (re-read on every call); nothing is written
// beside the model until a build. Without a pointer, FOLIO_MODEL_FOLDER, if set, names a model
// folder whose "Folio output" folder (made by an earlier build) is used. The Desktop connector sets
// it from its optional model folder setting; the Claude plugin does not set it. Names are checked,
// real paths are checked, symlinks are refused. FOLIO-CONNECT-2: Windows (%APPDATA%\\Narla\\Folio)
// has no O_NOFOLLOW, so every path the connector opens is also checked for a symlink, junction or
// other reparse point by its real path, and writes go to a fresh temp file renamed into place,
// retried while another program has the target open.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// Optional. An unset Desktop connector setting can arrive as the literal placeholder: treat it as empty.
const RAW_ROOT = process.env.FOLIO_MODEL_FOLDER || '';
const ROOT = RAW_ROOT.startsWith('${') ? '' : RAW_ROOT;
const OUT = 'Folio output';
const POINTER_MAX = 8192;
const NO_MODEL = 'Open your model in SketchUp and open the Folio window.';
const VERSION = '1.3.12';
const WIN = () => process.platform === 'win32';
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;   // 0 on Windows: covered by noReparse below
// The pointer checks go through I so tests can run them with path.win32 and a fake Windows file
// system (FOLIO-CONNECT-4). In the server I is always the real fs and path.
const I = { fs, path };

// Every folder from the root down to p, root excluded: C:\Users, C:\Users\me, ... on Windows,
// /Library, /Library/Application Support, ... on macOS. FOLIO-CONNECT-4: the old walk split the whole path on the
// separator, so on Windows the drive ("C:") became a component and every check ran on C:\C:\...
function prefixes(p, P = I.path) {
  const root = P.parse(p).root;
  const rel = P.relative(root, p);
  const out = [];
  let cur = root;
  if (rel) for (const part of rel.split(P.sep)) { cur = P.join(cur, part); out.push(cur); }
  return out;
}

// Windows has no O_NOFOLLOW and lstat only reports some reparse points as links (junctions and
// symlinks, not every tag), so a path is also refused when its real path is not the path itself:
// any symlink, junction or mount point anywhere in it changes the real path. Names compare
// without case on Windows (NTFS). On macOS the same check runs; it only adds safety there.
function samePath(a, b) { return WIN() ? a.toLowerCase() === b.toLowerCase() : a === b; }
function noReparse(p, what) {
  const st = I.fs.lstatSync(p, { throwIfNoEntry: false });
  if (!st) return null;
  if (st.isSymbolicLink()) throw new Error(`refusing: ${what} is a link`);
  const real = I.fs.realpathSync.native(p);
  if (!samePath(real, I.path.resolve(p))) throw new Error(`refusing: ${what} goes through a link, junction or reparse point`);
  return st;
}

// Where the extension writes the active-model pointer.
function folioDir() {
  if (process.platform === 'win32') {
    if (!process.env.APPDATA) throw new Error('APPDATA is not set.');
    return I.path.join(process.env.APPDATA, 'Narla', 'Folio');
  }
  return I.path.join(os.homedir(), 'Library', 'Application Support', 'Narla', 'Folio');
}
function pointerPath() { return I.path.join(folioDir(), 'active.json'); }
const STAGE_KEY = /^[0-9a-f]{16}$/;

const uid = () => (typeof process.getuid === 'function' ? process.getuid() : null);

// The pointer: null when there is none, else { model, folder } after every check. Any failed
// check is an error with a plain message, never a silent fallback.
function readPointer() {
  const p = pointerPath();
  const bad = (why) => new Error(`Ignoring the Folio pointer file: ${why}. Open the Folio window in SketchUp again.`);
  // No symlink in any component of the pointer's path; its folder owned by you and not
  // writable by group or others (AUTO-2).
  const { fs, path } = I;
  const dir = path.dirname(p);
  for (const cur of prefixes(dir)) {
    const c = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (!c) return null;
    if (c.isSymbolicLink()) throw bad('its folder path contains a symlink');
  }
  const ds = fs.lstatSync(dir);
  if (!ds.isDirectory()) throw bad('its folder is not a folder');
  if (uid() !== null && ds.uid !== uid()) throw bad('its folder is not owned by you');
  if (process.platform !== 'win32' && (ds.mode & 0o022) !== 0) throw bad('its folder can be written by others');
  const st = fs.lstatSync(p, { throwIfNoEntry: false });
  if (!st) return null;
  if (st.isSymbolicLink()) throw bad('it is a symlink');
  if (!st.isFile()) throw bad('it is not a plain file');
  if (uid() !== null && st.uid !== uid()) throw bad('it is not owned by you');
  if (process.platform !== 'win32' && (st.mode & 0o777) !== 0o600) throw bad('its permissions are not 600');
  if (st.size > POINTER_MAX) throw bad('it is too large');
  let text;
  try { noReparse(p, 'the pointer file'); } catch (e) { throw bad('it goes through a link or reparse point'); }
  const fd = fs.openSync(p, fs.constants.O_RDONLY | NOFOLLOW);
  try {
    const f = fs.fstatSync(fd);
    if (!f.isFile() || f.ino !== st.ino || f.size > POINTER_MAX) throw bad('it changed while being read');
    const b = Buffer.alloc(f.size); fs.readSync(fd, b, 0, f.size, 0); text = b.toString('utf8');
  } finally { fs.closeSync(fd); }
  let j;
  try { j = JSON.parse(text); } catch (e) { throw bad('it is not valid JSON'); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw bad('it is not a JSON object');
  // The Folio window was closed or SketchUp quit: there is no open model to follow.
  if (j.open === false) return null;
  if (j.folder === null || j.folder === undefined) return { model: null, folder: null, written: j.written };
  if (typeof j.model !== 'string' || !/^[^/\\]{1,255}\.skp$/i.test(j.model)) throw bad('the model name is not a .skp file name');
  return { model: j.model, folder: checkFolder(j.folder, bad), written: j.written };
}

// The model's staging folder (FIX-2): absolute, exactly <Folio folder>/models/<16 hex>, an existing
// plain folder, no symlink anywhere in the path, owned by you, not writable by group or others,
// its real path itself.
function checkFolder(raw, bad) {
  const { fs, path } = I;
  if (typeof raw !== 'string' || !path.isAbsolute(raw)) throw bad('the folder is not an absolute path');
  // Folio's Ruby side builds the folder with File.join after %APPDATA%, so on Windows it arrives
  // as C:\Users\me\AppData\Roaming/Narla/Folio/models/<key>. Forward slashes are a plain separator
  // there; anything else normalize would change (.., ., doubled separators) is still refused.
  const folder = path.sep === '\\' ? raw.replace(/\//g, '\\') : raw;
  if (folder !== path.normalize(folder)) throw bad('the folder is not an absolute path');
  if (!STAGE_KEY.test(path.basename(folder)) || !samePath(path.dirname(folder), path.join(folioDir(), 'models'))) throw bad('the folder is not the model\'s Folio staging folder');
  for (const cur of prefixes(folder)) {
    const st = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (!st) throw bad('the folder does not exist');
    if (st.isSymbolicLink()) throw bad('the folder path contains a symlink');
  }
  const st = fs.lstatSync(folder);
  if (!st.isDirectory()) throw bad('the folder is not a folder');
  if (uid() !== null && st.uid !== uid()) throw bad('the folder is not owned by you');
  if (process.platform !== 'win32' && (st.mode & 0o022) !== 0) throw bad('the folder can be written by others');
  for (const up of [path.dirname(folder)]) {
    const u = fs.lstatSync(up);
    if (uid() !== null && u.uid !== uid()) throw bad('its parent folder is not owned by you');
    if (process.platform !== 'win32' && (u.mode & 0o022) !== 0) throw bad('its parent folder can be written by others');
  }
  if (!samePath(fs.realpathSync.native(folder), folder)) throw bad('the folder path is not its real path');
  return folder;
}

// Which output folder and which model, for this call.
function target() {
  const ptr = readPointer();
  if (ptr) {
    if (!ptr.folder) throw new Error('The model open in SketchUp is not saved yet. Save it so Claude can read it.');
    return { out: ptr.folder, model: ptr.model, from: 'pointer' };
  }
  if (!ROOT) throw new Error(NO_MODEL);
  const root = fs.realpathSync.native(ROOT);
  const out = path.join(root, OUT);
  const st = fs.lstatSync(out, { throwIfNoEntry: false });
  if (!st) throw new Error(`No "${OUT}" folder yet. Open your model in SketchUp and open the Folio window.`);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`refusing: ${OUT} is not a plain folder`);
  noReparse(out, `the ${OUT} folder`);
  return { out, model: null, from: 'setting' };
}
const NAME = /^[A-Za-z0-9._-]{1,60}$/;
const GUIDE = path.join(__dirname, '..', 'guide');
const PROFILES = ['folio-metric', 'plain-imperial'];

function outDir() { return target().out; }

// A file directly inside the output folder: plain name, no symlink, real path inside.
function inOut(name) {
  if (typeof name !== 'string' || !NAME.test(name) || name.startsWith('.')) throw new Error(`bad file name ${JSON.stringify(name)}`);
  const out = outDir();
  const p = path.join(out, name);
  const st = fs.lstatSync(p, { throwIfNoEntry: false });
  if (st && (st.isSymbolicLink() || !st.isFile() || st.nlink > 1)) throw new Error(`refusing: ${name} is not a plain file`);
  if (st) noReparse(p, name);
  if (st && !samePath(path.dirname(fs.realpathSync.native(p)), fs.realpathSync.native(out))) throw new Error('refusing: outside the output folder');
  return p;
}

// FIX-1: the model summary is written under 200 KB; anything larger is refused, not read
const SUMMARY_MAX_BYTES = 256 * 1024;
function readJson(name) {
  const p = inOut(name);
  if (!fs.existsSync(p)) throw new Error(`${name} not found.` + (name === 'model_summary.json' ? ' Save the model in SketchUp with the Folio window open, or press Refresh summary.' : ''));
  if (name === 'model_summary.json') {
    const st = fs.lstatSync(p);
    if (!st.isFile()) throw new Error('model_summary.json is not a plain file.');
    if (st.size > SUMMARY_MAX_BYTES) throw new Error(`model_summary.json is ${st.size} bytes, over the ${SUMMARY_MAX_BYTES} byte limit; not read.`);
  }
  return fs.readFileSync(p, 'utf8');
}

// FIX-3: a reply Claude Code can take whole. A summary over this size is read in sections: the
// overview first (counts, caps, the section list), then one section at a time, each paged so a
// page also fits. Entity indexes ("i") and tag indexes ("ti") stay those of the whole summary.
// Claude Code refuses a tool result over about 25,000 tokens; the summary's numeric JSON runs at
// about 2.4 characters a token (a 59,330-character page was refused), so a page stays under 36,000.
const SUMMARY_CALL_MAX = 36000;
const SECTION_NAMES = ['overview', 'rooms', 'joinery', 'walls', 'scenes', 'visibility', 'entities'];
const ROOM_CATS = ['wall', 'floor_ceiling', 'door', 'window', 'furniture', 'lighting'];
const JOINERY_CATS = ['cabinet', 'worktop', 'appliance', 'sanitary'];
const LISTED = ['entities', 'scenes', 'tags', 'walls', 'section_planes'];

function sectionItems(s, name) {
  const ents = Array.isArray(s.entities) ? s.entities : [];
  switch (name) {
    case 'rooms': return { note: 'Walls, floors and ceilings, doors, windows, furniture and lights (entities by category).', items: ents.filter((e) => ROOM_CATS.includes(e.category)) };
    case 'joinery': return { note: 'Cabinets, worktops, appliances and sanitary fittings (entities by category).', items: ents.filter((e) => JOINERY_CATS.includes(e.category)) };
    case 'walls': return { note: 'Wall faces read from the geometry.', items: Array.isArray(s.walls) ? s.walls : [] };
    case 'scenes': return { note: 'Scenes (camera direction, target, section) and section planes; hidden lists are in the visibility section.', section_planes: s.section_planes || [],
      items: (Array.isArray(s.scenes) ? s.scenes : []).map(({ hidden_tags, hidden_listed, ...rest }) => rest) };
    case 'visibility': return { note: s.visibility_note || '', tags: (Array.isArray(s.tags) ? s.tags : []).map((t, ti) => ({ ti, ...t })),
      hidden_in_model: ents.filter((e) => e.hidden).map((e) => e.i), on_hidden_tags: ents.filter((e) => e.tag_visible === false).map((e) => e.i),
      items: (Array.isArray(s.scenes) ? s.scenes : []).map((sc) => ({ name: sc.name, hidden_tags: sc.hidden_tags, hidden_listed: sc.hidden_listed, hidden_total: sc.hidden_total })) };
    case 'entities': return { note: 'Every group and component in the summary.', items: ents };
    default: {
      if (Array.isArray(s[name])) return { note: '', items: s[name] };
      throw new Error(`unknown section ${JSON.stringify(name)}: use one of ${SECTION_NAMES.concat(extraSections(s)).join(', ')}`);
    }
  }
}

// Lists the summary carries beyond the known ones (a newer writer), offered as sections by key.
function extraSections(s) {
  return Object.keys(s).filter((k) => Array.isArray(s[k]) && !LISTED.includes(k) && s[k].length > 0 && s[k].every((x) => x && typeof x === 'object' && !Array.isArray(x)));
}

// pages filled in order, each under the limit, the section's other fields on page 1
function paginate(items, rest) {
  const pages = []; let cur = []; let curLen = JSON.stringify(rest).length + 200;
  for (const it of items) {
    const l = JSON.stringify(it).length + 1;
    if (cur.length && curLen + l > SUMMARY_CALL_MAX - 500) { pages.push(cur); cur = []; curLen = 200; }
    cur.push(it); curLen += l;
  }
  pages.push(cur);
  return pages;
}

function overview(s, size) {
  const head = {};
  for (const [k, v] of Object.entries(s)) {
    const sectioned = LISTED.includes(k) || extraSections(s).includes(k);
    if (sectioned) head[`${k}_count`] = v.length;
    else if (JSON.stringify(v).length <= 4000) head[k] = v;
  }
  const sections = SECTION_NAMES.slice(1).concat(extraSections(s)).map((n) => {
    const { items, ...rest } = sectionItems(s, n);
    return { section: n, items: items.length, pages: paginate(items, rest).length };
  });
  return JSON.stringify({ overview: true, summary_chars: size,
    how_to_read: `The summary is ${size} characters, too large for one reply. This is the overview. Call read_model_summary with section set to one of the names below (and page from 1 when a section has more than one page) to read it. Entity numbers (i) and tag numbers (ti) are the same in every section.`,
    ...head, sections }, null, 1);
}

function summarySection(text, a) {
  if (a.section === undefined && a.page === undefined && text.length <= SUMMARY_CALL_MAX) return text;
  let s;
  try { s = JSON.parse(text); } catch (e) { throw new Error('model_summary.json is not valid JSON. Press Refresh summary in the Folio window.'); }
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('model_summary.json is not a JSON object.');
  const name = a.section === undefined ? 'overview' : a.section;
  if (typeof name !== 'string' || !/^[a-z_]{1,40}$/.test(name)) throw new Error('bad section name');
  if (name === 'overview') return overview(s, text.length);
  const { items, ...rest } = sectionItems(s, name);
  const page = a.page === undefined ? 1 : a.page;
  if (!Number.isInteger(page) || page < 1) throw new Error('page must be a whole number from 1');
  const pages = paginate(items, rest);
  if (page > pages.length) throw new Error(`section ${name} has ${pages.length} page(s)`);
  const body = { section: name, page, pages: pages.length, ...(page === 1 ? rest : {}), items: pages[page - 1] };
  return JSON.stringify(body);
}

// Written to a fresh temp file (O_EXCL, never through a link) in the same folder, then renamed
// over the target in one step: rename replaces a link at the target and never follows it, and on
// NTFS it replaces a file another program has open for reading (Node and Folio open with delete
// sharing). Unlinking first would leave a delete-pending name on Windows that blocks the new file.
// While a program holds the target without delete sharing, Windows answers EPERM, EACCES or
// EBUSY: retried for about a second, then a plain error and no temp file left behind.
const RENAME_TRIES = 20;
const RENAME_WAIT_MS = 50;
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function writeNew(name, text) {
  const p = inOut(name);
  const tmp = path.join(path.dirname(p), `.${name}.${process.pid}.${Math.floor(Math.random() * 1e9)}.tmp`);
  const fd = fs.openSync(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW, 0o644);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try {
    noReparse(tmp, 'the temp file');
    for (let i = 1; ; i++) {
      try { fs.renameSync(tmp, p); return; } catch (e) {
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || i >= RENAME_TRIES) throw new Error(`could not save ${name}: another program has it open. Close it and try again.`);
        sleep(RENAME_WAIT_MS);
      }
    }
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* already gone */ }
    throw e;
  }
}

function checkPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('the plan must be a JSON object');
  for (const k of ['version', 'model', 'sheet', 'pages']) if (!(k in plan)) throw new Error(`plan.${k}: missing`);
  if (typeof plan.model !== 'string' || !/^\.\.\/[^/\\]+\.skp$/i.test(plan.model)) throw new Error('plan.model must be "../<model file>.skp"');
  const t = target();
  if (t.model && plan.model !== `../${t.model}`) throw new Error(`plan.model must be "../${t.model}", the model open in SketchUp`);
  if (!Array.isArray(plan.pages) || plan.pages.length === 0) throw new Error('plan.pages must list at least one sheet');
}

// The model Claude is working with: no paths, only the file name and the summary's age.
function currentModel() {
  const t = target();
  const s = fs.lstatSync(path.join(t.out, 'model_summary.json'), { throwIfNoEntry: false });
  const ok = s && s.isFile() && !s.isSymbolicLink();
  return JSON.stringify({
    model: t.model, source: t.from === 'pointer' ? 'the model open in SketchUp' : 'the model folder setting',
    summary: ok, summary_age_seconds: ok ? Math.max(0, Math.round((Date.now() - s.mtimeMs) / 1000)) : null
  }, null, 2);
}

// IMPERIAL-1: the guide with its PROFILE and SCHEMA sections filled in (both were served as the
// literal placeholders, so a plan made through the connector never saw the imperial paper or scales).
// profiles.md is written from the profiles by tools/guide_profiles.py.
function planGuide() {
  const read = (f) => fs.readFileSync(path.join(GUIDE, f), 'utf8');
  const fill = { '{{PROFILE}}': read('profiles.md').trimEnd(), '{{SCHEMA}}': read('drawing-plan.schema.json').trimEnd() };
  return read('prompt.md').replace(/\{\{(PROFILE|SCHEMA)\}\}/g, (k) => fill[k]);
}

const TOOLS = [
  { name: 'current_model', title: 'Current model',
    annotations: { title: 'Current model', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Tell which SketchUp model Folio is working with (the one open in SketchUp while the Folio window is open), whether its summary exists and how old it is in seconds.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: currentModel },
  { name: 'read_model_summary', title: 'Read model summary',
    annotations: { title: 'Read model summary', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Read the summary of the SketchUp model open in SketchUp (scenes, tags, groups, walls, bounds in mm). Folio writes it by itself when its window opens and each time the model is saved. A large summary comes back as an overview with a list of sections; then read one section at a time (section, and page when a section has several).',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      section: { type: 'string', pattern: '^[a-z_]{1,40}$', description: 'overview, rooms, joinery, walls, scenes, visibility or entities (or a further section the overview lists)' },
      page: { type: 'integer', minimum: 1, description: 'page of the section, from 1' } } },
    run: (a) => summarySection(readJson('model_summary.json'), a) },
  { name: 'read_plan_guide', title: 'Read plan guide',
    annotations: { title: 'Read plan guide', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Read how to write a Folio drawing plan: the planning instructions and the JSON schema the plan must follow.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: planGuide },
  { name: 'propose_drawing_plan', title: 'Save drawing plan',
    annotations: { title: 'Save drawing plan', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description: 'Save a drawing plan as <name>-plan.json in Folio\'s folder for the open model (in your user data folder; nothing is written beside the model until a build). A plan already saved under the same name is replaced; the model and any built set are not touched. Folio checks the plan fully when it runs.',
    inputSchema: { type: 'object', required: ['name', 'plan'], additionalProperties: false,
      properties: { name: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,50}$' }, plan: { type: 'object' } } },
    run: (a) => { if (!/^[A-Za-z0-9._-]{1,50}$/.test(a.name || '')) throw new Error('bad plan name'); checkPlan(a.plan); writeNew(`${a.name}-plan.json`, JSON.stringify(a.plan, null, 2)); return `Saved ${a.name}-plan.json.`; } },
  { name: 'run_plan', title: 'Build drawing set',
    annotations: { title: 'Build drawing set', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: 'Ask Folio to build the set from a saved plan. The Folio window must be open in SketchUp; it picks the request up within a few seconds. The build writes <name>.layout, <name>.pdf and <name>-preflight.json to the "Folio output" folder beside the model, replacing a set built earlier from the same plan name. It works on a copy and never changes the model itself.',
    inputSchema: { type: 'object', required: ['name'], additionalProperties: false,
      properties: { name: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,50}$' }, profile: { type: 'string', enum: PROFILES } } },
    run: (a) => {
      if (!/^[A-Za-z0-9._-]{1,50}$/.test(a.name || '')) throw new Error('bad plan name');
      const profile = a.profile === undefined ? 'folio-metric' : a.profile;
      if (!PROFILES.includes(profile)) throw new Error(`unknown profile ${JSON.stringify(profile)}: use ${PROFILES.join(' or ')}`);
      const plan = `${a.name}-plan.json`; readJson(plan); writeNew('run-request.json', JSON.stringify({ plan, profile })); return `Requested a run of ${plan}. Read the preflight once Folio reports it is done.`; } },
  { name: 'run_status', title: 'Build status',
    annotations: { title: 'Build status', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Tell whether the last Folio build is running, done or failed. A failed build gives the plain reason, to pass on to the designer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => { try { return readJson('run-status.json'); } catch (e) { if (/not found/.test(e.message)) return JSON.stringify({ state: 'none', note: 'No build has run for this model yet.' }); throw e; } } },
  { name: 'read_preflight', title: 'Read preflight',
    annotations: { title: 'Read preflight', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Read the preflight result of a finished run: blocking items stop the PDF, reported items are notes. A build that failed has failed: true and error, the plain reason.',
    inputSchema: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,50}$' } } },
    run: (a) => {
      if (!/^[A-Za-z0-9._-]{1,50}$/.test(a.name || '')) throw new Error('bad plan name');
      try { return readJson(`${a.name}-preflight.json`); } catch (e) {
        if (!/not found/.test(e.message)) throw e;
        let st = null; try { st = JSON.parse(readJson('run-status.json')); } catch (_) { st = null; }
        if (st && st.plan === a.name && st.state === 'running') return `${a.name} is still building. Call read_preflight again in a little while.`;
        if (st && st.plan === a.name && st.state === 'failed') return JSON.stringify({ failed: true, error: st.error });
        throw new Error(`${a.name}-preflight.json not found: no finished build of ${a.name} yet. Call run_status.`);
      } } }
];

function reply(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n'); }
function fail(id, code, message) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n'); }

function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') return reply(id, { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'folio', version: VERSION } });
  if (method === 'tools/list') return reply(id, { tools: TOOLS.map(({ run, ...t }) => t) });
  if (method === 'tools/call') {
    const t = TOOLS.find((x) => x.name === (params && params.name));
    if (!t) return fail(id, -32602, 'unknown tool');
    try { return reply(id, { content: [{ type: 'text', text: t.run(params.arguments || {}) }] }); }
    catch (e) { return reply(id, { content: [{ type: 'text', text: String(e.message || e) }], isError: true }); }
  }
  if (method === 'ping') return reply(id, {});
  if (id !== undefined) fail(id, -32601, 'method not found');
}

module.exports = { TOOLS, handle, noReparse, writeNew, readPointer, folioDir, prefixes, VERSION, _impl: I };
// Tests set global.FOLIO_NO_STDIO before require() to use the exports without a stdin reader.
if (global.FOLIO_NO_STDIO) return;

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch (e) { fail(null, -32700, 'parse error'); }
  }
});
