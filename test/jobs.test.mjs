import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, blankJob, cleanJobs, daysUntil, filterJobs, flags, formatDate, parseDate, progress,
  relativeDays, sampleJobs, sortJobs, summary,
} from '../public/jobs.js';

// A fixed "now": Tuesday 8 December 2026, 10am local time.
const NOW = new Date(2026, 11, 8, 10, 0, 0);
const DAY = 86400000;
const job = fields => ({ ...blankJob(NOW), title: 'Test job', ...fields });

test('formatDate writes DD/MM/YYYY and ignores bad dates', () => {
  assert.equal(formatDate('2026-12-08'), '08/12/2026');
  assert.equal(formatDate('2027-01-31'), '31/01/2027');
  assert.equal(formatDate(''), '');
  assert.equal(formatDate('2026-02-30'), '');
  assert.equal(formatDate('08/12/2026'), '');
  assert.equal(parseDate('2028-02-29')?.getDate(), 29); // leap year
});

test('daysUntil counts whole calendar days whatever the time of day', () => {
  assert.equal(daysUntil('2026-12-08', NOW), 0);
  assert.equal(daysUntil('2026-12-09', NOW), 1);
  assert.equal(daysUntil('2026-12-07', NOW), -1);
  assert.equal(daysUntil('2027-01-01', NOW), 24);
  assert.equal(daysUntil('2026-12-09', new Date(2026, 11, 8, 23, 59)), 1);
  assert.equal(daysUntil('', NOW), null);
  assert.equal(relativeDays('2026-12-11', NOW), 'in 3 days');
  assert.equal(relativeDays('2026-12-06', NOW), '2 days ago');
});

test('progress comes from the checklist', () => {
  assert.equal(progress(job({ checklist: [] })), 0);
  assert.equal(progress(job({ status: 'done', checklist: [] })), 100);
  const items = [{ text: 'a', done: true }, { text: 'b', done: false }, { text: 'c', done: false }];
  assert.equal(progress(job({ checklist: items })), 33);
  assert.equal(progress(job({ checklist: items.map(i => ({ ...i, done: true })) })), 100);
});

test('flags: overdue, due soon, next step overdue and gone quiet', () => {
  assert.deepEqual(flags(job({ dueDate: addDays(NOW, -1) }), NOW), ['overdue']);
  assert.deepEqual(flags(job({ dueDate: addDays(NOW, 0) }), NOW), ['due-soon']);
  assert.deepEqual(flags(job({ dueDate: addDays(NOW, 7) }), NOW), ['due-soon']);
  assert.deepEqual(flags(job({ dueDate: addDays(NOW, 8) }), NOW), []);
  assert.deepEqual(flags(job({ nextStepDate: addDays(NOW, -2) }), NOW), ['next-overdue']);
  assert.deepEqual(flags(job({ nextStepDate: addDays(NOW, 0) }), NOW), []);
  const old = new Date(NOW.getTime() - 14 * DAY).toISOString();
  const recent = new Date(NOW.getTime() - 13 * DAY).toISOString();
  assert.deepEqual(flags(job({ updatedAt: old }), NOW), ['quiet']);
  assert.deepEqual(flags(job({ updatedAt: recent }), NOW), []);
});

test('done jobs and on-hold jobs are not nagged about', () => {
  const old = new Date(NOW.getTime() - 30 * DAY).toISOString();
  assert.deepEqual(flags(job({ status: 'done', dueDate: addDays(NOW, -5), updatedAt: old }), NOW), []);
  assert.deepEqual(flags(job({ status: 'on-hold', updatedAt: old }), NOW), []);
  assert.deepEqual(flags(job({ status: 'on-hold', dueDate: addDays(NOW, -1) }), NOW), ['overdue']);
});

test('summary counts only active jobs', () => {
  const s = summary(sampleJobs(NOW), NOW);
  assert.deepEqual(s, { active: 5, overdue: 1, dueSoon: 1, quiet: 1, nextLate: 2, waiting: 1 });
});

