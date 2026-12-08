// The app core: loads config.json, applies the brand, loads the views listed in config, keeps
// the jobs in sync with the server, and runs the job drawer. Views live in ./views/ and only
// draw the jobs they are given (see views/README.md).
import {
  configure, STATUSES, PRIORITIES, statusLabel, statusGroup, isDone, flags,
  formatDateTime, blankJob, cleanJobs, newId, toISODate,
} from './jobs.js';
import { applyBrand } from './theme.js';
import { esc, plural, lane, avatar } from './ui.js';

const $ = sel => document.querySelector(sel);

const state = {
  config: {},
  views: [],           // loaded view modules, in config order
  view: null,          // id of the view on screen
  jobs: [],
  revision: 0,
  loaded: false,
  unsaved: false,
  search: '',
  chip: '',            // 'late' | 'soon' | 'waiting' | 'quiet' | ''
  owner: '',
  showDone: false,
  viewState: {},       // per-view memory (sort order, collapsed groups...) keyed by view id
  draft: null, original: null, dirty: false, returnFocus: null,
};

/* ---------- Start up ---------- */

async function start() {
  try {
    const res = await fetch('config.json', { cache: 'no-store' });
    state.config = res.ok ? await res.json() : {};
  } catch (error) {
    console.warn('config.json could not be read, so the defaults are used.', error);
    state.config = {};
  }
  configure(state.config.jobs);
  applyBrand(state.config);

  const ids = (state.config.app?.views || ['focus', 'board', 'timeline', 'clients', 'list']).filter(id => /^[a-z0-9-]+$/.test(id));
  const loaded = await Promise.all(ids.map(id => import(`./views/${id}.js`).then(m => m.default).catch(error => {
    console.warn(`The view "${id}" listed in config.json could not be loaded.`, error);
    return null;
  })));
  state.views = loaded.filter(view => view && view.id && typeof view.render === 'function');
  const wanted = location.hash.slice(1) || localStorage.getItem('jt-view') || state.config.app?.defaultView;
  state.view = (state.views.find(v => v.id === wanted) || state.views[0])?.id || null;
  renderNav();
  await load();
}

async function load() {
  try {
    const res = await fetch('api/jobs');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { banner(`The jobs couldn't load: ${data.error || `error ${res.status}`}`); return render(); }
    state.jobs = data.jobs; state.revision = data.revision; state.loaded = true;
    banner('');
  } catch {
    banner('Could not reach the server. Start it with "node server.mjs" in the project folder, then reload this page.');
  }
  render();
}

/* ---------- Saving ---------- */

// Resolves to 'ok', 'conflict', 'error' or 'not-loaded'.
let saving = Promise.resolve();
let retryTimer = null;
function persist() {
  if (!state.loaded) {
    toast('Nothing can be saved until the jobs have loaded. Reload the page.', true);
    return Promise.resolve('not-loaded');
  }
  const run = saving.then(saveNow, saveNow);
  saving = run;
  return run;
}
async function saveNow() {
  clearTimeout(retryTimer);
  try {
    const res = await fetch('api/jobs', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: state.revision, jobs: state.jobs }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) {
      state.jobs = data.jobs; state.revision = data.revision; state.unsaved = false;
      render();
      toast('These jobs were changed in another window, so you are now seeing the latest. Make your change again.', true);
      return 'conflict';
    }
    if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
    state.revision = data.revision; state.unsaved = false;
    banner('');
    return 'ok';
  } catch (error) {
    state.unsaved = true;
    banner(`Not saved: ${error instanceof TypeError ? 'the server is not running' : error.message}. Your changes are only in this window. Trying again every 10 seconds.`);
    retryTimer = setTimeout(persist, 10000);
    return 'error';
  }
}

/* ---------- Helpers ---------- */

