// List: every job in one sortable table.
import { isDone, statusLabel, sortJobs, progress, formatDate } from '../jobs.js';
import { esc, attention, avatar, whenTag, css, lastTouched } from '../ui.js';

css('list', `
.ls { background: var(--card); border-radius: var(--r-card); box-shadow: inset 0 0 0 1px var(--line); overflow-x: auto; }
.ls table { width: 100%; border-collapse: collapse; }
.ls th, .ls td { padding: 14px 16px; text-align: left; border-bottom: 1px solid var(--line); vertical-align: middle; }
.ls tr:last-child td { border-bottom: 0; }
.ls th { font-size: 13px; color: var(--muted); font-weight: var(--w-body); letter-spacing: -0.025em; white-space: nowrap; }
.ls th:first-child, .ls td:first-child { padding-left: 26px; }
.ls th button { border: 0; background: none; padding: 0; cursor: pointer; color: inherit; }
.ls th button:hover { color: var(--ink); }
.ls th[aria-sort="ascending"] button, .ls th[aria-sort="descending"] button { color: var(--ink); }
.ls th[aria-sort="ascending"] button::after { content: ' ↑'; }
.ls th[aria-sort="descending"] button::after { content: ' ↓'; }
.ls tbody tr { cursor: pointer; transition: background 200ms var(--ease); }
.ls tbody tr:hover { background: var(--fill); }
.ls .job { display: flex; align-items: baseline; gap: 10px; }
.ls .job b { font-weight: var(--w-heading); letter-spacing: var(--track); font-size: 15px; }
.ls .job small { display: block; color: var(--muted); font-size: 13px; }
.ls .next { max-width: 280px; }
.ls .next div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ls .pct { font-size: 13px; color: var(--muted); }
.ls .status { display: inline-block; padding: 3px 10px; border-radius: var(--r-pill); background: var(--fill); box-shadow: inset 0 0 0 1px var(--line); font-size: 13px; white-space: nowrap; }
.ls tr.done td { color: var(--muted); }
.ls-foot { margin-top: 12px; }
`);

const COLUMNS = [
  ['title', 'Job'], ['owner', 'Owner'], ['status', 'Status'], ['nextStepDate', 'Next step'],
  ['dueDate', 'Due'], ['progress', 'Done'], ['updatedAt', 'Last change'],
];

export default {
  id: 'list',
  label: 'List',
  render(root, app) {
    const now = app.now;
    const mem = app.memory('list');
    mem.sort ||= 'dueDate'; mem.dir ||= 'asc';
    const jobs = sortJobs(app.jobs, mem.sort, mem.dir);
    const done = app.doneCount;
    const toggle = done ? `<div class="ls-foot"><button type="button" class="text-btn" data-toggle-done>${app.showDone ? 'Hide done' : `Show ${done} done`}</button></div>` : '';
    // "Last change" sorts newest first, so its arrow reads the other way round.
    const arrow = key => (key === 'updatedAt') === (mem.dir === 'asc') ? 'descending' : 'ascending';

    const head = COLUMNS.map(([key, label]) => `<th aria-sort="${mem.sort === key ? arrow(key) : 'none'}"><button type="button" data-sort="${key}">${label}</button></th>`).join('');
    const rows = jobs.map(job => `<tr data-open="${esc(job.id)}" class="${isDone(job) ? 'done' : ''}">
      <td><div class="job"><span class="dot ${attention(job, now)}"></span><div><b>${esc(job.title)}</b><small>${esc(job.client)}</small></div></div></td>
      <td>${avatar(job.owner)}</td>
      <td><span class="status">${esc(statusLabel(job.status))}</span></td>
      <td class="next"><div>${esc(job.nextStep) || '<span class="muted">–</span>'}</div>${whenTag(job.nextStepDate, now, 'Next step by', job)}</td>
      <td>${job.dueDate ? `${formatDate(job.dueDate)}<br>${whenTag(job.dueDate, now, 'Due', job)}` : '<span class="muted">–</span>'}</td>
      <td class="pct">${job.checklist.length ? `${progress(job)}%` : '–'}</td>
      <td class="pct">${lastTouched(job, now)}</td>
    </tr>`).join('');
    const empty = app.filtered ? 'Nothing matches.' : app.allJobs.length ? 'All done.' : 'No jobs yet.';
    root.innerHTML = (jobs.length ? `<div class="ls"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">${empty}</p>`) + toggle;

    root.onclick = e => {
      if (e.target.closest('[data-toggle-done]')) return app.setShowDone(!app.showDone);
      const sort = e.target.closest('[data-sort]')?.dataset.sort;
      if (sort) { mem.dir = mem.sort === sort && mem.dir === 'asc' ? 'desc' : 'asc'; mem.sort = sort; return app.render(); }
      const id = e.target.closest('[data-open]')?.dataset.open;
      if (id) app.openJob(id);
    };
  },
};
