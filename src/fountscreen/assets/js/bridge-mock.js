/** In-memory stand-in for the pywebview bridge (development and tests only, loaded by `?mock=1`).
 *
 * It offers exactly the public methods of `fountscreen.api.Api` and mirrors the rules and reply shapes of `api.py`,
 * `workspace.py`, `progress.py`, `settings.py` and `autosave.py`, error texts included.
 * `tests/js/fixtures/bridge-cases.json` is run against this file and against Python, so change both together.
 * Arguments and replies are copied through JSON, as the real transport does (`undefined` arrives as `null`).
 *
 * Query flags (all optional): `readonly=1` (a newer app wrote the files: settings are not saved, progress writes are
 * refused), `cancel=1` (every native dialog is cancelled), `notice=1` (starts with a progress recovery notice),
 * `built=1` (there is a compiled course; without it `content_hash` is null), `preview=1`, `theme=light|dark|auto`.
 *
 * Not mirrored: file encodings and newline styles (everything is UTF-8 and LF) and disk failures. */

const MAX_NAME = 200;
const MAX_ID = 300;
const MAX_KEYS = 200;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_STEM = 80;
const EXT = '.fountain';
const NEW_SCRIPT = 'Title: Untitled\nAuthor:\n\n\nINT. LOCATION - DAY\n\n';
const BAD_SURROGATE = 'The text contains a character that cannot be saved (an unpaired surrogate).';
const INVALID = 'The request was not valid.';
const NEWER = 'Progress was saved by a newer version of the app and cannot be changed.';
const RESERVED = new Set(['CON', 'PRN', 'AUX', 'NUL', 'CONIN$', 'CONOUT$',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, '\u00b9', '\u00b2', '\u00b3'].flatMap((n) => [`COM${n}`, `LPT${n}`])]);
const BAD_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;
const hasBadChar = (s) => s.search(BAD_CHARS) >= 0;

/** A refusal whose message goes to the caller, like the Python bridge's own exception types. */
class Refused extends Error {
  constructor(message, extra) { super(message); this.extra = extra || {}; }
}
const need = (ok, message, extra) => { if (!ok) throw new Refused(message, extra); };
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.hasOwn(o, k);
const len = (s) => [...s].length; // Python counts code points
const longer = (s, max) => s.length > max && len(s) > max;
const utf8 = (s) => new TextEncoder().encode(s).length;
const lf = (s) => s.replace(/\r\n|\r/g, '\n');
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/* ---- names and ids (workspace.py) ----------------------------------------------------------- */
const isReserved = (stem) => RESERVED.has(stem.split('.')[0].replace(/ +$/, '').toUpperCase());
const trimDots = (s) => s.replace(/^[ .]+|[ .]+$/g, '');
const cut = (s, n) => [...s].slice(0, n).join('');
const isNameStem = (s) => !!s && len(s) <= MAX_STEM && s === trimDots(s) && !hasBadChar(s) && !isReserved(s);
const isFileName = (f) => f.toLowerCase().endsWith(EXT) && isNameStem(f.slice(0, -EXT.length));
const isProjectName = (n) => isFileName(n + EXT) && !n.toLowerCase().endsWith(EXT);
const isScriptId = (id) => typeof id === 'string' && id.startsWith('scripts/') && isFileName(id.slice(8));

/** @param {unknown} name @param {string} [fallback] @returns {string} a safe file stem, as `workspace.sanitize_name` */
export function sanitizeName(name, fallback = 'Untitled') {
  let s = String(name || '').split(/[\\/]/).pop();
  s = s.replace(/[\p{Cf}\p{Cs}\x7f-\x9f]/gu, '').replace(BAD_CHARS, '_');
  for (;;) {
    const before = s;
    s = trimDots(s);
    while (s.toLowerCase().endsWith(EXT)) s = trimDots(s.slice(0, -EXT.length));
    s = cut(s, MAX_STEM);
    if (isReserved(s)) {
      const dot = s.indexOf('.');
      s = dot < 0 ? `${s.replace(/ +$/, '')}_` : `${s.slice(0, dot).replace(/ +$/, '')}_${s.slice(dot)}`;
    }
    if (s === before) return s || fallback;
  }
}

/** `stem` or `stem (2)`...: unique ignoring case. `taken` holds lower-case names, `ext` included. */
function unique(taken, stem, ext) {
  let candidate = stem + ext;
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) {
    const suffix = ` (${n})`;
    candidate = cut(stem, MAX_STEM - suffix.length).replace(/[ .]+$/, '') + suffix + ext;
  }
  return candidate;
}

