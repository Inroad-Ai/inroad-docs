# Components

This page describes the component library in `introlee-web/components`: how it is organised, the conventions every component follows, the states each one handles, and a catalogue of what exists. Check the catalogue before you build something new. For a whole page, start from [Page standards](page-standards.md).

## Two tiers

| Tier | Folder | Rule |
| --- | --- | --- |
| Primitives | `components/ui/` | Design-system parts: Button, Input, Card, Modal. The only components allowed to reference raw design tokens. They know nothing about the product's data. |
| Composed | `components/composed/` | Feature components, built out of primitives. They never hardcode a colour, spacing value or font size. They may know about data types and the API client. |

A composed component that needs a look the primitives cannot give it should get a new variant or prop on the primitive, not a one-off style. Add the token first if a value is missing.

Composed components are grouped by area:

| Folder | Contents |
| --- | --- |
| `composed/dashboard/` | App shell, sidebar, header, command palette, companies, people, pipeline board, company report, contact profile, integrations, research, settings, Today. |
| `composed/journeys/` | Screens specific to a goal type: job seeker, founder, meet people, messages, projects, explore. |
| `composed/auth/` | Sign in, sign up, magic link, email verification, password reset. |
| `composed/onboarding/` | The onboarding flow and its steps. |
| `composed/profile/` | Profile form sections and editors, resume, career arc. |
| `composed/career-arc/` | Career arc editors and review. |
| `composed/landing/` | Marketing page sections. |
| `composed/ask/` | The Ask panel and its provider. |
| `composed/progress/` | `LiveSteps`, the step list for background jobs. |
| `composed/screen/`, `composed/workspace/` | Shared screen blocks: empty and error blocks, page titles, bulk bar, two-pane layout. |
| `composed/legal/` | Terms and privacy page frame. |

## A second layer: the dashboard kit

The dashboard also uses a small class-based kit. `components/ui/kit.tsx` exports `Ic`, `Tag`, `Status`, `Pill`, `Btn`, `Av`, `Lm`, `Bar`, `Views` and `Section`, which render class names such as `.btn`, `.tag`, `.pill` and `.av` defined under `.dash` in `styles/dashboard.css`. Colours in that file come from tokens, but sizes are pixel values (for example a 34px button, a 22px tag).

Guidance for contributors:

- In new code, prefer the Tailwind primitives (`Button`, `Badge`, `Tabs`, `Card`). They follow the token rules.
- Use the kit only where the surrounding screen already does, so a page does not mix two button styles.
- Do not add new classes to `dashboard.css` with hardcoded colours. Use `rgb(var(--color-...))`.

## Naming

- Components are PascalCase and one component per file, named after the file: `Button.tsx` exports `Button`.
- Helpers that belong to a component sit beside it (`control-styles.ts`, `monogram.ts`, `icon-paths.ts`).
- Hooks live in `hooks/` and start with `use`. Pure formatting lives in `lib/format.ts`.
- Name a component for what it is, not where it appears: `StatusBadge`, not `PipelineHeaderThing`.
- Files inside `app/` routes use kebab-case.

## Props conventions

These patterns repeat across the primitives. Follow them in new components.

- **Variants are string unions with a default.** `variant?: "primary" | "quiet" | "ghost"` with `"primary"` as the default. Map each value to a class string in a `Record`, as `Button`, `Card`, `Badge` and `Tabs` do.
- **Sizes are `xs`, `sm`, `md`, `lg`.** `Button` is `xs` 28px, `sm` 32px, `md` 36px, `lg` 44px tall. Below 640px and on touch screens every size is 44px. Avatars and monograms use `xs` to `xl`.
- **Extend native props.** A control takes the props of the element it renders (`InputHTMLAttributes`, `ButtonHTMLAttributes`) and spreads the rest onto it.
- **`className` is for layout only.** Callers use it for margins and width. It is appended after the component's own classes. A few components send it to a wrapper rather than the control: `PasswordInput`, `UrlInput`, `Select`. That is stated in their comments.
- **Polymorphism by prop.** `Button` renders a Next `Link` when given `href`. `IconButton` does the same. `Card` takes `as` (`div`, `section`, `article`, `li`). `Eyebrow` takes `as` for the heading level.
- **Icon-only controls require a label.** `IconButton` has a required `label` prop that becomes `aria-label`.
- **Controlled components.** `Tabs`, `Switch`, `Chip`, `SelectableCard`, `ThemeToggle` and `Pagination` take their state from the parent (`activeId` and `onChange`, `checked` and `onChange`, `selected`). They hold none of their own.
- **Callbacks are named `onX`**, with the new value as the argument where there is one (`onChange(next)`).
- **Tone props use meaning words**: `tone="success"`, `tone="teal"`. See `Badge`, `Notice`, `ProgressBar`.
- **Data is typed.** Composed components take the types in `lib/types` or the generated API client, not loose objects.
- **Comments say why.** Follow `CLAUDE.md`: a comment records a constraint or a rejected approach, not what the code does.