test('filterJobs hides done unless asked, and filters by text, client, owner, status and flag', () => {
  const jobs = sampleJobs(NOW);
  assert.equal(filterJobs(jobs, {}, NOW).length, 5);
  assert.equal(filterJobs(jobs, { showDone: true }, NOW).length, 6);
  assert.equal(filterJobs(jobs, { status: 'done' }, NOW).length, 1);
  assert.equal(filterJobs(jobs, { client: 'Harbourside Dental', showDone: true }, NOW).length, 2);
  assert.equal(filterJobs(jobs, { owner: 'Sam' }, NOW).length, 2);
  assert.deepEqual(filterJobs(jobs, { text: 'XERO' }, NOW).map(j => j.title), ['Quarterly reporting dashboard']);
  assert.deepEqual(filterJobs(jobs, { text: 'booking page' }, NOW).map(j => j.title), ['Website rebuild']);
  assert.deepEqual(filterJobs(jobs, { attention: 'overdue' }, NOW).map(j => j.title), ['AI enquiry assistant']);
  assert.deepEqual(filterJobs(jobs, { attention: 'quiet' }, NOW).map(j => j.title), ['Quarterly reporting dashboard']);
});

test('sortJobs sorts by due date with undated jobs last both ways', () => {
  const jobs = [job({ title: 'none' }), job({ title: 'late', dueDate: '2026-12-20' }), job({ title: 'early', dueDate: '2026-12-10' })];
  assert.deepEqual(sortJobs(jobs, 'dueDate').map(j => j.title), ['early', 'late', 'none']);
  assert.deepEqual(sortJobs(jobs, 'dueDate', 'desc').map(j => j.title), ['late', 'early', 'none']);
  assert.deepEqual(sortJobs(jobs, 'title').map(j => j.title), ['early', 'late', 'none']);
  const prio = [job({ title: 'l', priority: 'low' }), job({ title: 'h', priority: 'high' }), job({ title: 'm', priority: 'medium' })];
  assert.deepEqual(sortJobs(prio, 'priority').map(j => j.title), ['h', 'm', 'l']);
  assert.equal(jobs[0].title, 'none', 'the original list is not changed');
});

test('cleanJobs accepts an array or { jobs }, drops unusable jobs and fixes bad fields', () => {
  const raw = [
    { id: 'a', title: '  Keep me  ', status: 'nonsense', priority: 'urgent', dueDate: '31/12/2026', checklist: [{ text: '' }, { text: 'x', done: 1 }], extra: 'dropped' },
    { id: 'a', title: 'Duplicate id' },
    { id: 'b', title: '' },
    { title: 'No id' },
    'not a job',
  ];
  const jobs = cleanJobs({ jobs: raw }, NOW);
  assert.equal(jobs.length, 1);
  const [j] = jobs;
  assert.equal(j.title, 'Keep me');
  assert.equal(j.status, 'nonsense', 'unknown statuses are kept so a config change never rewrites jobs');
  assert.equal(j.priority, 'urgent');
  assert.equal(j.dueDate, '');
  assert.equal(j.checklist.length, 1);
  assert.equal(j.checklist[0].done, true);
  assert.equal('extra' in j, false);
  assert.equal(cleanJobs(raw, NOW).length, 1);
  assert.throws(() => cleanJobs({ nope: true }), /not a job list/);
  assert.throws(() => cleanJobs(null), /not a job list/);
});

test('sample jobs survive cleaning unchanged', () => {
  const samples = sampleJobs(NOW);
  assert.deepEqual(cleanJobs(samples, NOW), samples);
  assert.ok(samples.every(j => j.sample));
});

