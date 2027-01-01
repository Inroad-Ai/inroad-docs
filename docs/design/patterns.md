# Patterns

This page describes the page-level patterns used in the IntroLee web app: the shell, lists, cards, forms, dialogs, notices, empty and loading states, long research runs, and data-heavy views such as the company dossier. Each pattern names the components that implement it. Reuse these before inventing a new layout. The layouts shared by every pipeline are in [Page standards](page-standards.md).

## App shell

Implemented in `components/composed/dashboard/DashboardShell.tsx` and styled in `styles/dashboard.css`. Every signed-in dashboard route renders inside it (`app/(dashboard)/layout.tsx`).

```
+----------+--------------------------------------------+
| Side rail| Top bar (sticky, 52px)                     |
| 236px    +--------------------------------------------+
| sticky   | Content                                    |
|          |   PageShell: title, description, action    |
|          |   Page body                                |
+----------+--------------------------------------------+
```

| Part | Behaviour |
| --- | --- |
| Side rail | Logo, goal switcher, a Search button showing `Ctrl K`, two nav groups, and the signed-in person with a sign out button. The current page has `aria-current="page"` and a quiet fill. While the nav is loading it shows four placeholder rows. |
| Top bar | A title for where you are (not a poster), then product menu, Ask button, theme menu and the notification bell. The bell has an accessible name that includes the unread count, and the badge caps at 99+. |
| Content | 28px above, 56px at the sides, 72px below on desktop. 20px at the sides below 1024px, and 16px in Find customers below 768px. |
| Small screens | Below 1024px the rail becomes an off-canvas panel. A scrim button ("Close menu") covers the page while it is open. Choosing a link closes it. Below 768px, Find customers and Meet people have a bottom tab bar whose More button opens the panel. |
| Command palette | `Ctrl K` or `Cmd K` opens it from any page. |

Other route groups have their own frames: marketing (`PublicLayout`, landing sections), auth (`AuthSplit`), and onboarding (`OnboardingFrame`).

### Page header

`PageShell` gives every dashboard page the same header: a title (`h1`), one line of description, and the page's primary action aligned opposite. Rules:

- One `h1` per page, in `PageShell`.
- One primary action per page. It is the ink `Button`. Other actions are `quiet` or `ghost`.
- The description is one short sentence.
- Use `maxWidth` for pages that are mostly a single column of text.

## Navigation

- Primary navigation is the side rail. Its items depend on the active goal type.
- Switching between a few views of the same page uses `Tabs`. `underline` is the quiet style for page-level views. `segmented` is for compact switches inside a section.
- Put `ListTools` above a list that can grow long. Keep the box on screen while something is typed in it, even if the list has become short, or the person cannot clear the search.
- Use `Pagination` for long lists. It says "Showing 11 to 20 of 34" and renders nothing when one page is enough.
- Menus use `Menu`. Use it for actions, not for choosing a form value. For form values use `Select`.

## Lists and tables

| Need | Use |
| --- | --- |
| A short list of items with a title, detail and trailing action | `RowList` and `RowListItem`. Rows are divided by hairlines. |
| Companies in a grid or as rows | `CompanyCardGrid` and `CompanyRowsTable`, switched from `CompaniesToolbar`. |
| Stages of a pipeline | `PipelineBoard`, `PipelineColumn`, `PipelineCard`. Each card has a stage menu so a move never requires drag and drop. |
| People by status | `PeopleLane`, `PeopleTable`, `PersonCard`. |
| Settings | `SettingRow` inside `SettingsPanel`. |

List rules:

- Truncate long titles and details with `truncate`, and set `min-w-0` on the flex child so truncation works.
- Put the identifying text first, then meta in `text-xs text-ink-muted`, then actions at the end.
- A selectable list uses `useSelection` and `BulkBar`.
- Stage and status are always a badge with a word, never colour alone.
- Controls that appear only on hover must also be reachable by keyboard focus, and must be always visible on touch devices.

## Cards

`Card` is the surface for a group of related content.

| Variant | Use |
| --- | --- |
| `default` | A standalone panel. A solid fill with a 1px ring, never a border. |
| `nested` | A well inside another card. Uses `surface-raised`. |
| `interactive` | A card that opens something. Lifts on hover and takes a stronger ring. |

Rules:

- Do not nest more than two levels. A card in a card uses `nested`.
- Padding comes from the `padding` prop, not from classes.
- An interactive card needs a real link or button inside it, so it can be reached by keyboard. The card's own hover effect is not the control.
- Inside the dashboard, `Card` renders flat (no ring) because of `.ui-quiet`. Use spacing and fill to separate content there.

## Forms

