# Job Tracker: notes for Claude

A small job tracker for ongoing client projects. It is plain HTML, CSS and JavaScript with a Node server that uses built-in modules only. There is no build step and no `npm install`. People clone it and ask Claude to make it theirs, so keep it that simple.

Start it with `node server.mjs`, then open http://localhost:4173. Run the tests with `node --test`.

## Where things live

| File | What it is |
|---|---|
| `public/config.json` | **Everything a person usually wants to change**: app name (shown beside the logo and in the browser tab), which views show and in what order, brand (logo, colours, font, roundness), job statuses, priorities and the attention thresholds. |
| `public/brand/` | Logo, favicon and font files that `config.json` points to. |
| `public/views/*.js` | One file per page (Focus, Board, Timeline, Clients, List). Each draws the jobs it is given. See `public/views/README.md`. |
| `public/app.js` | The core: loads config, applies the brand, loads the views, saves jobs, runs the job drawer. |
| `public/theme.js` | Turns `config.json` → `brand` into CSS variables. |
| `public/styles.css` | Shared styles. Uses CSS variables only, so it never needs editing for a rebrand. |
| `public/ui.js` | Small HTML helpers shared by the views (`esc`, `dot`, `when`, `ring`, `avatar`, `css`). |
| `public/jobs.js` | Job logic shared by the browser, the server and the tests: flags, filters, sorting, cleaning and sample data. |
| `server.mjs` | Serves `public/` and saves jobs to `data/jobs.json` (`GET` and `PUT /api/jobs`). It only answers to localhost. |
| `test/` | `node --test` tests for the logic and the server. |

## Common requests

**"Brand it for my business"**
1. Ask for their website or logo if you don't have them. If you can read their site, take the real colours and font from it rather than guessing.
2. Put the logo (SVG or PNG) and a square icon in `public/brand/`.
3. Edit `brand` in `public/config.json`:
   - `name` and `logo`; set `logo` to `""` to show the name as text instead. `logoHeight` is the logo's height in px.
   - `favicon`: the square icon from step 2, shown in the browser tab.
   - `colors`: change **every** key, or Selr purple will show through somewhere:
     - `accent`: the main brand colour, used for buttons, the selected view and highlights.
     - `accentPress`: a slightly darker accent, used when a button is hovered or pressed.
     - `accentTint`: a pale accent, used for selected and highlighted backgrounds.
     - `onAccent`: the text colour on the accent.
     - `ground`: the page background. `card`: card backgrounds. `fill`: inputs and soft panels.
     - `ink`: the text. `muted`: secondary text. `line`: borders.
     - `danger`: the "late" colour.
     - `dark` and `onDark`: the pop-up message (toast) background and its text.
   - `font`: set `family` to a font installed on most computers (for example `"Inter"` or `"Georgia"`), or drop a `.woff2` file in `public/brand/fonts/` and set `file`. Leave `file` empty for no web font.
   - `radius`: `field`, `card` and `pill` in px. Use smaller numbers for a sharper look.
   - `buttonDot`: `false` removes the dot that sits beside button labels (a Selr AI detail).
4. Check that text on `accent` and `ground` is easy to read (aim for a 4.5:1 contrast ratio).
5. Reload the page. No restart is needed for brand changes.

**"Change the statuses" (for example, add "Quoted" or rename "Waiting on client")**
Edit `jobs.statuses` in `config.json`. Each status needs an `id` (never change the id of a status that jobs already use, or those jobs will show as "not in config"), a `label`, and a `group`, which is one of:
- `active`: being worked on
- `waiting`: waiting on someone else
- `paused`: on hold, and never flagged as "gone quiet"
- `done`: finished, hidden by default and never flagged

Restart the server after changing statuses, because it reads them too.

**"Add a page" (for example a calendar, a per-person workload view or an invoice list)**
Create `public/views/<id>.js` following `public/views/README.md`, then add `<id>` to `app.views` in `config.json`. Copy the closest existing view as a starting point; `clients.js` is the shortest.

**"Remove a page" or "make X the default"**
Edit `app.views` (the order is the nav order) and `app.defaultView`. You don't need to delete the view file.

**"Add a field to jobs" (for example a budget or a job number)**
1. `public/jobs.js` → `blankJob()` and `cleanJob()`: add the field with a safe default and a length limit. `cleanJob` drops anything it doesn't know about, which is what keeps bad data out.
2. `public/index.html`: add an input to the drawer form with `name="<field>"`.
3. `public/app.js`: add the field name to the two lists in `openDrawer()` and `saveDraft()`.
4. Show it in whichever views need it, and add a test in `test/jobs.test.mjs`.
5. **Restart the server.** It loads `cleanJob` once when it starts, so until it restarts it drops the new field from every save.

**"Use a different date format"**
Dates show as DD/MM/YYYY (Australian). Change `formatDate()` in `public/jobs.js`, and the `'en-AU'` in `formatDateTime()` there and in `when()` in `public/ui.js`.

## Rules that keep it working

- No dependencies and no build step. If a feature seems to need a library, look for a small built-in way first and ask before adding one.
- Escape all user text with `esc()` from `ui.js` before putting it into HTML.
- Views only draw. They change jobs through `app.moveJob`, `app.openJob` and `app.newJob`, never by editing jobs directly, so saving and conflict handling stay in one place.
- Keep colours in `config.json` and CSS variables. Never hard-code a hex value in a view; use `var(--accent)` and the other variables.
- Run `node --test` after any change to `jobs.js` or `server.mjs`, and open the page to look at any visual change.
- `data/` holds the person's real jobs and is git-ignored. Never commit it, and never delete `data/jobs.json` without asking.

## The default brand

The defaults are Selr AI's: near-white ground `#FCFCFA`, ink `#242424`, a single purple accent `#6736E2`, Manrope at heading weight 585 with negative letter-spacing, large radii (20/30/40), no shadows, and buttons with a dot. Keep that restraint when adding to the default look: one accent colour, flat surfaces and no gradients.