const DRAFT_STEM = /^D(\d{3,6}) (\S.*)$/u;
const PART_STEM = /^(\d{2,4}) (\S.*)$/u;

/** `{kind, name}` of a `projects/` id (`project`, `main`, `draft` or `part`), as `Workspace._project_ref`. */
function projectRef(id, kinds) {
  const bad = 'Invalid project id.';
  need(typeof id === 'string' && !!id && !/[\\\0:]/.test(id) && !id.startsWith('/'), bad);
  const parts = id.split('/');
  need(parts.length >= 2 && parts[0] === 'projects' && isProjectName(parts[1]), bad);
  const name = parts[1];
  let kind = '';
  if (parts.length === 2) kind = 'project';
  else if (parts.length === 3 && parts[2] === name + EXT) kind = 'main';
  else if (parts.length === 4 && ['drafts', 'parts'].includes(parts[2]) && isFileName(parts[3])) {
    if ((parts[2] === 'drafts' ? DRAFT_STEM : PART_STEM).test(parts[3].slice(0, -EXT.length))) {
      kind = parts[2] === 'drafts' ? 'draft' : 'part';
    }
  }
  need(!!kind && kinds.includes(kind), bad);
  return { kind, name };
}

function titleFromHead(text) {
  const lines = lf(text.slice(0, 8192)).replace(/^\ufeff/, '').split('\n');
  for (let i = 0; i < lines.length && lines[i].trim(); i += 1) {
    const m = /^title[ \t]*:[ \t]*(.*)$/i.exec(lines[i]);
    if (!m) continue;
    let value = m[1].trim();
    const next = lines[i + 1] || '';
    if (!value && /^\s/.test(next) && next.trim()) value = next.trim();
    return cut(value.replace(/(<br\s*\/?>|[*_])/gi, '').trim(), 200);
  }
  return '';
}