## States

Every interactive component handles the states below. If you build a new one, cover them all.

| State | How it is handled | Where to look |
| --- | --- | --- |
| Rest | Token colours, 1px ring or border. | `Button`, `Card`. |
| Hover | A step darker fill or border. Buttons: primary `hover:bg-ink/85`, quiet `hover:bg-surface-raised`, ghost `hover:bg-ink/5`. Interactive cards lift 2px and take the stronger ring. | `Button.tsx`, `Card.tsx`. |
| Active (pressed) | Buttons move down 1px (`active:translate-y-px`). | `Button.tsx`. |
| Focus | Global 2px teal outline with 2px offset on `:focus-visible`. Text controls also show a teal ring at 30% and an `ink` border. | `app/globals.css`, `control-styles.ts`. |
| Disabled | 50% opacity. `pointer-events-none` on buttons, `cursor-not-allowed` on fields and tabs. The native `disabled` attribute is set. | `Button.tsx`, `control-styles.ts`. |
| Loading | `Button` takes `loading`: it disables the button, sets `aria-busy`, and swaps the icon for a spinner. `Spinner` is announced as "Working". Page loads use skeletons. | `Button.tsx`, `Spinner.tsx`, `Skeleton.tsx`. |
| Selected or on | `aria-pressed` for chips and selectable cards, `aria-selected` for tabs, `aria-checked` with `role="switch"` for switches, `aria-current="page"` for nav. | `Chip`, `Tabs`, `Switch`, `Pagination`. |
| Invalid | `aria-invalid="true"` turns the border rose and adds a rose ring. The message sits under the field in `Field`, announced with `aria-live="polite"`. | `control-styles.ts`, `Field.tsx`. |
| Empty | A short plain sentence, and where possible the next step. | `EmptyState`, `EmptyBlock`, `PageNotice`. |
| Error | `Notice tone="error"` (role `alert`), `ErrorBlock` with a retry button, `PageNotice isError`. | `Notice.tsx`, `Screen.tsx`, `PageNotice.tsx`. |
| Long-running | Skeletons for first load, `LiveSteps` or `ResearchSteps` for jobs, `ProgressBar` for measured progress. | See [Patterns](patterns.md). |

## Catalogue: primitives (`components/ui`)

