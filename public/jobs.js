// Job logic with no page code, shared by the browser app, the server and the tests.
// Statuses, priorities and the attention thresholds come from public/config.json through
// configure(); the defaults below are used until then (and by the tests).

// Each status belongs to one group, which drives the logic:
//   active  = being worked on       waiting = waiting on someone else
//   paused  = on hold, never "gone quiet"   done = finished, never flagged
export const DEFAULT_STATUSES = [
  { id: 'todo', label: 'To do', group: 'active' },
  { id: 'in-progress', label: 'In progress', group: 'active' },
  { id: 'waiting', label: 'Waiting on client', group: 'waiting' },
  { id: 'on-hold', label: 'On hold', group: 'paused' },
  { id: 'done', label: 'Done', group: 'done' },
];
export const DEFAULT_PRIORITIES = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];
const GROUPS = ['active', 'waiting', 'paused', 'done'];

export let STATUSES = DEFAULT_STATUSES;
export let PRIORITIES = DEFAULT_PRIORITIES.map((p, rank) => ({ ...p, rank }));
export let DUE_SOON_DAYS = 7;
export let QUIET_DAYS = 14;

// Applies the "jobs" section of config.json. Anything missing or invalid keeps its default.
export function configure(settings = {}) {
  const seen = new Set();
  const statuses = Array.isArray(settings.statuses)
    ? settings.statuses.filter(s => s && typeof s.id === 'string' && s.id && typeof s.label === 'string' && !seen.has(s.id) && seen.add(s.id))
      .map(s => {
        if (!GROUPS.includes(s.group)) console.warn(`config.json: status "${s.id}" has group "${s.group}"; use one of ${GROUPS.join(', ')}. Treating it as active.`);
        return { id: s.id, label: s.label, group: GROUPS.includes(s.group) ? s.group : 'active' };
      })
    : [];
  STATUSES = statuses.length ? statuses : DEFAULT_STATUSES;
  const priorities = Array.isArray(settings.priorities)
    ? settings.priorities.filter(p => p && typeof p.id === 'string' && p.id && typeof p.label === 'string').map(p => ({ id: p.id, label: p.label }))
    : [];
  PRIORITIES = (priorities.length ? priorities : DEFAULT_PRIORITIES).map((p, rank) => ({ ...p, rank }));
  DUE_SOON_DAYS = Number.isInteger(settings.dueSoonDays) && settings.dueSoonDays >= 0 ? settings.dueSoonDays : 7;
  QUIET_DAYS = Number.isInteger(settings.quietDays) && settings.quietDays > 0 ? settings.quietDays : 14;
}

export const statusGroup = id => STATUSES.find(s => s.id === id)?.group || 'active';
export const isDone = job => statusGroup(job.status) === 'done';
export const firstStatus = (group = 'active') => (STATUSES.find(s => s.group === group) || STATUSES[0]).id;

const DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const statusLabel = id => STATUSES.find(s => s.id === id)?.label || id;
export const priorityLabel = id => PRIORITIES.find(p => p.id === id)?.label || id;

// A YYYY-MM-DD string as a local midnight, or null.
export function parseDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

const midnight = now => new Date(now.getFullYear(), now.getMonth(), now.getDate());

// Whole days from today to the date: 0 today, negative in the past, null with no date.
export function daysUntil(value, now = new Date()) {
  const date = parseDate(value);
  if (!date) return null;
  return Math.round((date - midnight(now)) / DAY);
}