/** One workspace folder. */
function createWorkspace() {
  const files = new Map(); // id -> {text, mtime, version}
  const projects = new Set(); // names
  const trash = new Set(); // lower-case names
  const backups = new Map(); // project name -> count
  let clock = 0;

  const put = (id, text) => {
    clock += 1;
    const body = lf(text);
    files.set(id, { text: body, mtime: Date.now() / 1000 + clock / 1e6, version: `${clock}:${utf8(body)}` });
    return { id, version: files.get(id).version };
  };
  /** The stored spelling of an id (NTFS ignores letter case). */
  const find = (id) => (files.has(id) ? id : [...files.keys()].find((k) => k.toLowerCase() === id.toLowerCase()));
  const findProject = (name) => [...projects].find((p) => p.toLowerCase() === name.toLowerCase());
  const move = (from, to) => { files.set(to, files.get(from)); files.delete(from); };
  const namesIn = (folder) => new Set([...files.keys()]
    .filter((k) => k.startsWith(folder) && !k.slice(folder.length).includes('/'))
    .map((k) => k.slice(folder.length).toLowerCase()));

  function toTrash(stem, ext) {
    let name = stem + ext;
    const stamp = now().replace(/[-:TZ]/g, '').replace(/^(\d{8})/, '$1-');
    for (let n = 1; trash.has(name.toLowerCase()); n += 1) name = `${stem} ${stamp}${n > 1 ? `-${n}` : ''}${ext}`;
    trash.add(name.toLowerCase());
    return `.trash/${name}`;
  }

  function scriptPath(id) {
    need(typeof id === 'string' && !!id && !/[\\\0:]/.test(id) && !id.startsWith('/'), 'Invalid file id.');
    const parts = id.split('/');
    need(parts.length === 2 && parts[0] === 'scripts' && isFileName(parts[1]), 'Invalid file id.');
    return id;
  }
  const existing = (id) => {
    const key = find(scriptPath(id));
    need(key !== undefined, 'That file does not exist.');
    return key;
  };
  const projectDir = (id) => {
    const name = findProject(projectRef(id, ['project']).name);
    need(name !== undefined, 'That project does not exist.');
    return name;
  };
  const projectFile = (id) => {
    const ref = projectRef(id, ['main', 'draft', 'part']);
    need(findProject(ref.name) !== undefined, 'That project does not exist.');
    return ref;
  };

  const summary = (id, extra) => {
    const f = files.get(id);
    return { id, name: id.slice(id.lastIndexOf('/') + 1, -EXT.length), size: utf8(f.text), mtime: f.mtime, version: f.version, ...extra };
  };
  const listIn = (folder, rx) => [...files.keys()]
    .filter((k) => k.startsWith(folder) && rx.test(k.slice(folder.length, -EXT.length)))
    .map((k) => {
      const m = rx.exec(k.slice(folder.length, -EXT.length));
      return summary(k, { number: Number(m[1]), label: m[2] });
    })
    .sort((a, b) => a.number - b.number || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  const mainOf = (name) => `projects/${name}/${name}${EXT}`;
  const byName = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1);

  const read = (id, key) => {
    const f = files.get(key);
    return { id, text: f.text, version: f.version, newline: '\n', encoding: 'utf-8', bom: false, warning: '', mixed_newlines: false };
  };

  const ws = {
    listScripts: () => [...files.keys()].filter((k) => k.startsWith('scripts/')).sort(byName)
      .map((id) => ({ ...summary(id), title: titleFromHead(files.get(id).text), kind: 'script' })),

    readScript: (id) => read(id, existing(id)),

    saveScript(id, text, suggested, base) {
      if (id === null) {
        const name = unique(namesIn('scripts/'), sanitizeName(suggested), EXT);
        return put(`scripts/${name}`, text);
      }
      const key = find(scriptPath(id));
      if (base !== null && (key === undefined || files.get(key).version !== base)) return { conflict: true };
      return put(key || id, text);
    },

    rename(id, newName) {
      const key = existing(id);
      const taken = namesIn('scripts/');
      taken.delete(key.slice(8).toLowerCase());
      const to = `scripts/${unique(taken, sanitizeName(newName), EXT)}`;
      if (to !== key) move(key, to);
      return to;
    },

    duplicate(id) {
      const key = existing(id);
      const stem = `${cut(key.slice(8, -EXT.length), MAX_STEM - 7).replace(/[ .]+$/, '')} (copy)`;
      return put(`scripts/${unique(namesIn('scripts/'), stem, EXT)}`, files.get(key).text);
    },

    delete(id) {
      const key = existing(id);
      files.delete(key);
      return toTrash(key.slice(8, -EXT.length), EXT);
    },

    projectExists(id) {
      try { projectDir(id); return true; } catch { return false; }
    },

    projectList: () => [...projects].sort(byName).map((name) => {
      const id = `projects/${name}`;
      const main = files.get(mainOf(name));
      return {
        id, name, title: main ? titleFromHead(main.text) : '', kind: 'project',
        main: main ? mainOf(name) : null, size: main ? utf8(main.text) : 0, mtime: main ? main.mtime : 0,
        version: main ? main.version : '',
        drafts: listIn(`${id}/drafts/`, DRAFT_STEM).length, parts: listIn(`${id}/parts/`, PART_STEM).length,
      };
    }),

    projectRead(id) {
      const name = projectDir(id);
      const pid = `projects/${name}`;
      const main = files.has(mainOf(name)) ? summary(mainOf(name)) : null;
      const drafts = listIn(`${pid}/drafts/`, DRAFT_STEM);
      const parts = listIn(`${pid}/parts/`, PART_STEM);
      const notices = [];
      if (!main) {
        notices.push({ code: 'main_missing', stray: [], message: 'The main script file is missing from this project.' });
      } else if (parts.length) {
        const flat = (s) => s.split(/\s+/).filter(Boolean).join(' ');
        const tail = flat(parts.map((p) => files.get(p.id).text).join(' '));
        if (tail && flat(files.get(main.id).text).endsWith(tail)) {
          notices.push({ code: 'half_joined', message: 'The parts are already inside the main script. Join again to move them to the trash, or edit them first.' });
        }
      }
      return { id: pid, name, main, drafts, parts, notices };
    },

    projectFileRead(id) {
      projectFile(id);
      const key = find(id);
      need(key !== undefined, 'That file does not exist.');
      return read(id, key);
    },

    projectCreate(wanted, text) {
      const name = unique(new Set([...projects].map((p) => p.toLowerCase())), sanitizeName(wanted), '');
      projects.add(name);
      const { version } = put(mainOf(name), text === null ? NEW_SCRIPT : text);
      return { id: `projects/${name}`, main: mainOf(name), version };
    },

    projectSave(fileId, text, base) {
      projectFile(fileId);
      const key = find(fileId);
      if (base !== null && (key === undefined || files.get(key).version !== base)) return { conflict: true };
      return { id: fileId, version: put(key || fileId, text).version };
    },

    projectDelete(fileId) {
      const ref = projectFile(fileId);
      need(ref.kind !== 'main', 'The main script cannot be deleted on its own; move the whole project to the trash instead.');
      const key = find(fileId);
      need(key !== undefined, 'That file does not exist.');
      files.delete(key);
      return toTrash(`${findProject(ref.name)} - ${key.slice(key.lastIndexOf('/') + 1, -EXT.length)}`, EXT);
    },

    projectTrash(id) {
      const name = projectDir(id);
      for (const k of [...files.keys()]) if (k.startsWith(`projects/${name}/`)) files.delete(k);
      projects.delete(name);
      backups.delete(name);
      return toTrash(name, '');
    },

    projectRename(id, newName) {
      const old = projectDir(id);
      const taken = new Set([...projects].map((p) => p.toLowerCase()));
      taken.delete(old.toLowerCase());
      const name = unique(taken, sanitizeName(newName), '');
      if (name !== old) {
        for (const k of [...files.keys()]) {
          if (k.startsWith(`projects/${old}/`)) move(k, k === mainOf(old) ? mainOf(name) : `projects/${name}/${k.slice(old.length + 10)}`);
        }
        projects.delete(old);
        projects.add(name);
        backups.set(name, backups.get(old) || 0);
        backups.delete(old);
      }
      return `projects/${name}`;
    },

    projectDraft(projectId, label, text) {
      const name = projectDir(projectId);
      let body = text;
      if (body === null) {
        need(files.has(mainOf(name)), 'The project has no main script to take a draft from.');
        body = files.get(mainOf(name)).text;
      }
      let lab = cut(sanitizeName(label, 'draft'), 60);
      for (let s = lab.trim().replace(/^\.+|\.+$/g, ''); s !== lab; s = lab.trim().replace(/^\.+|\.+$/g, '')) lab = s;
      lab = lab || 'draft';
      const folder = `projects/${name}/drafts/`;
      const n = Math.max(0, ...listIn(folder, DRAFT_STEM).map((d) => d.number)) + 1;
      const id = `${folder}D${String(n).padStart(3, '0')} ${lab}${EXT}`;
      return { id, number: n, label: lab, version: put(id, body).version };
    },

    projectBackup(projectId) {
      const name = projectDir(projectId);
      const count = [...files.keys()].filter((k) => k.startsWith(`projects/${name}/`)).length;
      const made = (backups.get(name) || 0) + 1;
      backups.set(name, made);
      clock += 1;
      const stamp = now().slice(0, 19).replace(/:/g, '-');
      return { backup: `${stamp}-${clock}`, files: count, pruned: made > 5 ? 1 : 0 };
    },

    scriptToProject(id, wanted) {
      const key = existing(id);
      const name = sanitizeName(wanted || key.slice(8, -EXT.length));
      need(findProject(name) === undefined, 'A project with that name already exists.');
      projects.add(name);
      put(mainOf(name), files.get(key).text);
      files.delete(key);
      return { id: `projects/${name}`, main: mainOf(name), trash: toTrash(key.slice(8, -EXT.length), EXT), warning: '' };
    },

    revealCheck(id) {
      if (['scripts', 'projects', 'exports'].includes(id)) return;
      if (id.startsWith('projects/')) {
        const ref = projectRef(id, ['project', 'main', 'draft', 'part']);
        need(ref.kind === 'project' ? findProject(ref.name) !== undefined : find(id) !== undefined, 'That file does not exist.');
      } else if (id.startsWith('exports/')) {
        const file = id.slice(8);
        need(file.toLowerCase().endsWith('.pdf') && isNameStem(file.slice(0, -4)), 'Invalid file id.');
        need(false, 'That file does not exist.'); // nothing is exported to the mock workspace
      } else existing(id);
    },
  };
  return ws;
}