| Component | Purpose | Key props |
| --- | --- | --- |
| `Avatar` | A person's initials on a monogram colour. Decorative; the name sits beside it. | `name`, `size` |
| `Badge` | Small label or status. | `tone` (amber, teal, rose, neutral, success, warning), `dot` |
| `Button` | Action or link. | `variant` (primary, quiet, ghost), `size`, `icon`, `iconPosition`, `loading`, `href` |
| `Card` | The soft elevated surface. | `variant` (default, nested, interactive), `padding`, `as` |
| `Checkbox` | Native checkbox in the ink colour. | Native props. Always pass a label. |
| `Chip` | Pill button, filled when chosen, dashed when it offers to add. | `selected`, `dashed` |
| `ChipRemove` | Small round x button that sits after a `Chip` to take it away. | `label` (the accessible name, like "Remove Law firms"), `onClick` |
| `Combobox` | Text field with a list of ideas that opens right under it and filters as you type. Arrow keys move, Enter picks, Escape closes. Typed text is always kept, so an idea is never required. With `onPick` it adds instead of filling: a picked idea, or the typed text on Enter, goes to `onPick` and the field clears. | `id`, `value`, `options`, `onChange`, `onPick`, `placeholder`, `invalid` |
| `CompanyLogo` | Company logo with a monogram fallback if the image fails. | `logoUrl`, `seed`, `size` |
| `DataField` | One read-only label and value pair, inside a `<dl>`. | `label`, children |
| `Diagram` | A flow or mind map drawn from Mermaid text and shown as an image. Loads on demand. | `code`, `label`, `alt`, `fallback` |
| `Drawer` | Edge-pinned panel; closes on Escape or backdrop click; locks body scroll; restores focus. | `open`, `onClose`, `label`, `side`, `wide` |
| `EmptyState` | A muted sentence for an empty list. | `className`, children |
| `Eyebrow` | Mono uppercase label, optional amber dot. | `as`, `dot` (static, live) |
| `Field` | Label, control, hint and error. | `label`, `hint`, `error`, `htmlFor`, `errorId` |
| `FileUpload` | Drop zone with idle, uploading, parsing, done and error states. | `accept`, `state`, `onSelect`, `onRetry`, `phases` |
| `IconButton` | Round icon-only button. | `label` (required), `href` |
| `Icons`, `icons/` | Inline SVG icon set. | `IconProps` |
| `Input` | Text input. | Native props |
| `LineChart` | Lines over time or any order. Hidden from assistive tech: show the figures as a table beside it. | `rows`, `series`, `format` |
| `ListTools` | The bar above a long list: find, filters, a way to clear them, list or table. | `find`, `filters`, `onClear`, `view`, `onView` |
| `Logo` | The mark, or mark plus wordmark. | `variant` (mark, full) |
| `Menu` | Dropdown of actions. Portal, flips near the viewport edge, arrow-key navigation. | `trigger`, `label`, `items`, `align`, `size`, `block` |
| `Modal` | Centred dialog, or a sheet at the bottom edge on a phone. Escape and backdrop close it. | `open`, `onClose`, `title` |
| `NodeField` | Canvas of nodes behind landing, auth and onboarding. Pauses off-screen and under reduced motion. | Types in `lib/node-field` |
| `Notice` | Short message about something that just happened. | `tone` (error, success, neutral), `boxed`, `size` |
| `Pagination` | "Showing 11 to 20 of 34" with previous, next and page numbers. | `page`, `pageCount`, `total`, `pageSize`, `onChange` |
| `PasswordInput` | Password with show and hide toggle. Used for every password field. | Native props except `type` |
| `PersonStageBadge` | Badge for a contact stage: Found, Contacted, Replied, Closed. | `stage` |
| `PieChart` | Parts of a whole. Hidden from assistive tech: list names and figures beside it. | `values` |
| `PipelineLoader` | Live progress of any job that takes a while. Each step as it is reported, what it found and how far along the job is. | `steps`, `heading`, `tagline`, `variant` (list, strip, inline), `working`, `startedAt`, `action` |
| `ProgressBar` | Thin filled track. Announced as a progressbar when given a label. | `value` (0 to 1), `tone`, `thick`, `pulse`, `label` |
| `Provenance` | Dot and words naming where a fact came from. | `kind`, `label` |
| `RepeatableList` | Add and remove rows of whatever the caller renders. | `items`, `onChange`, `newItem`, `addLabel`, `emptyLabel` |
| `RequiredTag` | Marks a row that must be filled to continue. | None |
| `Reveal` | Fade-in on scroll for landing sections. Respects reduced motion. | `as`, `axis`, `offset`, `delay` |
| `RowList`, `RowListItem` | Divided list rows with leading, title, detail, trailing. | `leading`, `title`, `detail`, `trailing` |
| `Section` | A titled group with an optional action. | `title`, `action` |
| `Select` | Native select with a custom arrow. | Native props |
| `SelectableCard` | A card or pill that behaves like a checkbox or radio. | `selected`, `onClick`, `compact` |
| `Skeleton` | Shimmering placeholder block. Hidden from assistive tech. | `className` for size |
| `Spinner` | Small spinner announced as "Working". | `label` |
| `Stat` | A large number with a caption. | `value`, `label` |
| `StatusBadge` | Badge for a pipeline stage: Researched, Contacted, Responded, Interviewing, Closed, Rejected. | `stage` |
| `StatusDot` | Coloured dot for idle, pending, done, failed. Renders no text. | `state` |
| `Switch` | On and off control that saves itself. `role="switch"`. | `checked`, `onChange`, `label` |
| `Tabs` | Tab strip only; the caller renders the panel. On a phone it is one line that scrolls sideways, or equal columns with `phoneColumns`. | `items`, `activeId`, `onChange`, `variant` (segmented, underline), `phoneColumns` (2, 3) |
| `TagInput` | Free-form tags. Enter or comma adds, Backspace on empty removes the last. | `value`, `onChange`, `placeholder` |
| `Textarea` | Multi-line input. | Native props |
| `TextLink` | Inline teal link. `external` opens a new tab. | `href`, `external` |
| `ThemeToggle`, `ThemeCycleButton` | Light, Dark, System control. Controlled. | `value`, `onChange` |
| `TintBand` | Band in a company's monogram colour, shading to a fixed dark. | `seed` |
| `UrlInput` | URL field with an open-in-new-tab button. | Native props |
| `kit` (`Ic`, `Tag`, `Status`, `Pill`, `Btn`, `Av`, `Lm`, `Bar`, `Views`, `Section`) | Dashboard class kit. See above. | Various |