test('configure() swaps statuses, priorities and thresholds, and falls back on bad input', async () => {
  const { configure, STATUSES: before } = await import('../public/jobs.js');
  const mod = await import('../public/jobs.js');
  configure({
    statuses: [
      { id: 'quoted', label: 'Quoted', group: 'waiting' },
      { id: 'doing', label: 'Doing', group: 'active' },
      { id: 'parked', label: 'Parked', group: 'paused' },
      { id: 'invoiced', label: 'Invoiced', group: 'done' },
      { id: '', label: 'no id is dropped' },
      { id: 'odd', label: 'Odd group', group: 'banana' },
    ],
    priorities: [{ id: 'p1', label: 'P1' }, { id: 'p2', label: 'P2' }],
    dueSoonDays: 3, quietDays: 30,
  });
  assert.deepEqual(mod.STATUSES.map(s => s.id), ['quoted', 'doing', 'parked', 'invoiced', 'odd']);
  assert.equal(mod.statusGroup('odd'), 'active', 'an unknown group counts as active');
  assert.equal(mod.isDone({ status: 'invoiced' }), true);
  assert.equal(mod.firstStatus(), 'doing', 'new jobs start in the first active status');
  assert.deepEqual(flags(job({ status: 'parked', updatedAt: new Date(NOW.getTime() - 40 * DAY).toISOString() }), NOW), [], 'paused never goes quiet');
  assert.deepEqual(flags(job({ status: 'doing', dueDate: addDays(NOW, 5) }), NOW), [], 'due-soon window is now 3 days');
  assert.deepEqual(flags(job({ status: 'doing', dueDate: addDays(NOW, 3) }), NOW), ['due-soon']);
  const samples = sampleJobs(NOW);
  assert.ok(samples.every(j => mod.STATUSES.some(s => s.id === j.status)), 'sample jobs use the configured statuses');
  assert.ok(samples.every(j => ['p1', 'p2'].includes(j.priority)));
  configure({ statuses: 'nonsense', dueSoonDays: -1 });
  assert.deepEqual(mod.STATUSES, mod.DEFAULT_STATUSES);
  assert.equal(mod.DUE_SOON_DAYS, 7);
  configure();
  assert.ok(before.length);
});

test('lanes: each open job is counted once, so the headline adds up', async () => {
  const { lane } = await import('../public/ui.js');
  const counts = {};
  for (const j of sampleJobs(NOW)) counts[lane(j, NOW)] = (counts[lane(j, NOW)] || 0) + 1;
  // Late: the overdue build and the waiting job whose next step is late. Paused and done stay put.
  assert.deepEqual(counts, { late: 2, soon: 2, paused: 1, done: 1 });
  assert.equal(lane({ status: 'on-hold', dueDate: addDays(NOW, -5) }, NOW), 'paused', 'a late paused job stays paused');
  assert.equal(lane({ status: 'waiting', dueDate: addDays(NOW, 30) }, NOW), 'waiting');
  assert.equal(lane({ status: 'todo', dueDate: addDays(NOW, 30) }, NOW), 'later');
});

test('done jobs never show a date as late', async () => {
  const { whenTag } = await import('../public/ui.js');
  const due = addDays(NOW, -10);
  assert.match(whenTag(due, NOW, 'Due'), /class="when late"/);
  assert.doesNotMatch(whenTag(due, NOW, 'Due', { status: 'done' }), /late/);
});

test('configure drops duplicate statuses, and samples skip groups the config lacks', async () => {
  const mod = await import('../public/jobs.js');
  const warn = console.warn; console.warn = () => {};
  mod.configure({ statuses: [{ id: 'a', label: 'A', group: 'active' }, { id: 'a', label: 'Again', group: 'done' }, { id: 'b', label: 'B', group: 'waiting' }] });
  console.warn = warn;
  assert.deepEqual(mod.STATUSES.map(s => s.id), ['a', 'b']);
  const samples = sampleJobs(NOW);
  assert.ok(samples.every(j => ['a', 'b'].includes(j.status)));
  assert.ok(!samples.some(j => j.title === 'Social media content plan'), 'no done group, so no done sample');
  mod.configure();
});