/* ---- settings (Settings.apply) -------------------------------------------------------------- */
const defaultSettings = () => ({
  theme: 'auto', zoom: 1, editor_width: 440, workspace_dir: '', reduced_motion: 'auto', ai_model: 'claude-opus-5-5',
  pdf_paper: 'letter',
  page: { zoom: 1, show_notes: true, show_scene_numbers: 'auto', contd_after_action: false },
  tableread: { enabled: true, rate: 1, narrator: false, read_headings: false },
  editor: { font_size: 15, show_whitespace: false, wrap: true },
});
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
/** Python's `round(v, digits)` for a value of 0 or more: to the nearest, and to the even neighbour on an exact tie. */
function pyRound(v, digits) {
  const halves = v * 2 ** (digits + 1); // a float is exactly halfway only when this is an odd whole number
  if (!Number.isInteger(halves) || halves % 2 === 0) return Number(v.toFixed(digits));
  const below = Math.floor(v * 10 ** digits);
  return (below + (below % 2)) / 10 ** digits;
}

/** Merge user-editable values, ignoring anything invalid or unknown; `workspace_dir` is never set here. */
function applySettings(s, data) {
  const pick = (target, source, key, allowed) => { if (allowed.includes(source[key])) target[key] = source[key]; };
  const flags = (target, source, keys) => { for (const k of keys) if (typeof source[k] === 'boolean') target[k] = source[k]; };
  pick(s, data, 'theme', ['auto', 'light', 'dark']);
  pick(s, data, 'reduced_motion', ['auto', 'on', 'off']);
  pick(s, data, 'pdf_paper', ['letter', 'a4']);
  if (num(data.editor_width)) s.editor_width = Math.trunc(clampTo(data.editor_width, 200, 2000));
  if (num(data.zoom)) s.zoom = pyRound(clampTo(data.zoom, 0.8, 1.5), 2);
  if (typeof data.ai_model === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(data.ai_model)) s.ai_model = data.ai_model;
  const { page, tableread, editor } = data;
  if (isObject(page)) {
    if (num(page.zoom)) s.page.zoom = pyRound(clampTo(page.zoom, 0.6, 1.6), 2);
    flags(s.page, page, ['show_notes', 'contd_after_action']);
    pick(s.page, page, 'show_scene_numbers', ['auto', 'on', 'off']);
  }
  if (isObject(tableread)) {
    if (num(tableread.rate)) s.tableread.rate = pyRound(clampTo(tableread.rate, 0.5, 2), 2);
    flags(s.tableread, tableread, ['enabled', 'narrator', 'read_headings']);
  }
  if (isObject(editor)) {
    if (num(editor.font_size)) s.editor.font_size = pyRound(clampTo(editor.font_size, 12, 20), 0);
    flags(s.editor, editor, ['show_whitespace', 'wrap']);
  }
}

