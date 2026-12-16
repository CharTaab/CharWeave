"""Guideline pages for Specimen: python guide.py -> guidelines/NN-slug.md (embeds: {{asset collection/slug}})."""
from cw import write

PAGES = [
("CharWeave", "Brand", """
CharWeave is Chartaab's project and issue tracker for teams that keep their work on their own server. It has private boards and lists, issues that move from To do to Done, teams, administration, and connections that let a model client work in one project.

{{asset logo/logo}}

## The idea: warp and weft

A loom holds its warp threads still and carries the weft across them, one pass at a time. A board works the same way: the columns stay put, and every issue crosses them on its way to Done.

- **The warp is indigo.** It is the colour of the one primary action on each screen, and of In progress.
- **The weft is Chartaab's orange.** It appears only for the thread that just moved: the toast after a move, the card that just landed.
- **The card is Chartaab's.** The cloth is cut to Chartaab's card, clipped corner and all. The Jacquard loom wove its patterns from punched cards, the ancestors of the card Chartaab punches.

{{asset motion-video/weave-mp4}}

## What it keeps from Chartaab

- The pen. CharWeave is drawn with the stroke and corners of Chartaab's letters, and "Char" is Chartaab's own first four letters.
- The card with the clipped corner.
- The orange, as the weft.
- The line **A Chartaab product**.
"""),
("Logo", "Brand", """
{{asset logo/logo}}

The woven card stands beside the word, from just above the ascenders to just under the baseline. Use this version wherever there's room.

{{asset logo/logo-white}}

On dark grounds the word turns white and the card stays paper. It is the same card in a dark room, as in Chartaab's own dark mode.

{{asset logo/stacked}}

The stacked version is for square spaces.

{{asset logo/logo-mono}}

One colour, for stamps, engraving and single-colour print. The gaps between the threads carry the weave, so nothing else is needed.

{{asset logo/wordmark-ink}}

The word alone is for running text and tight headers. The W and the v are the zigzag a weft takes, over and under.

{{asset logo/endorsed}}

Use the version with the Chartaab line on the sign-in page, the README, the download page and documents.

## Clear space

{{asset logo/clear-space}}

Keep one thread's pitch, a quarter of the card's side, clear on every side.

## Don't

- Don't redraw the word in a font. It is drawn, and "Char" is Chartaab's own.
- Don't recolour the threads, or swap warp and weft. Indigo runs down and orange runs across.
- Don't add shadows, outlines or a background tile behind the card.
- Don't crop the card: the threads already run off its edges.
"""),
("Symbol and app icons", "Brand", """
{{asset logo/symbol}}

The symbol is plain weave cut to Chartaab's card: four indigo warps and four orange wefts, over and under. Where a thread lies on top, the one beneath stops a gap short on both sides, so the crossing reads without shading. Because the threads run off the card's edges, it reads as cloth, never as a hash sign.

{{asset logo/symbol-small}}

At 32 px and under, use two threads each way.

{{asset logo/symbol-on-dark}}

On dark grounds, keep the card paper.

## In the app and the browser

| File | Where it goes |
|---|---|
| `icons/app/symbol.svg` | `apps/web/public/brand/symbol.svg`, beside the name in the sidebar |
| `icons/app/favicon.svg` | `public/brand/favicon.svg`, linked as the SVG favicon |
| `icons/app/favicon.ico` | `public/favicon.ico`: 16, 32 and 48 px for older browsers |
| `icons/app/apple-touch-icon.png` | `public/brand/apple-touch-icon.png` |
| `icons/app/icon-192.png`, `icon-512.png`, `maskable-512.png` | `public/brand/`, listed in the web app manifest |
| `icons/app/site.webmanifest` | `public/site.webmanifest` |

{{asset app-icons/apple-touch-icon}}

Home screen icons show the paper card on ink, so its clipped corner shows against any wallpaper.
"""),
("Colour", "Foundations", """
CharWeave keeps Chartaab's neutrals and status colours, and adds the warp.

| Role | Light | Dark | Used for |
|---|---|---|---|
| `--color-accent` | #2A3A8C indigo | #A3AEF5 | The one primary action on a screen, the selected tab, In progress. White on it; ink on it in dark. |
| `--color-accent-hover` | #1F2B6B | #BEC6F8 | The accent under the pointer. |
| `--color-selected` | #E8EAF5 | #232849 | A selected row, the active project. |
| `--color-link`, `--color-focus` | #2A3A8C | #B6BFF8 | Links and focus rings. |
| `--color-weft` | #FF5B23 | #FF5B23 | The thread that just moved. Never a button. |
| `--color-bg` | #FFFFFF | #121316 | The canvas. The design test expects exactly these two values. |
| `--color-raised` | #F4F4F6 | #24262B | Columns, the sidebar. |
| `--color-text` | #16171B | #F1F1F3 | Text. |
| `--color-muted` | #62646C | #A4A6AD | Secondary text. |

## Threads

Each column's status category has a thread colour. It runs under the column's name and down every card in it.

| Thread | Light | Dark |
|---|---|---|
| `--color-thread-todo` | #B8BAC1 | #6B6E76 |
| `--color-thread-progress` | #2A3A8C | #A3AEF5 |
| `--color-thread-review` | #E3A42B | #E3A42B |
| `--color-thread-done` | #1E9E5A | #3DBE76 |

A thread is a mark, not text. Every status also has a shape and a word: a ring for To do, a half-filled ring for In progress, three quarters for Review, and a filled tick for Done.

## Status

Chartaab's four status colours stay: green for done, amber for waiting and review, red for errors and overdue dates, and indigo for information and In progress. Every pair is measured in `tokens/contrast.txt`, and all of them pass.

{{asset data/contrast}}
"""),
("Type", "Foundations", """
**IBM Plex Sans** sets the interface and the titles. It is plain and exact, and its figures line up.

**IBM Plex Mono** sets issue keys (CP-17), tokens and commands, so keys line up down a list and read as codes.

**Estedad**, Chartaab's own family, follows Plex in the stack and sets Persian names in the interface. The design test looks for it in `--cw-font-body`.

| Use | Size | Weight |
|---|---|---|
| Page title | 29 px | 600 |
| Dialog and drawer title | 19 to 23 px | 600 |
| Card title | 14 px | 600 |
| Body, controls | 13 to 15 px | 400 or 500 |
| Captions, keys, counts | 12 px | 500 |

Nothing in the app goes below 12 px. Use weights 400, 500, 600 and 700 only. Letter spacing is 0, except −0.01em on titles.

{{asset fonts/ibm-plex-sans}}
"""),
("Icons", "Foundations", """
{{asset icon-files/preview}}

The set has 74 icons on a 24 px grid: 1.75 px strokes with round ends, outlined to plain shapes. It replaces every lucide icon the app uses, one for one. Where one lucide icon meant two things, each meaning gets its own icon:

- CircleAlert meant both an error and Urgent.
- Shield meant both Administration and two-factor sign-in.
- Users meant members, teams and project access.
- LockKeyhole meant both "private" and sign-in.

**The signature:** where two strokes cross, one passes under the other and stops a gap short on both sides, as a weft does under a warp. You can see it in the X, the plus, the struck-through eye, overlapping people and copied cards.

- Use 16 px in rows, buttons and pills, 20 px in the sidebar and dialog headers, and 24 px in empty states.
- An icon takes the colour of its text.
- A status or priority icon always sits beside its word.
- Use the sprite `icons/icons.svg` (ids `cw-*`) in `public/brand/` with `icons/icons.tsx`, or the single SVGs.

{{asset icon-files/lucide-map}}
"""),
("The board", "Product", """
{{asset screens/board}}

- **Columns are warps.** Each column's name sits on its thread, and every card carries the same thread down its leading edge.
- **Columns don't wrap.** They are 272 px wide and scroll sideways, so four fit beside the sidebar at 1440 px.
- **The whole card opens the issue.** The drag handle is separate.
- **A card shows its type, key, title, priority, due date and assignee.** Every person has their own avatar colour.
- **Progress is woven.** Under the project's name, each issue is one pass, over then under, and the finished ones are indigo.
- **Sort sits with the filters.** Add column sits at the far end.

## Moving a card without a mouse

{{asset screens/board-move}}

Every card has a menu: Open, **Move to** (the columns, with the current one ticked), Assign and Copy link, and Delete at the bottom. The same menu opens with the keyboard, so moving a card no longer needs dragging.

After a move, a toast says what happened and offers **Undo** for 6 seconds. The card that moved shows Chartaab's orange weft along its bottom: the one thread that just crossed. Nothing else on the screen is orange.

## Dark

{{asset screens/board-dark}}
"""),
("Issues", "Product", """
## The list

{{asset screens/list}}

- **Status is a shape and a word.** Colour alone never carries it.
- **Due dates warn.** "Tomorrow" shows in amber and "2 days late" in red, each with its icon.
- **Active filters show as chips** with a remove button, plus **Clear filters**. A line under the table says how many issues match and why some are hidden.
- **Search waits about 250 ms after the last key.** The old results stay on screen meanwhile, with a spinner in the field, so the board no longer flickers.

## An issue

{{asset screens/issue}}

The drawer shows:

- **status**, as a menu;
- **priority, assignee, due, type and reporter**;
- **created and updated** times;
- **the description**;
- **the activity**, on one thread.

## A new issue

{{asset screens/new-issue}}

- **Focus starts in Title**, not on the close button.
- **An error appears under the field** that caused it, marked as invalid.
- **Status comes first**, beside Priority, instead of at the bottom.
- **Create another** keeps the dialog open for a run of issues.
- **Closing asks first.** Cancel or Esc on a form with changes asks before discarding them.
"""),
("People and access", "Product", """
## Project access

{{asset screens/project-access}}

- **Pick people instead of typing usernames.** A picker shows workspace members as you type.
- **Every row has a role menu.** Change a role in place, instead of adding the person again.
- **The roles are explained in one line each.** There is one name per thing: the button says **Access**, the dialog is **Project access**, and the roles are Viewer, Contributor and Administrator everywhere.
- **The form clears after Add,** and a toast says who was added, with what role.

## Removing someone

{{asset screens/remove-access}}

Removals ask first. The question names the person and the project and says what they lose, and the button says what it does. The same goes for removing someone from a team and revoking a connection.

## Teams

{{asset screens/teams}}

A list of teams with member counts replaces the select that both picked and created teams. **New team** is a button. Lead is explained where it is set, and adding someone confirms with Undo.
"""),
("Sign-in and two-factor", "Product", """
{{asset screens/sign-in}}

The form sits beside the woven panel: indigo warps and steel wefts, with one orange weft crossing. The panel fades to plain ink at the top, so the headline sits on calm ground.

{{asset art/sign-in-panel}}

## The second step

{{asset screens/sign-in-code}}

When an account has two-factor sign-in, the code is its own calm step, with six boxes, Continue, and **Use a recovery code instead**. It used to appear as a red error with a new field under the password.

## Turning it on

{{asset screens/two-factor-setup}}

The setup shows a QR code, with the key in groups of four and Copy for anyone who can't scan.

{{asset screens/recovery-codes}}

Recovery codes come with **Copy codes** and **Download as text**. Continue stays off until the person confirms they saved them, and Esc doesn't close the dialog.
"""),
("MCP connections", "Product", """
{{asset screens/mcp}}

- **The token is shown once.** Copy confirms with "Copied", and Done only completes once the person ticks that they saved it. Changing the project asks before the token is cleared.
- **Actions are grouped into Read and Change.** Actions the person's role can't use say why: "Needs the Administrator role on this project".
- **"A connection can never do more than you can."** One line explains how roles limit it.
- **Expiry is in plain words,** such as "Expires in 6 days" or "Expires tomorrow". Revoke asks first, saying that clients using the token stop working.
"""),
("Administration", "Product", """
## Accounts

{{asset screens/admin-accounts}}

- **Status pills have a shape as well as a colour:** Active, Awaiting activation, Deactivated and Archived.
- **The account drawer leads with the account's next step,** such as **Activate account** for one awaiting activation.
- **Risky actions sit apart, in a danger zone,** with red outline buttons: sign out everywhere, deactivate, archive and reset two-factor. Their confirmations use the red button. The orange primary is no longer used for destructive actions.
- **Account search waits** about 250 ms after the last key, and keeps the old rows on screen meanwhile.

## Audit log

{{asset screens/audit-log}}

- **Each event reads as a sentence:** who did what, to whom, and the reason. The two column events that used to show raw codes now have names.
- **The source is plain:** Web app, MCP or Command line.
- **Times are relative.** The exact time and the timezone show on hover.
- **The log can be narrowed** by person, event, source and date, read a page at a time, and exported to CSV.
"""),
("Empty states and first run", "Product", """
{{asset screens/empty-project}}

An empty state says what belongs there and offers the next action. It uses Chartaab's card outline, dashed. The same pattern covers the other cases:

- a project with no issues;
- a column with no issues;
- a search with no matches ("No issues match. Clear filters");
- a team with no members;
- no connections;
- no audit events.

A project link that no longer works says so, and offers a way back to the workspace. When a session ends, the sign-in page says why.

{{asset screens/first-run-setup}}

First-run setup shows the command with Copy, and moves on to sign-in by itself once the first account exists.

## Phones

{{asset screens/phone}}

- **The board shows one column at a time,** with tabs.
- **New issue is within thumb reach.** Every target is at least 44 px.
- **An issue opens as a sheet,** with **Move to…**.
"""),
("Motion", "Foundations", """
{{asset motion-video/weave-mp4}}

The card lands, then the four warps drop in one at a time. The four wefts follow, passing across over and under. For the lockup, the word comes last. Use it once, on a launch or splash, never in a loop.

{{asset motion/loader}}

The loader shows three warps and one weft passing through. Show it for waits over 400 ms.

## In the app

- **A card that changes column moves for 240 ms** (`--motion-pass`), easing out. Its orange weft shows for 2 seconds.
- **The toast rises 8 px over 180 ms.** It stays for 6 seconds, and pauses while hovered or focused.
- **The drawer slides in from the end edge over 320 ms.**
- **With reduced motion on,** everything appears in place.

{{asset motion/motion-spec}}
"""),
("GitHub", "Brand", """
{{asset github/social-preview}}

Upload the social preview in the repository's Settings, under Social preview.

{{asset github/readme-header-light}}

The README header comes in light and dark. Use them with a `<picture>` element and `prefers-color-scheme`.
"""),
("Hand-off", "Hand-off", """
The kit lives in `brand/` in the repository. Rebuild it with `bash brand/build/make.sh`, which needs Python with shapely, fontTools, uharfbuzz and segno, plus Node with Playwright and ffmpeg.

## What the pull request changes

- **`packages/ui/tokens/chartaab.css`** is now CharWeave's version 2 token file. It still defines every variable of Chartaab's version 1, plus the new ones (accent hover, selected, weft, threads, mono font). The light canvas is still #FFFFFF and the dark one #121316.
- **`packages/ui/tokens/manifest.json`** has the new SHA-256, so `pnpm design:validate` passes.
- **IBM Plex Sans and IBM Plex Mono** are added to `packages/ui/tokens` with their licences.
- **`apps/web/src/styles.css`:**
  - the Plex `@font-face` rules;
  - `--cw-font-mono` reads `--font-mono`;
  - the primary button's hover uses `--color-accent-hover` instead of the orange;
  - the brand mark no longer sits on an orange tile.
- **`apps/web/src/brand.tsx`** is new: the drawn wordmark, which takes the colour of its text. `apps/web/src/ui.tsx`'s `Brand` uses it, with the woven card.
- **`apps/web/public/`** gets the favicon, the touch and web app icons, the manifest and the icon sprite. **`apps/web/index.html`** links them, with a theme colour for light and dark.
- **`brand/`** holds the whole kit. `.prettierignore` skips it.

## Left for the app

These are code changes, numbered as in `brand/ui-inventory.md`:

- **Replace lucide with the sprite and `<Icon>`** (`brand/icons/lucide-map.md`).
- **Toasts with Undo** (7): moving cards, adding members and saves.
- **Confirmations and a danger button** (3 to 6).
- **Search that waits and keeps its results** (1, 2).
- **"Move to" on every card**, for the keyboard and touch (9, 10).
- **The MFA step** (15), **recovery codes** (16), **the QR code** (17) and **Copy for tokens** (18).
- **Field errors** (20).
- **One name per role and per thing** (22 to 24).
- **The audit log** (21, 28, 33).
- **Due-soon and overdue dates** (32).
- **Empty states** (37, 38).
- **44 px targets on touch** (40).
- **Columns that scroll sideways** (44).

Lift the components from `brand/ui/charweave.css`. Each screen in `brand/screens/` shows the result.
"""),
]


def main():
    for i, (title, section, body) in enumerate(PAGES, 1):
        write(f"guidelines/{i:02d}-{title.lower().replace(' ', '-')}.md", f"---\ntitle: {title}\nsection: {section}\n---\n{body.strip()}\n")
    print(len(PAGES), "pages")


if __name__ == "__main__":
    main()
