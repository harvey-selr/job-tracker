// Board: a column per status. Drag a card to move it.
import { STATUSES, PRIORITIES } from '../jobs.js';
import { esc, dot, whenTag, avatar, barLine, css } from '../ui.js';

css('board', `
.board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(250px, 1fr); gap: 14px; overflow-x: auto; padding-bottom: 10px; align-items: start; }
.board-col { background: var(--accent-tint); background: color-mix(in srgb, var(--accent-tint) 45%, var(--ground)); border-radius: var(--r-card); padding: 14px; min-height: 180px; transition: box-shadow 200ms var(--ease); }
.board-col.paused, .board-col.done { background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.board-col.drop { box-shadow: inset 0 0 0 2px var(--accent); }
.board-col header { display: flex; align-items: center; justify-content: space-between; padding: 2px 6px 12px; }
.board-col h2 { font-size: 17px; letter-spacing: var(--track); }
.board-col h2 span { color: var(--muted); font-weight: var(--w-body); margin-left: 4px; }
.board-cards { display: flex; flex-direction: column; gap: 8px; min-height: 30px; }
.board-card { display: block; width: 100%; text-align: left; border: 0; cursor: grab; padding: 16px 16px 14px; background: var(--card); border-radius: 22px; box-shadow: inset 0 0 0 1px var(--line); transition: box-shadow 300ms var(--ease); }
.board-card:hover { box-shadow: inset 0 0 0 1px var(--accent); }
.board-card.dragging { opacity: .4; }
.board-card .top-line { display: flex; gap: 8px; align-items: baseline; }
.board-card .top-line .dot { transform: translateY(-1px); }
.board-card h3 { font-size: 16px; letter-spacing: var(--track); line-height: 1.3; flex: 1; }
.board-card .client { font-size: 13px; color: var(--muted); margin: 2px 0 10px 16px; }
.board-card .next { font-size: 13px; letter-spacing: -0.025em; display: flex; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.board-card .next span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board-card .foot { display: flex; align-items: center; gap: 10px; }
.board-card .foot .bar-line { flex: 1; }
.board-card .avatar { width: 24px; height: 24px; font-size: 10px; }
.board-add { width: 100%; border: 0; background: none; padding: 10px; border-radius: 18px; color: var(--muted); cursor: pointer; }
.board-add:hover { background: var(--card); color: var(--ink); }
.board-hidden { font-size: 13px; color: var(--muted); text-align: center; padding: 14px 0; }
@media (max-width: 810px) { .board { grid-auto-flow: row; grid-auto-columns: auto; } }
`);

const prioRank = id => PRIORITIES.find(p => p.id === id)?.rank ?? 99;

function card(job, now) {
  return `<button type="button" class="board-card" draggable="true" data-open="${esc(job.id)}">
    <div class="top-line">${dot(job, now)}<h3>${esc(job.title)}</h3></div>
    <div class="client">${esc(job.client) || '&nbsp;'}</div>
    ${job.nextStep ? `<div class="next"><span>${esc(job.nextStep)}</span>${whenTag(job.nextStepDate, now, 'Next step by', job)}</div>` : ''}
    <div class="foot">${barLine(job)}${whenTag(job.dueDate, now, 'Due', job)}${avatar(job.owner)}</div>
  </button>`;
}

export default {
  id: 'board',
  label: 'Board',
  render(root, app) {
    const now = app.now;
    const jobs = app.jobs;
    const known = new Set(STATUSES.map(s => s.id));
    const columns = STATUSES.map((status, i) => {
      // Jobs whose status isn't in config.json yet go in the first column so they never vanish.
      const inCol = jobs.filter(j => j.status === status.id || (i === 0 && !known.has(j.status)))
        .sort((a, b) => prioRank(a.priority) - prioRank(b.priority) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
      const group = status.group;
      const hide = group === 'done' && !app.showDone;
      // A hidden done column still counts its own jobs that match the current search and filters.
      const doneCount = hide ? app.matching.filter(j => j.status === status.id).length : inCol.length;
      return `<section class="board-col ${group}" data-status="${esc(status.id)}">
        <header><h2>${esc(status.label)}<span>${hide ? doneCount : inCol.length}</span></h2></header>
        <div class="board-cards">${hide
          ? (doneCount ? `<button type="button" class="board-add" data-toggle-done>Show</button>` : '')
          : inCol.map(j => card(j, now)).join('')}</div>
        ${group !== 'done' ? `<button type="button" class="board-add" data-add="${esc(status.id)}">+ Add</button>` : ''}
      </section>`;
    }).join('');
    root.innerHTML = `<div class="board">${columns}</div>`;

    root.onclick = e => {
      if (e.target.closest('[data-toggle-done]')) return app.setShowDone(true);
      const add = e.target.closest('[data-add]')?.dataset.add;
      if (add) return app.newJob({ status: add });
      const id = e.target.closest('[data-open]')?.dataset.open;
      if (id) app.openJob(id);
    };

    let dragId = null;
    root.ondragstart = e => {
      const el = e.target.closest('.board-card'); if (!el) return;
      dragId = el.dataset.open;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
      requestAnimationFrame(() => el.classList.add('dragging'));
    };
    root.ondragend = () => { dragId = null; root.querySelectorAll('.dragging, .drop').forEach(el => el.classList.remove('dragging', 'drop')); };
    root.ondragover = e => {
      const col = e.target.closest('.board-col'); if (!col || !dragId) return;
      e.preventDefault();
      root.querySelectorAll('.drop').forEach(el => el !== col && el.classList.remove('drop'));
      col.classList.add('drop');
    };
    root.ondragleave = e => { const col = e.target.closest('.board-col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop'); };
    root.ondrop = e => {
      const col = e.target.closest('.board-col'); if (!col) return;
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain') || dragId;
      if (id) app.moveJob(id, col.dataset.status);
    };
  },
};