/* ---- progress (progress.py) ----------------------------------------------------------------- */
const MOD = 'm[1-9][0-9]?';
const LESSON_ID = new RegExp(`^${MOD}-l[1-9][0-9]?$`);
const CHECKPOINT_ID = new RegExp(`^${MOD}-cp$`);
const MODULE_ID = new RegExp(`^${MOD}$`);
const STEP_ID = new RegExp(`^(${MOD}-(?:l[1-9][0-9]?|cp))-s[1-9][0-9]{0,2}$`);
const LESSON_STATUSES = ['not_started', 'in_progress', 'completed', 'completed_with_help'];
const CAPSTONE_STATUSES = ['not_started', 'in_progress', 'completed'];

const emptyProgress = () => ({ schema_version: 1, created: now(), updated: now(), content_version: '', personalization: {}, lessons: {}, checkpoints: {}, capstone: {} });

function payloadFields(payload, op, required, optional = []) {
  need(Object.keys(payload).every((k) => required.includes(k) || optional.includes(k)), `${op}: unexpected field(s)`);
  const missing = required.filter((k) => !own(payload, k));
  need(!missing.length, `${op}: missing field(s): ${missing.join(', ')}`);
  return payload;
}
const matching = (v, rx, what) => { need(typeof v === 'string' && rx.test(v), `invalid ${what}`); return v; };
const bool = (v, what) => { need(typeof v === 'boolean', `${what} must be true or false`); return v; };
const oneOf = (v, allowed, what) => { need(allowed.includes(v), `${what} must be one of: ${allowed.join(', ')}`); return v; };
const contentVersion = (p) => (own(p, 'content_version') ? matching(p.content_version, /^[A-Za-z0-9._-]{1,64}$/, 'content_version') : null);
function shortText(v, what) {
  need(typeof v === 'string' && !!v.trim() && len(v.trim()) <= 40
    && !/(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v), `${what} must be a short single-line text (up to 40 characters)`);
  return v.trim();
}

