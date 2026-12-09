# Job Tracker

A simple, good-looking tracker for ongoing client projects. It shows what needs you, what's next on every job and what's gone quiet. It runs on your own computer with no accounts, no subscription and nothing to install apart from Node.

It's built to be made yours. Open the folder in Claude Code (or any AI coding tool) and ask: *"Brand this for my business"*, *"Add a page for invoices"*, *"Add a Quoted status"*. The [CLAUDE.md](CLAUDE.md) file tells Claude exactly where everything lives.

![Focus view](docs/focus.png)

## Start it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/harvey-selr/job-tracker.git
cd job-tracker
node server.mjs
```

Open http://localhost:4173. It starts with six sample jobs; remove them from the **⋯** menu when you're ready.

## Five ways to see your jobs

| | |
|---|---|
| **Focus** | One list in order of what needs you: running late, this week, later, waiting, paused. Each job shows its next step, latest update, progress and days left. |
| **Board** | A column per status. Drag a card to move it. |
| **Timeline** | Every job as a bar from start to due date, with today marked and the next step on the bar. |
| **Clients** | One card per client with their jobs and the latest news. |
| **List** | Everything in one sortable table. |

The headline says how things stand in plain words. The chips under it filter to running late, due this week, waiting on the client, gone quiet, or one person's jobs.

| Board | Timeline |
|---|---|
| ![Board view](docs/board.png) | ![Timeline view](docs/timeline.png) |
| **Clients** | **List** |
| ![Clients view](docs/clients.png) | ![List view](docs/list.png) |

## Make it yours

Almost everything lives in **`public/config.json`**:

```jsonc
{
  "app":   { "name": "Delivery", "defaultView": "focus", "views": ["focus", "board", "timeline", "clients", "list"] },
  "brand": {
    "name": "Your Business", "logo": "brand/logo.svg",
    "colors": { "accent": "#0F766E", "ground": "#FAFAF9", "ink": "#1C1917", ... },
    "font":   { "family": "Inter", "file": "" },
    "radius": { "field": 12, "card": 16, "pill": 999 },
    "buttonDot": false
  },
  "jobs":  { "statuses": [ ... ], "priorities": [ ... ], "dueSoonDays": 7, "quietDays": 14 }
}
```

- **Name**: `app.name` shows beside your logo and in the browser tab.
- **Branding**: put your logo in `public/brand/`, then set the colours, font and roundness. Reload the page to see it.
- **Statuses**: rename them or add your own (for example *Quoted* or *Invoiced*). Each one belongs to a group (`active`, `waiting`, `paused` or `done`) so the flags keep working. Restart the server after changing them.
- **Pages**: each view is one file in `public/views/`. Add a file, list it in `app.views`, and it appears in the nav. See [public/views/README.md](public/views/README.md).

It ships in [Selr AI](https://www.selrai.com.au)'s brand as an example. Swap in your own; the Selr AI name and logo belong to Selr AI.

## Your data

Jobs are saved in `data/jobs.json` in this folder. Each save goes to a temporary file first and is flushed to disk before it replaces the old file, and the previous version is kept as `data/jobs.json.bak`. If two browser windows are open and one is out of date, its save is refused instead of overwriting the other. The server only answers on this computer (`localhost`), so nobody else on your network can open it. You can export and import everything as JSON from the **⋯** menu.

## Tests

```bash
node --test
```

## Licence

The code is MIT licensed (see [LICENSE](LICENSE)). The Manrope font is © The Manrope Project Authors under the SIL Open Font License 1.1 ([public/brand/fonts/OFL.txt](public/brand/fonts/OFL.txt)). The Selr AI name and logo in `public/brand/` are Selr AI's and are not covered by the MIT licence; replace them with your own.
