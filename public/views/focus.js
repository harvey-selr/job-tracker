// Focus: one calm list, ordered by what needs attention first.
import { isDone, daysUntil } from '../jobs.js';
import { esc, attention, lane, whenTag, avatar, ring, css, latestUpdate, lastTouched } from '../ui.js';

css('focus', `
.focus-group { margin-bottom: 34px; }
.focus-rows { display: flex; flex-direction: column; gap: 8px; }
.focus-row {
  display: grid; grid-template-columns: minmax(200px, 1.1fr) minmax(220px, 1.6fr) auto; gap: 24px; align-items: center;
  width: 100%; text-align: left; border: 0; cursor: pointer; padding: 18px 22px 18px 26px;
  background: var(--card); border-radius: var(--r-card); box-shadow: inset 0 0 0 1px var(--line);
  transition: box-shadow 300ms var(--ease);
}
.focus-row:hover { box-shadow: inset 0 0 0 1px var(--accent); }
.focus-row .job { display: flex; gap: 12px; align-items: baseline; min-width: 0; }
.focus-row .job .dot { transform: translateY(-2px); }
.focus-row h3 { font-size: 20px; line-height: 1.25; }
.focus-row .client { color: var(--muted); font-size: 14px; }
.focus-row .next { min-width: 0; }
.focus-row .next-step { font-size: 16px; }
.focus-row .next-step.none { color: var(--muted); font-weight: inherit; }
.focus-row .sub { font-size: 13px; color: var(--muted); letter-spacing: -0.025em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.focus-row .side { display: flex; align-items: center; gap: 14px; }
.focus-row .due { text-align: right; min-width: 64px; }
.focus-row .due b { display: block; font-size: 17px; font-weight: var(--w-heading); }
.focus-row .due b.late { color: var(--danger); }
.focus-row .due span { font-size: 12px; color: var(--muted); }
.focus-row.quietened { background: transparent; }
.focus-row.quietened h3, .focus-row.quietened .next-step { color: var(--muted); }
.focus-done { margin-top: 10px; }
@media (max-width: 810px) {
  .focus-row { grid-template-columns: 1fr auto; gap: 10px 14px; padding: 16px 18px; }
  .focus-row .job { grid-column: 1 / -1; }
  .focus-row h3 { font-size: 18px; }
}
`);

function dueBlock(job, now) {
  if (isDone(job)) return '<div class="due"><b>Done</b><span>finished</span></div>';
  const days = daysUntil(job.dueDate, now);
  if (days === null) return '<div class="due"><b class="muted">–</b><span>no date</span></div>';
  if (days < 0) return `<div class="due"><b class="late">${-days}d</b><span>overdue</span></div>`;
  if (days === 0) return '<div class="due"><b>Today</b><span>due</span></div>';
  return `<div class="due"><b>${days}d</b><span>to go</span></div>`;
}

function row(job, now, quiet = false) {
  const latest = latestUpdate(job);
  const sub = latest ? `${esc(latest.text)} · ${lastTouched({ updatedAt: latest.at }, now)}` : `Changed ${lastTouched(job, now)}`;
  return `<button type="button" class="focus-row${quiet ? ' quietened' : ''}" data-open="${esc(job.id)}">
    <div class="job"><span class="dot ${attention(job, now)}"></span><div><h3>${esc(job.title)}</h3><div class="client">${esc(job.client)}</div></div></div>
    <div class="next">
      <div class="next-step${job.nextStep ? '' : ' none'}">${job.nextStep ? esc(job.nextStep) : 'No next step'} ${whenTag(job.nextStepDate, now, 'Next step by', job)}</div>
      <div class="sub">${sub}</div>
    </div>
    <div class="side">${avatar(job.owner)}${ring(job)}${dueBlock(job, now)}</div>
  </button>`;
}

export default {
  id: 'focus',
  label: 'Focus',
  render(root, app) {
    const now = app.now;
    const jobs = app.jobs;
    const open = jobs.filter(j => !isDone(j));
    const byUrgency = (a, b) => (daysUntil(a.nextStepDate, now) ?? 999) - (daysUntil(b.nextStepDate, now) ?? 999) || (daysUntil(a.dueDate, now) ?? 999) - (daysUntil(b.dueDate, now) ?? 999);
    const inLane = name => open.filter(j => lane(j, now) === name);
    const groups = [
      { title: 'Needs you', jobs: inLane('late') },
      { title: 'Coming up', jobs: inLane('soon') },
      { title: 'Later', jobs: inLane('later') },
      { title: 'Waiting', jobs: inLane('waiting'), quiet: true },
      { title: 'Paused', jobs: inLane('paused'), quiet: true },
    ].filter(g => g.jobs.length);

    const done = app.doneCount;
    const doneJobs = jobs.filter(isDone);
    root.innerHTML = (groups.length ? groups.map(g => `<section class="focus-group">
        <div class="section-title"><h2>${g.title}</h2><span>${g.jobs.length}</span></div>
        <div class="focus-rows">${g.jobs.sort(byUrgency).map(j => row(j, now, g.quiet)).join('')}</div>
      </section>`).join('') : `<p class="empty">${app.filtered ? 'Nothing matches.' : 'Nothing open.'}</p>`)
      + (app.showDone && doneJobs.length ? `<section class="focus-group"><div class="section-title"><h2>Done</h2><span>${doneJobs.length}</span></div>
          <div class="focus-rows">${doneJobs.map(j => row(j, now, true)).join('')}</div></section>` : '')
      + (done ? `<div class="focus-done"><button type="button" class="text-btn" data-toggle-done>${app.showDone ? 'Hide done' : `Show ${done} done`}</button></div>` : '');

    root.onclick = e => {
      if (e.target.closest('[data-toggle-done]')) return app.setShowDone(!app.showDone);
      const id = e.target.closest('[data-open]')?.dataset.open;
      if (id) app.openJob(id);
    };
  },
};
