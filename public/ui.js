// Small HTML helpers shared by every view. Each returns an HTML string; all user text goes
// through esc(). Views import what they need from here.
import { flags, progress, daysUntil, daysSinceUpdate, formatDate, parseDate, statusGroup, isDone, DUE_SOON_DAYS } from './jobs.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The most important thing about a job, for one dot or one word.
//   late  = overdue or next step late    soon = due within the due-soon window
//   quiet = nothing has changed for a while    ok = nothing to worry about
export function attention(job, now = new Date()) {
  const f = flags(job, now);
  if (f.includes('overdue') || f.includes('next-overdue')) return 'late';
  if (f.includes('due-soon')) return 'soon';
  if (f.includes('quiet')) return 'quiet';
  return 'ok';
}

// Which one lane a job sits in. The headline, the chips and the Focus view all use this, so
// their counts always agree:
//   late = needs you    soon = due or next step within the due-soon window    later = the rest
//   waiting = on someone else (and not late)    paused = on hold    done = finished
export function lane(job, now = new Date()) {
  const group = statusGroup(job.status);
  if (group === 'done' || group === 'paused') return group;
  if (attention(job, now) === 'late') return 'late';
  if (group === 'waiting') return 'waiting';
  const soon = days => days !== null && days <= DUE_SOON_DAYS;
  return soon(daysUntil(job.dueDate, now)) || soon(daysUntil(job.nextStepDate, now)) ? 'soon' : 'later';
}

// "Today", "Tomorrow", "Fri", "in 12d", "3d late"; empty with no date.
export function when(value, now = new Date()) {
  const days = daysUntil(value, now);
  if (days === null) return '';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 0) return `${-days}d late`;
  if (days < 7) return parseDate(value).toLocaleDateString('en-AU', { weekday: 'short' });
  return `in ${days}d`;
}
export function whenClass(value, now = new Date()) {
  const days = daysUntil(value, now);
  if (days === null) return '';
  return days < 0 ? 'late' : days <= 1 ? 'soon' : '';
}
// Pass the job as the fourth argument: a finished job gets no tag, so it never shows as late.
export const whenTag = (value, now = new Date(), title = '', job = null) => {
  const text = job && isDone(job) ? '' : when(value, now);
  return text ? `<span class="when ${whenClass(value, now)}" title="${esc(title ? `${title} ${formatDate(value)}` : formatDate(value))}">${text}</span>` : '';
};

export const dot = (job, now = new Date()) => {
  const level = attention(job, now);
  const label = { late: 'Running late', soon: 'Due soon', quiet: 'Gone quiet', ok: 'On track' }[level];
  return `<span class="dot ${level}" title="${label}" aria-label="${label}"></span>`;
};

export const avatar = name => (name ? `<span class="avatar" title="${esc(name)}">${esc(initials(name))}</span>` : '');

export function ring(job) {
  const pct = progress(job);
  const r = 14, c = 2 * Math.PI * r;
  const label = job.checklist?.length ? `${job.checklist.filter(i => i.done).length} of ${job.checklist.length} tasks done` : 'No checklist';
  return `<svg class="ring" viewBox="0 0 34 34" role="img" aria-label="${label}"><title>${label}</title>
    <circle class="track" cx="17" cy="17" r="${r}"/>
    <circle class="bar" cx="17" cy="17" r="${r}" stroke-dasharray="${(pct / 100) * c} ${c}"/>
    <text x="17" y="20.5" text-anchor="middle">${pct}</text></svg>`;
}

export const barLine = job => `<div class="bar-line" aria-hidden="true"><span style="width:${progress(job)}%"></span></div>`;

export function lastTouched(job, now = new Date()) {
  const days = daysSinceUpdate(job, now);
  if (days === null) return '';
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`;
}

export const latestUpdate = job => [...(job.updates || [])].sort((a, b) => b.at.localeCompare(a.at))[0] || null;

// Adds a view's own CSS to the page once, so each view can live in a single file.
export function css(id, text) {
  if (document.getElementById(`css-${id}`)) return;
  const style = Object.assign(document.createElement('style'), { id: `css-${id}`, textContent: text });
  document.head.append(style);
}
