// Timeline: each open job as a bar from start to due date, with today marked and the next step
// as a dot on the bar. On phones it becomes a list by week.
import { isDone, statusGroup, daysUntil, parseDate, addDays, progress } from '../jobs.js';
import { esc, attention, avatar, css, when } from '../ui.js';

const PAST = 14;     // days shown before today
const FUTURE = 42;   // days shown after today

css('timeline', `
.tl { background: var(--card); border-radius: var(--r-card); box-shadow: inset 0 0 0 1px var(--line); padding: 10px 24px 24px; overflow-x: auto; }
.tl-grid { position: relative; min-width: 860px; }
.tl-scale, .tl-row { display: grid; grid-template-columns: 240px 1fr; align-items: center; }
.tl-scale { height: 44px; position: sticky; top: 0; }
.tl-weeks { position: relative; height: 100%; }
.tl-week { position: absolute; top: 14px; font-size: 13px; color: var(--muted); letter-spacing: -0.025em; transform: translateX(-50%); white-space: nowrap; }
.tl-row { min-height: 64px; border-top: 1px solid var(--line); cursor: pointer; }
.tl-row:hover .tl-name h3 { color: var(--accent); }
.tl-name { display: flex; gap: 10px; align-items: baseline; padding-right: 16px; min-width: 0; }
.tl-name h3 { font-size: 16px; letter-spacing: var(--track); line-height: 1.3; transition: color 300ms var(--ease); }
.tl-name .client { font-size: 13px; color: var(--muted); }
.tl-track { position: relative; height: 64px; }
.tl-bar { position: absolute; top: 22px; height: 20px; border-radius: 20px; background: var(--accent-tint); overflow: hidden; }
.tl-bar span { display: block; height: 100%; background: var(--accent); border-radius: 20px; }
.tl-bar.open-ended { border-top-right-radius: 0; border-bottom-right-radius: 0; opacity: .7; }
.tl-bar.quiet { background: var(--line); }
.tl-bar.quiet span { background: var(--muted); opacity: .5; }
.tl-end { position: absolute; top: 24px; width: 3px; height: 16px; border-radius: 2px; background: var(--ink); }
.tl-end.late { background: var(--danger); }
.tl-next { position: absolute; top: 25px; width: 14px; height: 14px; border-radius: 50%; background: var(--card); box-shadow: inset 0 0 0 3px var(--ink); transform: translateX(-50%); }
.tl-next.late { box-shadow: inset 0 0 0 3px var(--danger); }
.tl-next-label { position: absolute; top: 46px; font-size: 12px; color: var(--muted); white-space: nowrap; transform: translateX(-50%); letter-spacing: -0.015em; }
.tl-next-label.late { color: var(--danger); }
.tl-today { position: absolute; top: 34px; bottom: 0; width: 2px; background: var(--accent); z-index: 2; pointer-events: none; }
.tl-today::before { content: 'Today'; position: absolute; top: -26px; left: 50%; transform: translateX(-50%); background: var(--accent); color: var(--on-accent); font-size: 12px; padding: 3px 10px; border-radius: var(--r-pill); white-space: nowrap; }
.tl-gridline { position: absolute; top: 44px; bottom: 0; width: 1px; background: var(--line); pointer-events: none; }
.tl-legend { display: flex; gap: 18px; margin-top: 14px; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
.tl-legend i { display: inline-block; vertical-align: middle; margin-right: 6px; }
.tl-week-list { display: none; }
@media (max-width: 810px) {
  .tl { display: none; }
  .tl-week-list { display: block; }
  .tl-wk { margin-bottom: 22px; }
  .tl-item { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; border: 0; padding: 14px 16px; margin-bottom: 8px; background: var(--card); border-radius: 22px; box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; }
  .tl-item div { flex: 1; min-width: 0; }
  .tl-item h3 { font-size: 16px; letter-spacing: var(--track); }
  .tl-item p { margin: 0; font-size: 13px; color: var(--muted); }
}
`);

const weekStart = date => { const d = new Date(date); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };

export default {
  id: 'timeline',
  label: 'Timeline',
  render(root, app) {
    const now = app.now;
    const jobs = app.jobs.filter(j => !isDone(j))
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    if (!jobs.length) { root.innerHTML = `<p class="empty">${app.filtered ? 'Nothing matches.' : 'Nothing open.'}</p>`; return; }

    const span = PAST + FUTURE;
    const pos = days => `${(Math.min(Math.max(days + PAST, 0), span) / span) * 100}%`;
    const inRange = days => days !== null && days >= -PAST && days <= FUTURE;

    // Week labels on Mondays
    const weeks = [];
    for (let d = weekStart(new Date(now.getTime() - PAST * 864e5)); ; d.setDate(d.getDate() + 7)) {
      const days = daysUntil(addDays(d, 0), now);
      if (days > FUTURE) break;
      // The week label next to today is left out so the Today tag never covers it.
      if (days >= -PAST) weeks.push({ days, label: Math.abs(days) <= 3 ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) });
    }

    const rows = jobs.map(job => {
      const start = daysUntil(job.startDate, now) ?? daysUntil(job.createdAt?.slice(0, 10), now) ?? -PAST;
      const due = daysUntil(job.dueDate, now);
      const next = daysUntil(job.nextStepDate, now);
      const quiet = statusGroup(job.status) !== 'active';
      const late = due !== null && due < 0;
      // Late jobs run up to today so the most urgent bar never disappears. Every bar is at least
      // a few pixels wide, even when the dates are back to front or outside the window.
      const end = due === null ? FUTURE : Math.max(due, late ? 0 : due);
      const left = `min(${pos(start)}, calc(100% - 10px))`, width = `max(10px, calc(${pos(Math.max(end, start))} - ${pos(start)}))`;
      const dueAt = due === null ? null : due < -PAST ? -PAST : due;
      const nextLate = next !== null && next < 0;
      return `<div class="tl-row" data-open="${esc(job.id)}" role="button" tabindex="0" aria-label="${esc(job.title)}">
        <div class="tl-name"><span class="dot ${attention(job, now)}"></span><div><h3>${esc(job.title)}</h3><div class="client">${esc(job.client)}</div></div></div>
        <div class="tl-track">
          <div class="tl-bar${due === null ? ' open-ended' : ''}${quiet ? ' quiet' : ''}" style="left:${left};width:${width}" title="${progress(job)}% done"><span style="width:${progress(job)}%"></span></div>
          ${dueAt !== null && dueAt <= FUTURE ? `<div class="tl-end${late ? ' late' : ''}" style="left:${pos(dueAt)}" title="Due ${when(job.dueDate, now)}"></div>` : ''}
          ${job.nextStep && inRange(next) ? `<div class="tl-next${nextLate ? ' late' : ''}" style="left:${pos(next)}" title="${esc(job.nextStep)}"></div>
            <div class="tl-next-label${nextLate ? ' late' : ''}" style="left:${pos(next)}">${esc(job.nextStep.length > 34 ? job.nextStep.slice(0, 32) + '…' : job.nextStep)}</div>` : ''}
        </div>
      </div>`;
    }).join('');

    // Phone: next steps and due dates grouped by week
    const events = jobs.flatMap(job => [
      job.nextStepDate && job.nextStep ? { job, date: job.nextStepDate, what: job.nextStep } : null,
      job.dueDate ? { job, date: job.dueDate, what: 'Due' } : null,
    ].filter(Boolean)).sort((a, b) => a.date.localeCompare(b.date));
    const groups = new Map();
    for (const ev of events) {
      const days = daysUntil(ev.date, now);
      const key = days < 0 ? 'Late' : days < 7 ? 'This week' : days < 14 ? 'Next week' : 'Later';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ev);
    }
    const order = ['Late', 'This week', 'Next week', 'Later'];
    const weekList = order.filter(k => groups.has(k)).map(k => `<section class="tl-wk"><div class="section-title"><h2>${k}</h2></div>
      ${groups.get(k).map(ev => `<button type="button" class="tl-item" data-open="${esc(ev.job.id)}"><span class="dot ${attention(ev.job, now)}"></span>
        <div><h3>${esc(ev.what)}</h3><p>${esc(ev.job.title)} · ${esc(ev.job.client)}</p></div><span class="when ${daysUntil(ev.date, now) < 0 ? 'late' : ''}">${when(ev.date, now)}</span>${avatar(ev.job.owner)}</button>`).join('')}
      </section>`).join('');

    root.innerHTML = `<div class="tl"><div class="tl-grid">
        <div class="tl-scale"><div></div><div class="tl-weeks">${weeks.map(w => `<span class="tl-week" style="left:${pos(w.days)}">${w.label}</span>`).join('')}</div></div>
        <div style="position:absolute;inset:0 0 0 240px">${weeks.map(w => `<div class="tl-gridline" style="left:${pos(w.days)}"></div>`).join('')}<div class="tl-today" style="left:${pos(0)}"></div></div>
        ${rows}
      </div>
      <div class="tl-legend"><span><i class="tl-legend-bar" style="width:22px;height:10px;border-radius:10px;background:var(--accent)"></i>Done so far</span>
        <span><i style="width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 3px var(--ink)"></i>Next step</span>
        <span><i style="width:3px;height:12px;background:var(--ink)"></i>Due</span></div>
    </div>
    <div class="tl-week-list">${weekList || '<p class="empty">No dates set.</p>'}</div>`;

    root.onclick = e => { const id = e.target.closest('[data-open]')?.dataset.open; if (id) app.openJob(id); };
    root.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { const id = e.target.closest('.tl-row')?.dataset.open; if (id) { e.preventDefault(); app.openJob(id); } } };
  },
};
