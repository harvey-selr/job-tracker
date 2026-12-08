# Views

Each file here is one page in the top nav. A view is an ES module whose default export is:

```js
export default {
  id: 'clients',        // must match the file name and the entry in config.json → app.views
  label: 'Clients',     // the nav label
  render(root, app) {   // called on every change; draw into root
    root.innerHTML = '...';
  },
};
```

To add a page, create `views/<id>.js`, then add `"<id>"` to `app.views` in `public/config.json`. If a view fails to load, the app skips it and logs a warning in the browser console, so one broken page never takes the rest down.

## What `app` gives you

| | |
|---|---|
| `app.jobs` | The jobs to draw, with the search, chip and owner filters already applied. Done jobs are included only when `app.showDone` is true. |
| `app.allJobs` | Every job, unfiltered. |
| `app.matching` | The jobs that match the current search and filters, done jobs included. |
| `app.now` | The current `Date`. Pass it to the helpers so one render uses one moment. |
| `app.config` | The parsed `config.json`. |
| `app.showDone`, `app.setShowDone(on)`, `app.doneCount` | Show or hide done jobs. `doneCount` counts the done jobs that match the current filters. |
| `app.filtered` | `true` when a search or filter is on (use it to choose between "Nothing matches" and "No jobs yet"). |
| `app.openJob(id)` | Open the job drawer for a job. |
| `app.newJob({ status, client, ... })` | Open the drawer for a new job with some fields filled in. |
| `app.moveJob(id, statusId)` | Change a job's status. This logs an update and saves. |
| `app.memory('<view id>')` | An object that survives re-renders, for things like sort order. |
| `app.render()` | Redraw. Call this after changing something in `app.memory`. |
| `app.toast(text)` | Show a short message. |

## Helpers

From `../jobs.js`: `STATUSES`, `PRIORITIES`, `statusLabel`, `statusGroup`, `isDone`, `flags`, `progress`, `daysUntil`, `daysSinceUpdate`, `formatDate`, `sortJobs`, `filterJobs` and `summary`.

From `../ui.js`:
- `esc(text)`: **always** use this on user text.
- `css(id, text)`: adds the view's styles once. Keep a view's CSS in its own file.
- `attention(job)`: returns `'late'`, `'soon'`, `'quiet'` or `'ok'`.
- `lane(job)`: the one group a job belongs to: `'late'`, `'soon'`, `'later'`, `'waiting'`, `'paused'` or `'done'`. The headline, the chips and Focus all use it, so use it too when your page groups jobs and you want the counts to agree.
- `dot(job)`: a coloured dot with a label for that attention level.
- `when(date)` and `whenTag(date, now, title, job)`: "Today", "Fri", "in 12d", "3d late". Pass the job so a finished job gets no tag and never shows as late.
- `avatar(name)`, `ring(job)` (progress ring) and `barLine(job)` (progress bar).
- `latestUpdate(job)` and `lastTouched(job)`.

## Style

Use the CSS variables (`--accent`, `--ink`, `--muted`, `--card`, `--line`, `--danger`, `--r-card`, `--r-field`, `--w-heading`, `--track`...) so the view follows whatever brand is in `config.json`. Attach event handlers with `root.onclick = ...` rather than `addEventListener`, so they are replaced, not stacked, on each render.