function banner(text) { const el = $('#banner'); el.textContent = text; el.hidden = !text; }
let toastTimer;
function toast(text, isError = false) {
  const el = $('#toast');
  el.textContent = text; el.classList.toggle('error', isError); el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 6000 : 2600);
}
const unique = key => [...new Set(state.jobs.map(j => j[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-AU'));
const waitingLabel = () => (STATUSES.find(s => s.group === 'waiting')?.label || 'Waiting');

const CHIPS = {
  late: { label: 'Running late', dot: 'late', test: job => lane(job) === 'late' },
  soon: { label: 'Due soon', dot: 'soon', test: job => flags(job).includes('due-soon') },
  waiting: { label: () => waitingLabel(), dot: '', test: job => statusGroup(job.status) === 'waiting' },
  quiet: { label: 'Gone quiet', dot: 'quiet', test: job => flags(job).includes('quiet') },
};

function matchesSearch(job, text) {
  if (!text) return true;
  return [job.title, job.client, job.owner, job.notes, job.nextStep, ...(job.checklist || []).map(i => i.text), ...(job.updates || []).map(u => u.text)]
    .filter(Boolean).join(' ').toLowerCase().includes(text);
}

// The jobs the current view should draw: search, chip and owner applied. Done jobs are included
// only when state.showDone is on (a view can turn it on with app.setShowDone).
function visibleJobs(includeDone = state.showDone) {
  const text = state.search.trim().toLowerCase();
  return state.jobs.filter(job =>
    (includeDone || !isDone(job)) &&
    matchesSearch(job, text) &&
    (!state.chip || CHIPS[state.chip].test(job)) &&
    (!state.owner || job.owner === state.owner));
}

/* ---------- The API every view receives ---------- */

const app = {
  get config() { return state.config; },
  get now() { return new Date(); },
  get jobs() { return visibleJobs(); },
  get allJobs() { return state.jobs; },
  get matching() { return visibleJobs(true); },
  get showDone() { return state.showDone; },
  get doneCount() { return visibleJobs(true).filter(isDone).length; },
  get filtered() { return Boolean(state.search.trim() || state.chip || state.owner); },
  setShowDone(on) { state.showDone = Boolean(on); render(); },
  openJob(id) { const job = state.jobs.find(j => j.id === id); if (job) openDrawer(job); },
  newJob(defaults = {}) { openDrawer(null, defaults); },
  moveJob,
  // Somewhere for a view to remember things between renders (sort order, open groups...).
  memory(viewId) { return (state.viewState[viewId] ||= {}); },
  render: () => render(),
  toast,
};

/* ---------- Render ---------- */

function renderNav() {
  $('#views').innerHTML = state.views.map(v => `<button type="button" data-view="${esc(v.id)}"${v.id === state.view ? ' aria-current="page"' : ''}>${esc(v.label || v.id)}</button>`).join('');
  $('#views').hidden = state.views.length < 2;
  // Buttons change width when the brand font arrives or the window resizes.
  const watch = new ResizeObserver(showCurrentView);
  document.querySelectorAll('#views button').forEach(b => watch.observe(b));
}

function renderIntro() {
  const active = state.jobs.filter(j => !isDone(j));
  const count = name => active.filter(j => lane(j) === name).length;
  const late = count('late'), waiting = count('waiting'), paused = count('paused');
  const onTrack = active.length - late - waiting - paused;
  let main, rest;
  if (!state.jobs.length) { main = 'No jobs yet.'; rest = 'Add your first one.'; }
  else if (!active.length) { main = 'All done.'; rest = 'Nothing open.'; }
  else if (late) {
    main = `${plural(late, 'job')} ${late === 1 ? 'needs' : 'need'} you.`;
    rest = [onTrack > 0 && `${onTrack} on track`, waiting > 0 && `${waiting} waiting`, paused > 0 && `${paused} paused`].filter(Boolean).join(', ') + '.';
  } else { main = 'All on track.'; rest = `${plural(active.length, 'open job')}.`; }
  $('#headline').innerHTML = `${esc(main)} <span class="rest">${esc(rest === '.' ? '' : rest)}</span>`;

  const chips = Object.entries(CHIPS).map(([id, chip]) => {
    const count = active.filter(chip.test).length;
    if (!count && state.chip !== id) return '';
    const label = typeof chip.label === 'function' ? chip.label() : chip.label;
    return `<button type="button" class="chip" data-chip="${id}" aria-pressed="${state.chip === id}">${chip.dot ? `<span class="dot ${chip.dot}"></span>` : ''}${esc(label)} <b>${count}</b></button>`;
  }).join('');
  const owners = unique('owner');
  const ownerChips = owners.length > 1 ? owners.map(name =>
    `<button type="button" class="chip avatar-chip" data-owner="${esc(name)}" aria-pressed="${state.owner === name}" title="Only ${esc(name)}'s jobs">${avatar(name)}${esc(name)}</button>`).join('') : '';
  $('#chips').innerHTML = chips + ownerChips;
}

// On narrow screens the nav scrolls sideways; keep the selected view in sight without moving the page.
function showCurrentView() {
  const nav = $('#views'), current = nav.querySelector('[aria-current]');
  if (!current || nav.scrollWidth <= nav.clientWidth) return;
  const box = nav.getBoundingClientRect(), item = current.getBoundingClientRect();
  if (item.left < box.left) nav.scrollLeft -= box.left - item.left + 8;
  else if (item.right > box.right) nav.scrollLeft += item.right - box.right + 8;
}

function render() {
  renderIntro();
  document.querySelectorAll('#views button').forEach(b => b.toggleAttribute('aria-current', b.dataset.view === state.view));
  document.querySelectorAll('#views button[aria-current]').forEach(b => b.setAttribute('aria-current', 'page'));
  showCurrentView();
  const root = $('#view');
  const view = state.views.find(v => v.id === state.view);
  if (!view) { root.innerHTML = '<p class="empty">No views are listed in config.json.</p>'; return; }
  if (!state.loaded) { root.innerHTML = ''; return; }
  try {
    view.render(root, app);
  } catch (error) {
    console.error(error);
    root.innerHTML = `<p class="empty">The ${esc(view.label || view.id)} view hit a problem: ${esc(error.message)}</p>`;
  }
  const samples = state.jobs.filter(j => j.sample).length;
  $('#clear-sample-btn').hidden = !samples;
  $('#clear-sample-btn').textContent = `Remove sample jobs (${samples})`;
  $('#client-list').innerHTML = unique('client').map(v => `<option value="${esc(v)}">`).join('');
  $('#owner-list').innerHTML = unique('owner').map(v => `<option value="${esc(v)}">`).join('');
}

function setView(id) {
  if (!state.views.some(v => v.id === id)) return;
  state.view = id;
  localStorage.setItem('jt-view', id);
  history.replaceState(null, '', `#${id}`);
  render();
}

/* ---------- Changing jobs ---------- */

function moveJob(id, status) {
  const job = state.jobs.find(j => j.id === id);
  if (!job || job.status === status || !STATUSES.some(s => s.id === status)) return;
  const now = new Date().toISOString();
  job.updates = [...job.updates, { id: newId(), text: `Moved from ${statusLabel(job.status)} to ${statusLabel(status)}.`, at: now }];
  job.status = status;
  job.updatedAt = now;
  delete job.sample;
  render();
  persist();
  toast(`${job.title}: ${statusLabel(status)}`);
}

/* ---------- Drawer ---------- */

const form = $('#job-form');
const options = (list, selected) => {
  const items = list.some(o => o.id === selected) || !selected ? list : [...list, { id: selected, label: `${selected} (not in config)` }];
  return items.map(o => `<option value="${esc(o.id)}"${o.id === selected ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
};

function openDrawer(job, defaults = {}) {
  if (!state.loaded) return toast('The jobs have not loaded yet. Reload the page.', true);
  state.returnFocus = document.activeElement;
  state.original = job || null;
  state.draft = job ? structuredClone(job) : { ...blankJob(), ...defaults };
  state.dirty = false;
  form.status.innerHTML = options(STATUSES, state.draft.status);
  form.priority.innerHTML = options(PRIORITIES, state.draft.priority);
  for (const name of ['title', 'client', 'owner', 'startDate', 'dueDate', 'nextStep', 'nextStepDate', 'notes']) form[name].value = state.draft[name] || '';
  $('#title-error').hidden = true;
  $('#delete-btn').hidden = !job;
  $('#checklist-new').value = '';
  $('#update-new').value = '';
  $('#drawer-meta').textContent = job ? `Added ${formatDateTime(job.createdAt)} · changed ${formatDateTime(job.updatedAt)}` : '';
  renderChecklist();
  renderUpdates();
  $('#drawer').hidden = false;
  $('#scrim').hidden = false;
  form.title.focus();
}

function closeDrawer(force = false) {
  if (!force && state.dirty && !confirm('Discard your changes to this job?')) return;
  $('#drawer').hidden = true;
  $('#scrim').hidden = true;
  state.draft = null; state.original = null; state.dirty = false;
  if (state.returnFocus?.isConnected) state.returnFocus.focus();
}

const xIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
function renderChecklist() {
  const items = state.draft.checklist;
  $('#checklist').innerHTML = items.map(item => `<li class="${item.done ? 'done' : ''}">
    <label><input type="checkbox" data-check="${esc(item.id)}"${item.done ? ' checked' : ''}><span>${esc(item.text)}</span></label>
    <button type="button" class="icon-btn" data-remove-item="${esc(item.id)}" aria-label="Remove ${esc(item.text)}">${xIcon}</button></li>`).join('');
  $('#checklist-count').textContent = items.length ? `${items.filter(i => i.done).length}/${items.length}` : '';
}
function renderUpdates() {
  $('#updates').innerHTML = [...state.draft.updates].reverse().map(u => `<li><div>${esc(u.text)}<time datetime="${esc(u.at)}">${formatDateTime(u.at)}</time></div>
    <button type="button" class="icon-btn" data-remove-update="${esc(u.id)}" aria-label="Remove update">${xIcon}</button></li>`).join('');
}

function addChecklistItem() {
  const input = $('#checklist-new');
  const text = input.value.trim();
  if (!text) return input.focus();
  state.draft.checklist.push({ id: newId(), text, done: false });
  input.value = ''; state.dirty = true;
  renderChecklist(); input.focus();
}
function addUpdate() {
  const input = $('#update-new');
  const text = input.value.trim();
  if (!text) return input.focus();
  state.draft.updates.push({ id: newId(), text, at: new Date().toISOString() });
  input.value = ''; state.dirty = true;
  renderUpdates();
}

function saveDraft(event) {
  event.preventDefault();
  const draft = state.draft;
  for (const name of ['title', 'client', 'owner', 'status', 'priority', 'startDate', 'dueDate', 'nextStep', 'nextStepDate', 'notes']) draft[name] = form[name].value;
  draft.title = draft.title.trim();
  if (!draft.title) { $('#title-error').hidden = false; form.title.focus(); return; }
  const now = new Date().toISOString();
  const leftoverTask = $('#checklist-new').value.trim();
  const leftoverUpdate = $('#update-new').value.trim();
  if (state.original && !leftoverTask && !leftoverUpdate && JSON.stringify(cleanJobs([draft])[0]) === JSON.stringify(cleanJobs([state.original])[0])) {
    closeDrawer(true);
    return;
  }
  if (state.original && state.original.status !== draft.status) {
    draft.updates.push({ id: newId(), text: `Moved from ${statusLabel(state.original.status)} to ${statusLabel(draft.status)}.`, at: now });
  }
  if (leftoverTask) draft.checklist.push({ id: newId(), text: leftoverTask, done: false });
  if (leftoverUpdate) draft.updates.push({ id: newId(), text: leftoverUpdate, at: now });
  draft.updatedAt = now;
  delete draft.sample; // a sample job someone has changed is theirs now
  const [clean] = cleanJobs([draft]);
  const index = state.jobs.findIndex(j => j.id === clean.id);
  if (index === -1) state.jobs.push(clean); else state.jobs[index] = clean;
  closeDrawer(true);
  render();
  persist();
  toast(index === -1 ? `Added ${clean.title}` : `Saved ${clean.title}`);
}

function deleteJob() {
  const job = state.original;
  if (!job || !confirm(`Delete “${job.title}”? This can't be undone.`)) return;
  state.jobs = state.jobs.filter(j => j.id !== job.id);
  closeDrawer(true);
  render();
  persist();
  toast(`Deleted ${job.title}`);
}

/* ---------- Export, import, sample jobs ---------- */

function exportJobs() {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), jobs: state.jobs }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `jobs-${toISODate(new Date())}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${plural(state.jobs.length, 'job')}`);
}

async function importJobs(file) {
  try {
    const jobs = cleanJobs(JSON.parse(await file.text()));
    if (!jobs.length) throw new Error('the file has no jobs in it');
    if (!confirm(`Replace your ${plural(state.jobs.length, 'job')} with the ${plural(jobs.length, 'job')} in “${file.name}”?`)) return;
    state.jobs = jobs;
    render();
    const result = await persist();
    if (result === 'ok') toast(`Imported ${plural(jobs.length, 'job')}`);
    else if (result === 'error') toast('The import is showing here but has not been saved yet. See the message at the top.', true);
  } catch (error) {
    toast(`Couldn't import that file: ${error instanceof SyntaxError ? 'it is not valid JSON' : error.message}`, true);
  }
}

function clearSamples() {
  const count = state.jobs.filter(j => j.sample).length;
  if (!count || !confirm(`Remove the ${plural(count, 'sample job')} you haven't changed? Jobs you added or edited stay.`)) return;
  state.jobs = state.jobs.filter(j => !j.sample);
  render();
  persist();
  toast(`Removed ${plural(count, 'sample job')}`);
}

/* ---------- Events ---------- */

$('#views').addEventListener('click', e => { const id = e.target.closest('[data-view]')?.dataset.view; if (id) setView(id); });
window.addEventListener('hashchange', () => setView(location.hash.slice(1)));
$('#chips').addEventListener('click', e => {
  const chip = e.target.closest('[data-chip]')?.dataset.chip;
  const owner = e.target.closest('[data-owner]')?.dataset.owner;
  if (chip) state.chip = state.chip === chip ? '' : chip;
  if (owner !== undefined) state.owner = state.owner === owner ? '' : owner;
  render();
});
$('#search').addEventListener('input', e => { state.search = e.target.value; render(); });
$('#new-job').addEventListener('click', () => openDrawer(null));

form.addEventListener('submit', saveDraft);
form.addEventListener('input', e => {
  if (e.target.id !== 'checklist-new' && e.target.id !== 'update-new') state.dirty = true;
  if (e.target.name === 'title' && e.target.value.trim()) $('#title-error').hidden = true;
});
$('#drawer-close').addEventListener('click', () => closeDrawer());
$('#cancel-btn').addEventListener('click', () => closeDrawer());
$('#scrim').addEventListener('click', () => closeDrawer());
$('#delete-btn').addEventListener('click', deleteJob);
$('#checklist-add').addEventListener('click', addChecklistItem);
$('#checklist-new').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem(); } });
$('#update-add').addEventListener('click', addUpdate);
$('#update-new').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addUpdate(); } });
$('#checklist').addEventListener('change', e => {
  const item = state.draft.checklist.find(i => i.id === e.target.dataset.check);
  if (!item) return;
  item.done = e.target.checked; state.dirty = true;
  renderChecklist();
});
$('#checklist').addEventListener('click', e => {
  const id = e.target.closest('[data-remove-item]')?.dataset.removeItem;
  if (!id) return;
  state.draft.checklist = state.draft.checklist.filter(i => i.id !== id); state.dirty = true;
  renderChecklist();
});
$('#updates').addEventListener('click', e => {
  const id = e.target.closest('[data-remove-update]')?.dataset.removeUpdate;
  if (!id) return;
  state.draft.updates = state.draft.updates.filter(u => u.id !== id); state.dirty = true;
  renderUpdates();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#drawer').hidden) closeDrawer();
  document.querySelector('.more[open]')?.removeAttribute('open');
});
const more = document.querySelector('.more');
document.addEventListener('click', e => { if (!more.contains(e.target)) more.removeAttribute('open'); });
$('#export-btn').addEventListener('click', () => { more.removeAttribute('open'); exportJobs(); });
$('#import-btn').addEventListener('click', () => { more.removeAttribute('open'); $('#import-file').click(); });
$('#import-file').addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) importJobs(file); });
$('#clear-sample-btn').addEventListener('click', () => { more.removeAttribute('open'); clearSamples(); });
window.addEventListener('beforeunload', e => { if (state.unsaved || state.dirty) { e.preventDefault(); e.returnValue = ''; } });
// Keep "due soon" and "gone quiet" right if the page is left open overnight.
setInterval(() => { if ($('#drawer').hidden) render(); }, 10 * 60 * 1000);

start();