## Catalogue: composed components (`components/composed`)

These are grouped by feature. Not every file is listed. Look in the folder for the full set.

| Component | Purpose |
| --- | --- |
| `PublicLayout` | Frame for public pages. |
| `ThemeControl`, `ThemeSync` | Theme control for every screen, and the sync that keeps `data-theme` current. |
| `dashboard/DashboardShell` | The app shell: side rail, top bar, content, command palette, providers. |
| `dashboard/PageShell` | Page header with title, description and primary action. |
| `dashboard/PageNotice`, `SetupNotice` | A whole-page empty or error state. |
| `dashboard/Sidebar`, `nav/` | Navigation items for each goal type. |
| `dashboard/command-palette/` | Keyboard-driven search and commands. |
| `dashboard/GoalSwitcher`, `ProductMenu`, `AccountMenu`, `ThemeMenu`, `NotificationBell` | Header and rail controls. |
| `dashboard/companies/` | Company toolbar, cards, rows table, empty state, stage menu, match progress. |
| `dashboard/company-report/` | The company dossier: hero band, identity, about, highlights, news, people, open roles, fitting roles, data quality, notes. |
| `dashboard/contact-profile/` | Contact header, fields, engagement history, outreach composer and drafts. |
| `dashboard/people/`, `pipeline/` | People board and table, pipeline board, columns and cards. |
| `dashboard/research/` | Research workspace, step timeline, match scans, elapsed timer. |
| `dashboard/integrations/` | Connector cards, API key modal, model assignments. |
| `dashboard/settings/` | Setting rows, toggles, notification matrix, sending mode. |
| `dashboard/today/` | Today dashboard, moves, funded companies, pipeline, skeleton. |
| `journeys/` | Goal-specific screens: job seeker, founder, meet people, messages, projects. |
| `progress/LiveSteps` | Step-by-step status for a background job. |
| `screen/Screen` | `EmptyBlock`, `ErrorBlock` and related screen states. |
| `workspace/` | `PageTitle`, `TwoPane`, `BulkBar`, `ComingSoon`, `Claim`. |
| `auth/` | Auth forms, split layout, email entry, Google sign in. |
| `onboarding/` | Onboarding frame and steps. |
| `profile/` | Profile form sections, editors, resume manager, save bar. |
| `landing/` | Marketing sections: Hero, HowItWorks, Faq, Footer, Nav. |
| `ask/` | Ask panel, provider and button. |

## Building a new component

1. Search the catalogue. Extend an existing primitive before adding a new one.
2. Put design-system pieces in `ui/` and feature pieces in `composed/`.
3. Use token classes only. No hex, no arbitrary pixel values, no inline fonts.
4. Cover the states table: rest, hover, focus, disabled, loading, empty, error as they apply.
5. Give it a role, a name and keyboard behaviour. See [Accessibility](accessibility.md).
6. Test in light and dark, and at 320px wide.

## Known inconsistencies

- `rounded-md` appears in about 130 places (`Menu`, `Screen`, `LiveSteps`, many composed files). It is Tailwind's default 6px radius, not a token. The token scale is `rounded-sm`, `rounded-nest`, `rounded-card` and `rounded-full`. New code should use the tokens.
- `Section` exists twice: `ui/Section` (a plain titled group) and `Section` in `ui/kit` (used by the dashboard). Check the import.