Built from `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `TagInput`, `PasswordInput`, `UrlInput`, `FileUpload` and `RepeatableList`.

- Every control sits in a `Field` with a visible label above it. Labels are 14px semibold. Do not use placeholder text as a label.
- Hints go below the control in `text-xs text-ink-muted`. State the constraint, not the obvious.
- Errors go below the control, in rose, semibold, `text-xs`, with `aria-live="polite"`. The control gets `aria-invalid="true"`.
- Mark the required rows with `RequiredTag` where the user cannot continue without them.
- Group long forms into sections with a `Section` or `ProfileSection` heading. `ProfileSectionNav` lets people jump between them.
- Save patterns:
  - Settings that apply at once use `Switch` and save on change.
  - Longer forms use a save bar (`ProfileSaveBar`, `ProductSaveBar`) that shows when there are unsaved changes.
- A password field is always `PasswordInput`.
- Submit buttons say what they do ("Save profile", "Send reset link"), not "Submit". While the request runs, set `loading` on the button.
- Do not clear what the person typed after an error.

## Dialogs and drawers

| Component | Use it when |
| --- | --- |
| `Modal` | A short, focused decision or small form: confirm, enter a key, name a goal. Centred, max width 28rem. On a phone it is a sheet at the bottom edge, full width and at most 85% of the screen high. |
| `Drawer` side `right` | Editing or reading beside the page: the message writer, a contact, the Ask panel. `wide` for a workspace with its own history rail. |
| `Drawer` side `left` | Navigation on small screens. |
| `Menu` | A short list of actions from a button. |

Rules:

- A dialog has a title (`Modal`) or a label (`Drawer`). It is exposed as `role="dialog"` with `aria-modal`.
- Escape and a click on the scrim close it. The scrim is the `scrim` token at 50%.
- Dialogs render in a portal at `<body>` so they are never clipped or buried by the stacking context of the place that opened them.
- A closed dialog renders nothing, so it cannot trap focus or be announced.
- Put the primary action last on the right, and a way out (Cancel) beside it.
- Do not open a dialog from inside a dialog.
- Prefer inline editing or a drawer over a modal for anything longer than a few fields.

## Notices and feedback

There is no global toast system. Feedback is inline, placed where the action happened.

| Need | Use |
| --- | --- |
| Result of an action (saved, failed) | `Notice` next to the control. Error is announced as an alert, others politely. `boxed` adds a tinted box. |
| Whole-page failure or missing setup | `PageNotice` (`isError` adds `role="alert"`). `SetupNotice` is the ready-made "finish onboarding" version. |
| Block in a page failed to load | `ErrorBlock` with a "Try again" button. |
| Something undoable | A notice with an undo action, as in `OutcomeUndoNotice`. |
| Background progress finished | A short, timed message. `ResearchStatusPill` shows one for 8 seconds when another company finishes. |

Rules:

- Say what happened and what to do next. See [Voice and content](voice-and-content.md).
- Errors use `role="alert"`. Status uses `role="status"`. Do not mark everything as an alert.
- Do not use a notice for something the person can already see.
- Reversible actions get an undo. Destructive ones that cannot be undone get a confirm step.

## Empty states

An empty state is a plain sentence and, when there is one, the next step.

| Component | Shape |
| --- | --- |
| `EmptyState` | A muted sentence inside a list or panel. Layout comes from `className`. |
| `EmptyBlock` | A dashed outline, a semibold title, one sentence, and an optional action. |
| `PageNotice` | A full-page card with a title, sentence and action. |
| `AbsenceNotice` | Explains why a company shows nobody: not collected, no team page, nobody listed, a failed run, or an opt-out. |

Distinguish the reasons for emptiness. "We did not look", "we looked and found nothing" and "the look failed" are three different messages. The people and dossier views already do this, and new views should too.

## Loading

| Duration or kind | Pattern |
| --- | --- |
| First load of a known layout | Skeleton that matches the final layout. `CompanyReportSkeleton`, `TodaySkeleton`, `IntegrationsSkeleton`. Skeleton blocks are `aria-hidden`; the container sets `aria-busy`. |
| Action in a button | `Button loading`. |
| Inline wait | `Spinner`, announced as "Working". |
| A background job with steps | `PipelineLoader`: `list` where the results will be, `strip` above results that are already there, `inline` for one line. `LiveSteps` wraps it for steps read from the API. Pass `working` when the page knows the job is still going, because between two steps every listed step is done. A failed step stays open with its reason. |
| A step list for one company's research | `ResearchSteps`. |
| Measured progress | `ProgressBar` with a `label`. |
| Upload or parse with no real percentage | `FileUpload` cycles honest phrases and shows an indeterminate bar. It does not fake a percentage. |

Skeletons use the `shimmer` animation, which fades opacity between 55% and 100%. It is not a moving gradient, so it is quiet and cheap.

## Long research runs

A research run on one company takes a while and has several parts. The UI shows real progress.

How it works in the code:

- `lib/research-runs.tsx` provides `ResearchRunsProvider`. The dashboard shell mounts it, so a run continues while you move between pages.
- The run is a stream of events from the API: a `phase` event, a `source` event (done, failed, not collected), a `step` event (running or done, with an optional count), then `complete` or `error`.
- If the stream drops, the client reconnects up to 6 times, 3 seconds apart. The server replays progress from the start, so the client never lets a finished step go back to running, and never rewinds the bar.
- Each phase stays on screen for at least 400ms so a cached run does not flash from empty to done. With reduced motion there is no such delay.
- Matching runs that research many companies are followed by polling (`lib/run-polling.ts`, `MatchProgressNotice`).

How it looks (`ResearchSteps`):

- A card on `surface-raised` with `role="status"` and `aria-live="polite"`.
- A heading "Researching" plus the domain in mono, and an elapsed-seconds timer in mono with `tabular-nums`. The timer is `aria-hidden`, so a screen reader is not interrupted every second.
- A vertical timeline of five steps: site, job board, facts, news, people. Each shows a dot (not started), a spinner (running) or a teal check (done). The connector line turns teal as steps finish.
- Each step has a running sentence ("Reading their website") and a done sentence with a count ("Read 6 pages", "Found 3 open roles"). Copy lives in `research-progress.ts`.
- Steps that find nothing say so plainly ("No recent news", "No team page listing people").
- If a run fails, show what failed and offer a retry. The error text comes from the API or from the client's own message ("Your session expired. Sign in again to run this.").

Rules for new long-running views:

1. Show the real steps the backend reports. Do not invent a percentage.
2. Make the container a live region (`role="status"`).
3. Let the person leave the page. The run belongs to the provider, not to the page.
4. Say how long it has been running.
5. Report partial results and partial failure. Do not hide a failed step.

## Data-heavy views: dossiers and evidence

The company report (`components/composed/dashboard/company-report/`) is the densest view. It follows these rules.

### Structure

- A hero band in the company's own monogram colour (`TintBand`), with white text that clears AA on every fill.
- An identity header with logo, name, domain and badges.
- A main column and an aside from `lg` up (`lg:grid-cols-3`, main spans two).
- One `Section` per topic: About, Highlights, Products, News, People, Open roles, Fitting roles, Who to contact, Notes.
- A "What we checked" panel (`DataQualityPanel`) at the end of the research content.

### Evidence and provenance

Each fact should say where it came from.

- `Provenance` gives a dot and a label: Verified, Public source, Possible signal, Inferred by IntroLee, You told us, Connected account, Unknown. Both parts always appear.
- Facts link to their source with `ExternalLink` or `TextLink external`, which opens a new tab.
- Inferred data is visually separate from sourced data (violet against teal), and its wording says it is inferred.
- If you show confidence, show it as a word, not a bare score.
- Dates use `formatDay` and `formatMonth` (see [Voice and content](voice-and-content.md)).

### Data quality panel

`DataQualityPanel` shows one pill per category with a status tag (found, uncertain, not found, not researched, failed). A pill opens a one-sentence reason in a region below it (`aria-expanded`, `aria-controls`). Steps that failed outright are listed under "did not finish". It renders nothing when there is nothing to report.

### Density

- Use `text-sm` for body and `text-xs` for meta. Use `text-base` with the `reading` width for long prose.
- Use `DataField` pairs in a `<dl>` for label and value data.
- Numbers that change or line up use `tabular-nums`.
- Show a short list with a "more" control, not a wall of rows.
- Keep tables scannable: left-align text, put the key column first, truncate with a title attribute or tooltip for the full value.

## Mobile

- Everything works at 320px wide. Stacked layouts first, columns from `lg`.
- Touch targets: below 640px, and on any touch screen, every `Button` size, `Tabs`, `Menu` trigger and row, `IconButton`, `Input` and `Select` is at least 44px tall. The smaller sizes are for a mouse. The primitives do this with the `touch` variant, so do not add `max-sm:h-11` at the call site. Use `touch:` for a control that is not a primitive.
- Text fields: 16px text at the same sizes (`touch:text-base`), because iOS zooms the page into any field with smaller text.
- `Tabs` stay on one line that scrolls sideways below 640px, and the chosen tab scrolls into view. Pass `phoneColumns` for a few tabs that should all be seen at once, in two or three equal columns.
- Filters: one search box and one Filters button in the page, with the number of filters that are on shown on the button. Use `ListTools` with `panel`, which puts the filters in a side panel. See [Page standards](page-standards.md).
- A board shows one stage at a time, picked from tabs that carry the counts (`BoardColumns` in Meet people). The Deals board in Find customers scrolls sideways instead, and can be read as a list.
- A bar held at the bottom sits above the tab bar: `bottom-tabbar`, or `bottom-over-tabbar` in Find customers when it would touch the raised Talk button. A bar at the very edge of the screen leaves room for the phone's home bar (`pb-safe`).
- A wide table scrolls inside its own container, or switches to cards. The page itself must not scroll sideways.
- Menus use a portal and flip near the bottom of the viewport, so they work in small windows.