export function toISODate(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(now, days) {
  const date = midnight(now);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

// DD/MM/YYYY, or an empty string with no date.
export function formatDate(value) {
  const date = parseDate(value);
  if (!date) return '';
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
}

export function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  return `${formatDate(toISODate(date))} ${time}`;
}

// "today", "in 3 days", "2 days ago"
export function relativeDays(value, now = new Date()) {
  const days = daysUntil(value, now);
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function progress(job) {
  const items = Array.isArray(job.checklist) ? job.checklist : [];
  if (!items.length) return isDone(job) ? 100 : 0;
  return Math.round((items.filter(item => item.done).length / items.length) * 100);
}

// Calendar days since the job last changed: 0 today, 1 yesterday.
export function daysSinceUpdate(job, now = new Date()) {
  const updated = new Date(job.updatedAt);
  if (Number.isNaN(updated.getTime())) return null;
  return -daysUntil(toISODate(updated), now);
}

// What needs attention on a job. Done jobs need none.
export function flags(job, now = new Date()) {
  if (isDone(job)) return [];
  const out = [];
  const due = daysUntil(job.dueDate, now);
  if (due !== null && due < 0) out.push('overdue');
  else if (due !== null && due <= DUE_SOON_DAYS) out.push('due-soon');
  const next = daysUntil(job.nextStepDate, now);
  if (next !== null && next < 0) out.push('next-overdue');
  const quiet = daysSinceUpdate(job, now);
  if (quiet !== null && quiet >= QUIET_DAYS && statusGroup(job.status) !== 'paused') out.push('quiet');
  return out;
}

export const FLAG_LABELS = {
  'overdue': 'Overdue',
  'due-soon': 'Due soon',
  'next-overdue': 'Next step late',
  'quiet': 'Gone quiet',
};

export function summary(jobs, now = new Date()) {
  const active = jobs.filter(job => !isDone(job));
  const count = flag => active.filter(job => flags(job, now).includes(flag)).length;
  return {
    active: active.length, overdue: count('overdue'), dueSoon: count('due-soon'), quiet: count('quiet'),
    nextLate: count('next-overdue'), waiting: active.filter(job => statusGroup(job.status) === 'waiting').length,
  };
}

// filters: { text, client, owner, status, showDone, attention }
export function filterJobs(jobs, filters = {}, now = new Date()) {
  const text = (filters.text || '').trim().toLowerCase();
  return jobs.filter(job => {
    if (filters.status) { if (job.status !== filters.status) return false; }
    else if (!filters.showDone && isDone(job)) return false;
    if (filters.client && job.client !== filters.client) return false;
    if (filters.owner && job.owner !== filters.owner) return false;
    if (filters.attention && !flags(job, now).includes(filters.attention)) return false;
    if (text) {
      const haystack = [job.title, job.client, job.owner, job.notes, job.nextStep,
        ...(job.checklist || []).map(item => item.text), ...(job.updates || []).map(u => u.text)]
        .filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

const byText = (a, b) => (a || '').localeCompare(b || '', 'en-AU', { sensitivity: 'base' });
// Jobs with no date go last whichever way the list is sorted.
const byDate = (a, b) => (a ? (b ? a.localeCompare(b) : -1) : (b ? 1 : 0));
const rank = id => PRIORITIES.find(p => p.id === id)?.rank ?? 9;
const statusRank = id => { const i = STATUSES.findIndex(s => s.id === id); return i === -1 ? 9 : i; };

export const SORTS = {
  title: (a, b) => byText(a.title, b.title),
  client: (a, b) => byText(a.client, b.client) || byText(a.title, b.title),
  owner: (a, b) => byText(a.owner, b.owner) || byText(a.title, b.title),
  status: (a, b) => statusRank(a.status) - statusRank(b.status),
  priority: (a, b) => rank(a.priority) - rank(b.priority) || byDate(a.dueDate, b.dueDate),
  dueDate: (a, b) => byDate(a.dueDate, b.dueDate) || rank(a.priority) - rank(b.priority),
  nextStepDate: (a, b) => byDate(a.nextStepDate, b.nextStepDate),
  progress: (a, b) => progress(a) - progress(b),
  updatedAt: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
};

export function sortJobs(jobs, key = 'dueDate', direction = 'asc') {
  const compare = SORTS[key] || SORTS.dueDate;
  const sorted = [...jobs].sort(compare);
  if (direction !== 'desc') return sorted;
  // Reverse the order but keep undated jobs at the end.
  const dated = key === 'dueDate' || key === 'nextStepDate';
  if (!dated) return sorted.reverse();
  const field = key;
  return [...sorted.filter(j => j[field]).reverse(), ...sorted.filter(j => !j[field])];
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() || `job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function blankJob(now = new Date()) {
  const stamp = now.toISOString();
  return {
    id: newId(), title: '', client: '', owner: '', status: firstStatus(), priority: PRIORITIES[Math.floor(PRIORITIES.length / 2)]?.id || '',
    startDate: toISODate(now), dueDate: '', nextStep: '', nextStepDate: '', notes: '',
    checklist: [], updates: [], createdAt: stamp, updatedAt: stamp,
  };
}

const str = (value, max = 2000) => (typeof value === 'string' ? value.slice(0, max) : '');
const date = value => (parseDate(value) ? value : '');
const stamp = (value, fallback) => (typeof value === 'string' && !Number.isNaN(new Date(value).getTime()) ? value : fallback);

// One job cleaned up to the known shape, or null when it has no id or title.
export function cleanJob(raw, now = new Date()) {
  if (!raw || typeof raw !== 'object') return null;
  const title = str(raw.title, 200).trim();
  const id = str(raw.id, 100).trim();
  if (!title || !id) return null;
  const nowISO = now.toISOString();
  return {
    id, title,
    client: str(raw.client, 200).trim(),
    owner: str(raw.owner, 200).trim(),
    // An unknown status or priority is kept as-is, so changing config.json never rewrites saved jobs.
    status: str(raw.status, 100) || firstStatus(),
    priority: str(raw.priority, 100) || PRIORITIES[Math.floor(PRIORITIES.length / 2)]?.id || '',
    startDate: date(raw.startDate), dueDate: date(raw.dueDate),
    nextStep: str(raw.nextStep, 500).trim(), nextStepDate: date(raw.nextStepDate),
    notes: str(raw.notes, 10000),
    checklist: (Array.isArray(raw.checklist) ? raw.checklist : [])
      .map(item => ({ id: str(item?.id, 100) || newId(), text: str(item?.text, 500).trim(), done: Boolean(item?.done) }))
      .filter(item => item.text),
    updates: (Array.isArray(raw.updates) ? raw.updates : [])
      .map(u => ({ id: str(u?.id, 100) || newId(), text: str(u?.text, 2000).trim(), at: stamp(u?.at, nowISO) }))
      .filter(u => u.text),
    createdAt: stamp(raw.createdAt, nowISO),
    updatedAt: stamp(raw.updatedAt, nowISO),
    ...(raw.sample ? { sample: true } : {}),
  };
}

// A list of jobs from saved or imported data: either an array or { jobs: [...] }.
// Throws when the data is not a job list at all; drops single jobs that are unusable.
export function cleanJobs(data, now = new Date()) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.jobs) ? data.jobs : null;
  if (!list) throw new Error('This is not a job list.');
  const seen = new Set();
  return list.map(job => cleanJob(job, now)).filter(job => job && !seen.has(job.id) && seen.add(job.id));
}

// Example jobs dated around today so every flag shows up in a demo.
export function sampleJobs(now = new Date()) {
  const ago = days => new Date(now.getTime() - days * DAY).toISOString();
  // Sample statuses and priorities follow whatever config.json defines.
  const ofGroup = group => STATUSES.filter(s => s.group === group);
  const st = {
    todo: firstStatus('active'), 'in-progress': (ofGroup('active')[1] || ofGroup('active')[0] || STATUSES[0]).id,
    waiting: firstStatus('waiting'), 'on-hold': firstStatus('paused'), done: firstStatus('done'),
  };
  const pr = { high: PRIORITIES[0]?.id || '', medium: PRIORITIES[Math.floor(PRIORITIES.length / 2)]?.id || '', low: PRIORITIES[PRIORITIES.length - 1]?.id || '' };
  // A sample whose kind of status this config doesn't have (for example no "done" group) is left
  // out, so it can't turn up as an overdue active job instead.
  const has = { waiting: ofGroup('waiting').length, 'on-hold': ofGroup('paused').length, done: ofGroup('done').length };
  const job = ({ status, priority, ...fields }) => (status in has && !has[status]) ? null
    : { ...blankJob(now), sample: true, status: st[status], priority: pr[priority], ...fields };
  const items = (...list) => list.map(([text, done]) => ({ id: newId(), text, done }));
  return [
    job({
      title: 'Website rebuild', client: 'Harbourside Dental', owner: 'Alex', status: 'in-progress', priority: 'high',
      startDate: addDays(now, -30), dueDate: addDays(now, 5), nextStep: 'Send homepage draft for sign-off', nextStepDate: addDays(now, 1),
      notes: 'New booking page must connect to their practice software.',
      checklist: items(['Sitemap agreed', true], ['Homepage design', true], ['Booking page', false], ['Content migration', false], ['Launch', false]),
      updates: [{ id: newId(), text: 'Homepage design approved on the call.', at: ago(2) }],
      createdAt: ago(30), updatedAt: ago(2),
    }),
    job({
      title: 'AI enquiry assistant', client: 'Coastline Plumbing', owner: 'Sam', status: 'in-progress', priority: 'high',
      startDate: addDays(now, -21), dueDate: addDays(now, -3), nextStep: 'Test replies with real enquiry examples', nextStepDate: addDays(now, -1),
      checklist: items(['Collect example enquiries', true], ['Draft reply rules', true], ['Connect inbox', false], ['Staff training', false]),
      updates: [{ id: newId(), text: 'Inbox access granted by the office manager.', at: ago(4) }],
      createdAt: ago(21), updatedAt: ago(4),
    }),
    job({
      title: 'Quarterly reporting dashboard', client: 'Greenleaf Accounting', owner: 'Jordan', status: 'waiting', priority: 'medium',
      startDate: addDays(now, -40), dueDate: addDays(now, 20), nextStep: 'Chase Xero access', nextStepDate: addDays(now, -5),
      checklist: items(['Scope agreed', true], ['Xero access', false], ['Build charts', false]),
      updates: [{ id: newId(), text: 'Asked for Xero access by email.', at: ago(18) }],
      createdAt: ago(40), updatedAt: ago(18),
    }),
    job({
      title: 'Staff AI workshop', client: 'Bayview Real Estate', owner: 'Alex', status: 'todo', priority: 'medium',
      startDate: addDays(now, 3), dueDate: addDays(now, 14), nextStep: 'Confirm room and attendee list', nextStepDate: addDays(now, 3),
      checklist: items(['Agenda', false], ['Workbook', false], ['Room booked', false]),
      createdAt: ago(1), updatedAt: ago(1),
    }),
    job({
      title: 'Invoice automation', client: 'Summit Electrical', owner: 'Sam', status: 'on-hold', priority: 'low',
      startDate: addDays(now, -60), dueDate: '', nextStep: 'Pick back up after their EOFY', notes: 'Paused at the client\'s request.',
      checklist: items(['Map current process', true], ['Choose tool', false]),
      createdAt: ago(60), updatedAt: ago(25),
    }),
    job({
      title: 'Social media content plan', client: 'Harbourside Dental', owner: 'Jordan', status: 'done', priority: 'low',
      startDate: addDays(now, -50), dueDate: addDays(now, -10),
      checklist: items(['Content pillars', true], ['Four-week calendar', true]),
      updates: [{ id: newId(), text: 'Plan delivered and approved.', at: ago(10) }],
      createdAt: ago(50), updatedAt: ago(10),
    }),
  ].filter(Boolean);
}