/** Each operation validates its payload and returns the change to make. */
const OPS = {
  record_step(payload) {
    const p = payloadFields(payload, 'record_step', ['step', 'passed'], ['helped', 'content_version']);
    const cv = contentVersion(p);
    const m = typeof p.step === 'string' ? STEP_ID.exec(p.step) : null;
    need(!!m, 'invalid step id');
    const passed = bool(p.passed, 'passed');
    const helped = bool(own(p, 'helped') ? p.helped : false, 'helped');
    return (d) => {
      if (cv !== null) d.content_version = cv;
      const lesson = d.lessons[m[1]] ||= { steps: {} };
      const old = lesson.steps[p.step] || {};
      lesson.steps[p.step] = { passed: !!old.passed || passed, attempts: Math.min(100000, (old.attempts || 0) + 1), helped: !!old.helped || helped, at: now() };
      lesson.updated = now();
      if (!['completed', 'completed_with_help'].includes(lesson.status)) lesson.status = 'in_progress';
    };
  },
  record_checkpoint(payload) {
    const p = payloadFields(payload, 'record_checkpoint', ['id', 'score', 'passed'], ['checks', 'content_version']);
    const cv = contentVersion(p);
    const id = matching(p.id, CHECKPOINT_ID, 'checkpoint id');
    need(num(p.score) && p.score >= 0 && p.score <= 1, 'score must be a number from 0 to 1');
    const score = pyRound(p.score, 4);
    const passed = bool(p.passed, 'passed');
    const checks = own(p, 'checks') ? p.checks : {};
    need(isObject(checks) && Object.keys(checks).length <= 40, 'checks must be an object with at most 40 entries');
    need(Object.entries(checks).every(([k, v]) => /^[A-Za-z0-9_.-]{1,60}$/.test(k) && typeof v === 'boolean'),
      'checks must map check ids to true or false');
    return (d) => {
      if (cv !== null) d.content_version = cv;
      const cp = d.checkpoints[id] ||= { attempts: [] };
      cp.attempts = [...cp.attempts, { at: now(), score, checks: { ...checks } }].slice(-10);
      cp.best = Math.max(cp.best || 0, score);
      cp.passed = !!cp.passed || passed;
    };
  },
  set_personalization(payload) {
    const p = payloadFields(payload, 'set_personalization', [], ['genre', 'hero']);
    need(Object.keys(p).length > 0, 'set_personalization: nothing to set');
    const values = {};
    for (const k of ['genre', 'hero']) if (own(p, k)) values[k] = shortText(p[k], k);
    return (d) => { Object.assign(d.personalization, values); };
  },
  set_lesson_status(payload) {
    const p = payloadFields(payload, 'set_lesson_status', ['lesson', 'status']);
    need(typeof p.lesson === 'string' && (LESSON_ID.test(p.lesson) || CHECKPOINT_ID.test(p.lesson)), 'invalid lesson id');
    const status = oneOf(p.status, LESSON_STATUSES, 'status');
    return (d) => { const lesson = d.lessons[p.lesson] ||= { steps: {} }; lesson.status = status; lesson.updated = now(); };
  },
  set_capstone(payload) {
    const p = payloadFields(payload, 'set_capstone', ['status'], ['project']);
    const status = oneOf(p.status, CAPSTONE_STATUSES, 'status');
    if (own(p, 'project')) {
      const parts = typeof p.project === 'string' ? p.project.split('/') : [];
      need(parts.length === 2 && parts[0] === 'projects' && isNameStem(parts[1]), 'project must be a project id such as projects/My Film');
    }
    return (d) => { d.capstone.status = status; if (own(p, 'project')) d.capstone.project = p.project; };
  },
};

/* ---- the bridge (api.py) -------------------------------------------------------------------- */
const str = (v, what, { max = MAX_NAME, empty = true } = {}) => {
  need(typeof v === 'string', `${what} must be text.`);
  need(!longer(v, max), `${what} is too long.`);
  need(empty || !!v, `${what} is required.`);
  return v;
};
const textArg = (v) => {
  str(v, 'The text', { max: MAX_BYTES });
  need(v.isWellFormed(), BAD_SURROGATE);
  need(v.length * 3 <= MAX_BYTES || utf8(v) <= MAX_BYTES, 'The text is too long.');
  return v;
};
const idIn = (v, folder, what) => {
  need(typeof v === 'string' && !longer(v, MAX_ID) && v.startsWith(`${folder}/`), `That is not a ${what} id.`);
  return v;
};
const flag = (v) => { if (v === null) return false; need(typeof v === 'boolean', 'The overwrite flag must be true or false.'); return v; };
function overwriteBase(base, overwrite) {
  if (flag(overwrite)) {
    need(base === null, 'Send either a version or the overwrite flag, not both.');
    return null;
  }
  need(typeof base === 'string' && !!base && !longer(base, MAX_ID), 'The file version is missing; reload the file before saving.');
  return base;
}
const saved = (result) => {
  need(!result.conflict, 'The file changed outside the app.', { conflict: true });
  return result;
};
const stemOk = (slot) => need(typeof slot === 'string' && /^[a-z0-9-]{1,40}$/.test(slot), 'That is not a valid draft slot.');

/**
 * @param {string} [search] the page's query string
 * @returns {Record<string, (...args: any[]) => Promise<object>>} the mock `Api`
 */
