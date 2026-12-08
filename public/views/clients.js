// Clients: one card per client with their open jobs, what's next and how it's going.
import { isDone, statusLabel, statusGroup, daysUntil } from '../jobs.js';
import { esc, attention, avatar, whenTag, barLine, css, plural, latestUpdate, lastTouched } from '../ui.js';

css('clients', `
.cl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 14px; }
.cl-card { background: var(--card); border-radius: var(--r-card); box-shadow: inset 0 0 0 1px var(--line); padding: 26px 26px 18px; display: flex; flex-direction: column; }
.cl-card.attention { box-shadow: inset 0 0 0 1px var(--danger); }
.cl-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 4px; }
.cl-head h2 { font-size: 25px; line-height: 1.2; letter-spacing: var(--track-heading); }
.cl-stat { font-size: 13px; color: var(--muted); letter-spacing: -0.025em; margin-bottom: 16px; }
.cl-stat b { color: var(--danger); font-weight: var(--w-body); }
.cl-job { display: block; width: 100%; text-align: left; border: 0; background: none; cursor: pointer; padding: 14px 0; border-top: 1px solid var(--line); }
.cl-job:hover h3 { color: var(--accent); }
.cl-job .row1 { display: flex; align-items: baseline; gap: 10px; }
.cl-job h3 { font-size: 16px; letter-spacing: var(--track); flex: 1; transition: color 300ms var(--ease); }
.cl-job .status { font-size: 12px; color: var(--muted); white-space: nowrap; }
.cl-job .next { font-size: 14px; margin: 4px 0 8px 18px; display: flex; gap: 8px; justify-content: space-between; }
.cl-job .next span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-job .row3 { display: flex; align-items: center; gap: 10px; margin-left: 18px; }
.cl-job .row3 .bar-line { flex: 1; }
.cl-job .avatar { width: 22px; height: 22px; font-size: 9px; }
.cl-latest { margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); letter-spacing: -0.025em; }
.cl-latest q { color: var(--ink); quotes: none; }
.cl-add { margin-top: 10px; align-self: flex-start; }
@media (max-width: 810px) { .cl-grid { grid-template-columns: 1fr; } .cl-card { padding: 22px 20px 16px; } }
`);

export default {
  id: 'clients',
  label: 'Clients',
  render(root, app) {
    const now = app.now;
    const open = app.jobs.filter(j => !isDone(j));
    const byClient = new Map();
    for (const job of open) {
      const key = job.client || 'No client';
      if (!byClient.has(key)) byClient.set(key, []);
      byClient.get(key).push(job);
    }
    if (!byClient.size) { root.innerHTML = `<p class="empty">${app.filtered ? 'Nothing matches.' : 'Nothing open.'}</p>`; return; }

    const lateCount = jobs => jobs.filter(j => attention(j, now) === 'late').length;
    const doneFor = client => app.allJobs.filter(j => isDone(j) && (j.client || 'No client') === client).length;
    const clients = [...byClient.entries()].sort((a, b) => lateCount(b[1]) - lateCount(a[1]) || a[0].localeCompare(b[0], 'en-AU'));

    root.innerHTML = `<div class="cl-grid">${clients.map(([client, jobs]) => {
      const late = lateCount(jobs);
      const done = doneFor(client);
      const latest = jobs.map(j => ({ job: j, u: latestUpdate(j) })).filter(x => x.u).sort((a, b) => b.u.at.localeCompare(a.u.at))[0];
      jobs.sort((a, b) => (daysUntil(a.nextStepDate, now) ?? 999) - (daysUntil(b.nextStepDate, now) ?? 999));
      return `<article class="cl-card${late ? ' attention' : ''}">
        <div class="cl-head"><h2>${esc(client)}</h2></div>
        <div class="cl-stat">${plural(jobs.length, 'open job')}${late ? ` · <b>${late} running late</b>` : ''}${done ? ` · ${done} done` : ''}</div>
        ${jobs.map(job => `<button type="button" class="cl-job" data-open="${esc(job.id)}">
          <div class="row1"><span class="dot ${attention(job, now)}"></span><h3>${esc(job.title)}</h3><span class="status">${esc(statusLabel(job.status))}</span></div>
          ${job.nextStep ? `<div class="next"><span>${esc(job.nextStep)}</span>${whenTag(job.nextStepDate, now, 'Next step by', job)}</div>` : ''}
          <div class="row3">${barLine(job)}${whenTag(job.dueDate, now, 'Due', job)}${avatar(job.owner)}</div>
        </button>`).join('')}
        ${latest ? `<div class="cl-latest"><q>${esc(latest.u.text)}</q> · ${lastTouched({ updatedAt: latest.u.at }, now)}</div>` : ''}
        ${client !== 'No client' ? `<button type="button" class="text-btn cl-add" data-add-client="${esc(client)}">+ Job for ${esc(client)}</button>` : ''}
      </article>`;
    }).join('')}</div>`;

    root.onclick = e => {
      const add = e.target.closest('[data-add-client]')?.dataset.addClient;
      if (add) return app.newJob({ client: add });
      const id = e.target.closest('[data-open]')?.dataset.open;
      if (id) app.openJob(id);
    };
  },
};