export function createMockApi(search = '') {
  const q = new URLSearchParams(search);
  const readOnly = q.get('readonly') === '1';
  const cancelDialogs = q.get('cancel') === '1';
  const settings = defaultSettings();
  if (q.has('theme')) applySettings(settings, { theme: q.get('theme') });
  const progress = emptyProgress();
  let data = progress;
  let notice = q.get('notice') === '1'
    ? 'Your progress file could not be read and no usable backup exists; progress was reset.' : '';
  if (readOnly) notice = 'This progress was saved by a newer version of the app. It is shown read-only and will not be changed.';
  let workspace = createWorkspace();
  let workspaceId = 1;
  let unsaved = false;
  const drafts = new Map(); // slot -> {for_id, workspace, text, mtime}
  let draftClock = 0;

  const snapshot = () => {
    const out = structuredClone(data);
    Object.assign(out, { notice, read_only: readOnly });
    const project = out.capstone.project;
    out.capstone.project_state = project === undefined ? 'none' : workspace.projectExists(project) ? 'ok' : 'not_found';
    return out;
  };
  const commit = (change) => {
    need(!readOnly, NEWER);
    const work = structuredClone(data);
    change(work);
    work.updated = now();
    data = work;
    return { progress: snapshot() };
  };
  const listing = () => ({ scripts: workspace.listScripts(), projects: workspace.projectList() });
  const cancelled = (message) => new Refused(message, { cancelled: true });
  const draftOf = (d) => (d.workspace === workspaceId ? d.for_id : null);

  // Each entry is [number of required arguments, the defaults of the optional ones, the body].
  const methods = {
    get_state: [0, [], () => ({
      version: 'mock', settings: structuredClone(settings), settings_read_only: readOnly, progress: snapshot(),
      workspace: listing(), content_hash: q.get('built') === '1' ? 'mock' : null, preview: q.get('preview') === '1', voices_hint: false,
    })],
    progress_update: [2, [], (op, payload) => {
      str(op, 'The operation', { max: 40, empty: false });
      need(isObject(payload) && Object.keys(payload).length <= MAX_KEYS, 'The payload must be an object.');
      need(own(OPS, op), 'unknown progress operation');
      const change = OPS[op](payload);
      if (op === 'set_capstone' && own(payload, 'project')) need(workspace.projectExists(payload.project), 'project not found');
      return commit(change);
    }],
    progress_reset: [1, [], (scope) => {
      str(scope, 'The scope', { max: 20, empty: false });
      if (scope === 'all') return commit((d) => { Object.assign(d, { personalization: {}, lessons: {}, checkpoints: {}, capstone: {} }); });
      if (MODULE_ID.test(scope)) {
        return commit((d) => {
          for (const key of ['lessons', 'checkpoints']) d[key] = Object.fromEntries(Object.entries(d[key]).filter(([k]) => !k.startsWith(`${scope}-`)));
        });
      }
      need(LESSON_ID.test(scope) || CHECKPOINT_ID.test(scope), 'invalid reset scope');
      return commit((d) => { delete d.lessons[scope]; delete d.checkpoints[scope]; });
    }],
    progress_dismiss_notice: [0, [], () => { notice = ''; return { progress: snapshot() }; }],

    workspace_list: [0, [], () => listing()],
    script_read: [1, [], (id) => workspace.readScript(idIn(id, 'scripts', 'script'))],
    script_save: [2, ['', null, false], (id, text, suggested, base, overwrite) => {
      textArg(text);
      const name = suggested === null ? '' : str(suggested, 'The name');
      let version = base;
      if (id === null) need(base === null && !flag(overwrite), 'A new script has no version to check.');
      else { idIn(id, 'scripts', 'script'); version = overwriteBase(base, overwrite); }
      return saved(workspace.saveScript(id, text, name, version));
    }],
    script_delete: [1, [], (id) => ({ trash: workspace.delete(idIn(id, 'scripts', 'script')) })],
    script_rename: [2, [], (id, name) => {
      idIn(id, 'scripts', 'script');
      str(name, 'The name', { empty: false });
      return { id: workspace.rename(id, name) };
    }],
    script_duplicate: [1, [], (id) => workspace.duplicate(idIn(id, 'scripts', 'script'))],
    script_to_project: [2, [], (id, name) => {
      idIn(id, 'scripts', 'script');
      str(name, 'The name');
      return workspace.scriptToProject(id, name);
    }],

    project_list: [0, [], () => ({ projects: workspace.projectList() })],
    project_create: [1, [null], (name, text) => {
      str(name, 'The name', { empty: false });
      if (text !== null) textArg(text);
      return workspace.projectCreate(name, text);
    }],
    project_read: [1, [], (id) => {
      idIn(id, 'projects', 'project');
      return id.split('/').length > 2 ? workspace.projectFileRead(id) : workspace.projectRead(id);
    }],
    project_rename: [2, [], (id, name) => {
      idIn(id, 'projects', 'project');
      str(name, 'The name', { empty: false });
      return { id: workspace.projectRename(id, name) };
    }],
    project_trash: [1, [], (id) => ({ trash: workspace.projectTrash(idIn(id, 'projects', 'project')) })],
    project_save: [2, [null, false], (fileId, text, base, overwrite) => {
      idIn(fileId, 'projects', 'project file');
      textArg(text);
      return saved(workspace.projectSave(fileId, text, overwriteBase(base, overwrite)));
    }],
    project_delete: [1, [], (fileId) => ({ trash: workspace.projectDelete(idIn(fileId, 'projects', 'project file')) })],
    project_draft: [1, ['', null], (projectId, label, text) => {
      idIn(projectId, 'projects', 'project');
      const lab = label === null ? '' : str(label, 'The label');
      if (text !== null) textArg(text);
      return workspace.projectDraft(projectId, lab, text);
    }],
    project_backup: [1, [], (projectId) => workspace.projectBackup(idIn(projectId, 'projects', 'project'))],

    import_dialog: [0, [], () => {
      if (cancelDialogs) throw cancelled('Nothing was chosen.');
      return { name: 'imported', text: 'Title: Imported\n\nINT. HALL - DAY\n\n', warning: '' };
    }],
    export_dialog: [2, [], (text, name) => {
      textArg(text);
      str(name, 'The name');
      if (cancelDialogs) throw cancelled('Nothing was saved.');
      return { name: sanitizeName(name) + EXT };
    }],

    settings_update: [1, [], (values) => {
      need(isObject(values) && Object.keys(values).length <= MAX_KEYS, 'The settings must be an object.');
      need(!own(values, 'workspace_dir'), 'The workspace folder is changed with the folder dialog only.');
      applySettings(settings, values);
      return { settings: structuredClone(settings), settings_saved: !readOnly };
    }],
    choose_workspace: [0, [], () => {
      const refuse = () => need(!unsaved, 'Save or discard your changes before changing the workspace folder.');
      refuse();
      if (cancelDialogs) throw cancelled('No folder was chosen.');
      settings.workspace_dir = 'C:\\Users\\mock\\Documents\\FountScreen (mock)';
      workspace = createWorkspace();
      workspaceId += 1;
      return { settings: structuredClone(settings), settings_saved: !readOnly, workspace: listing() };
    }],
    reveal: [1, [], (id) => {
      str(id, 'The file id', { max: MAX_ID, empty: false });
      workspace.revealCheck(id);
      return {};
    }],
    set_unsaved: [1, [], (dirty) => {
      need(typeof dirty === 'boolean', 'The flag must be true or false.');
      unsaved = dirty;
      return {};
    }],

    autosave_write: [2, [null], (slot, text, forId) => {
      stemOk(slot);
      need(forId === null || isScriptId(forId), 'That is not a script id.');
      need(typeof text === 'string' && !longer(text, MAX_BYTES), 'The draft is too large or is not text.');
      need(text.isWellFormed(), BAD_SURROGATE);
      need(utf8(text) <= MAX_BYTES, 'The draft is too large.');
      draftClock += 1;
      drafts.set(slot, { for_id: forId, workspace: workspaceId, text, mtime: Date.now() / 1000 + draftClock / 1e6 });
      return {};
    }],
    autosave_list: [0, [], () => ({
      drafts: [...drafts].map(([slot, d]) => ({ slot, for_id: draftOf(d), mtime: d.mtime, size: utf8(d.text) }))
        .sort((a, b) => b.mtime - a.mtime || a.slot.localeCompare(b.slot)),
    })],
    autosave_read: [1, [], (slot) => {
      stemOk(slot);
      const d = drafts.get(slot);
      need(!!d, 'There is no draft in that slot.');
      return { slot, for_id: draftOf(d), text: d.text };
    }],
    autosave_discard: [1, [], (slot) => { stemOk(slot); drafts.delete(slot); return {}; }],

    log_client_error: [1, [], (msg) => {
      need(typeof msg === 'string', 'The message must be text.');
      console.debug('[mock-bridge] client error', cut(msg, 300));
      return {};
    }],
  };

  const run = ([required, defaults, body], args) => {
    try {
      const sent = JSON.parse(JSON.stringify(args));
      need(sent.length >= required && sent.length <= required + defaults.length, INVALID);
      const full = [...sent, ...defaults.slice(sent.length - required)];
      return JSON.parse(JSON.stringify({ ok: true, ...body(...full) }));
    } catch (e) {
      if (e instanceof Refused) return { ok: false, error: e.message, ...e.extra };
      console.error('[mock-bridge]', e);
      return { ok: false, error: 'Something went wrong.' };
    }
  };
  return Object.fromEntries(Object.entries(methods).map(([name, spec]) => [name, async (...args) => run(spec, args)]));
}
