# Design tokens

Source of truth: `inroad-web/styles/tokens.css`. This doc explains what's in
there and why. If the two ever disagree, the CSS file is right and this doc
is stale — fix the doc.

## Where this fits

The brand direction moved from "editorial, sharp-cornered, closer to a
printed page" to a warm, rounded SaaS look — cream page, white cards, a
gold-orange accent, soft shadows, pill buttons and badges. That's a
deliberate call, not a drift: job seekers using this product expect it to
feel like a modern product they trust with their job search, not a print
document. The token *names* didn't change (`ink`, `paper`, `amber`, `teal`,
etc.) — only the values, plus new `--radius-full` and `--shadow-card` tokens
— so no component had to be rearchitected, only restyled.

## 1. Color

### Raw palette

Four families: ink, paper, amber, teal. Everything else (success/error/
warning) is a restrained, desaturated color that still reads like it belongs
on cream paper, not a system alert color lifted from a design system meant
for dark dashboards.

| Token | Hex | Role |
|---|---|---|
| `--color-ink` | `#2B211D` | Primary text. Warm near-black. |
| `--color-ink-muted` | `#6B5F57` | Secondary text — captions, timestamps, helper copy. |
| `--color-paper` | `#FAF6F1` | Page background. Warm cream, not `#FFFFFF` — flat white reads clinical, this reads like a well-lit product. |
| `--color-surface` | `#FFFFFF` | Card/panel background. Pure white against cream paper is how "content" separates from "page." |
| `--color-surface-raised` | `#F3ECE3` | Hover/active background for surfaces and secondary buttons. |
| `--color-line` | `#ECE3D6` | Borders. Warm grey-tan, visible on both paper and surface without being loud. |
| `--color-signal-amber` | `#F2A91C` | Primary accent. Gold-orange — this is the CTA color. |
| `--color-signal-amber-hover` | `#D98F0F` | Amber, darkened for hover/active on primary buttons. |
| `--color-signal-amber-subtle` | `#FDECC9` | Light amber tint for badges/highlight backgrounds. |
| `--color-signal-teal` | `#2B766E` | Secondary accent. Links, secondary actions, focus rings. |
| `--color-signal-teal-hover` | `#205850` | Teal, darkened for hover/active. |
| `--color-signal-teal-subtle` | `#E3F0EE` | Light teal tint for badges/highlight backgrounds. |
| `--color-muted-rose` | `#A8453A` | Error. A brick red, not a saturated system red — it still sits in the warm family. |
| `--color-muted-rose-subtle` | `#F5E2DF` | Error banner/badge background. |
| `--color-success` | `#416A50` | Success. Muted forest green. |
| `--color-success-subtle` | `#E6EEE8` | Success banner/badge background. |
| `--color-warning` | `#7E5710` | Warning. Dark ochre — deliberately distinct from amber (which is already the primary CTA color and would be confusing doubled as a warning). |
| `--color-warning-subtle` | `#F4EAD6` | Warning banner/badge background. |

All text-on-background pairings above should be checked against WCAG AA
(4.5:1 for normal text) whenever a raw value changes — the ink/paper and
amber/ink (button label) pairings especially, since amber moved lighter and
more saturated in this pass.

### Semantic aliases

These are what components should reach for when the choice is about role,
not palette family — e.g. "the page background" rather than "paper
specifically."

| Semantic token | Maps to |
|---|---|
| `--color-bg` | `--color-paper` |
| `--color-surface` | (raw, see above) |
| `--color-text-primary` | `--color-ink` |
| `--color-text-secondary` | `--color-ink-muted` |
| `--color-border` | `--color-line` |
| `--color-accent-primary` | `--color-signal-amber` |
| `--color-accent-secondary` | `--color-signal-teal` |
| `--color-success` | (raw, see above) |
| `--color-error` | `--color-muted-rose` |
| `--color-warning` | (raw, see above) |

No orphan colors: every alias above resolves to a value in the ink / paper /
amber / teal / success / error / warning table. Nothing introduces a new hue.

## 2. Type

The native system UI face (San Francisco on macOS, Segoe UI on Windows, the
platform default elsewhere) is the typeface everywhere — navigation,
controls, labels, research findings, outreach drafts, form helper text, and
every marketing heading including the landing-page hero. `--font-display`
and `--font-body` resolve to the same stack; the split exists so a future
change to one doesn't require touching the other, not because they differ
today. There is no separate marketing/editorial typeface — a prior draft of
this doc described one (DM Sans / DM Serif Display) that was never actually
loaded in `app/layout.tsx`, so it never shipped.

| Token | Size | Line-height | Typical use |
|---|---|---|---|
| `--text-xs` | 0.75rem / 12px | 1.4 | Eyebrows, timestamps, status labels |
| `--text-sm` | 0.875rem / 14px | 1.5 | Nav links, button labels, form labels, small body copy |
| `--text-base` | 1rem / 16px | 1.6 | Default body copy |
| `--text-lg` | 1.125rem / 18px | 1.6 | Lead paragraphs, card summaries |
| `--text-xl` | 1.375rem / 22px | 1.3 | H4, small section headings |
| `--text-2xl` | 1.75rem / 28px | 1.25 | Product cards, marketing H3 |
| `--text-3xl` | 2.25rem / 36px | 1.15 | Marketing H2 |
| `--text-4xl` | 3rem / 48px | 1.1 | Marketing H1 |
| `--text-5xl` | 3.5rem / 56px | 1.05 | Large marketing headline |
| `--text-hero` | 52px–76px | 1.02 | Landing-page hero only |

Body text (`text-base`, `text-lg`) gets a taller line-height (1.6) because
the system face is carrying paragraphs. Headings get tighter line-heights
because they're short — a loose line-height on a one-line heading just looks
like a mistake.

If the product ever wants a distinct marketing typeface again, add it as a
real `next/font/google` import in `app/layout.tsx` first, then document it
here — not the other way around.

### Font weight tokens

| Token | Value | Notes |
|---|---|---|
| `--font-weight-sans-regular` | 400 | Body copy default. |
| `--font-weight-sans-medium` | 500 | Emphasis within body copy, form labels, eyebrow labels. |
| `--font-weight-sans-semibold` | 600 | Card titles, button labels. |
| `--font-weight-sans-bold` | 700 | Strong emphasis only. |

## 3. Spacing

4px base unit, matching Tailwind's default spacing scale exactly — 1 = 4px,
2 = 8px, 3 = 12px, 4 = 16px, 6 = 24px, 8 = 32px, 12 = 48px, 16 = 64px,
24 = 96px. Because this already matches Tailwind's defaults one-to-one,
`tailwind.config.ts` doesn't need a `spacing` override; it inherits directly.
The CSS custom properties in `tokens.css` exist so components that need
spacing in raw CSS (not a Tailwind class — SVG viewBox math, canvas layout,
that kind of thing) have the same scale to pull from instead of inventing
pixel values inline.

## 4. Component states

### Button

- **Primary** — `bg: --color-accent-primary` (amber), `text: --color-ink`
  (dark text on amber reads better than white-on-amber at this saturation).
  Hover: `--color-signal-amber-hover` plus `--shadow-card` for a slight lift.
  Disabled: amber at reduced opacity (~40%), `cursor: not-allowed`.
  Focus: 2px outline in `--color-accent-secondary` (teal), offset 2px —
  matches the existing global `:focus-visible` rule, so focus states read
  consistently whether you're on a button, link, or input.
- **Secondary (quiet)** — `bg: --color-surface`, `border: --color-border`,
  `text: --color-text-primary`. Hover: border becomes
  `--color-accent-secondary` (teal), text follows. Disabled: text/border at
  reduced opacity. Focus: same teal outline as primary.
- **Label weight** — semibold (`--font-weight-sans-semibold`, 600), matching
  the type table above. Medium (500) reads too light on a pill this size.
- **Size** — `size="md"` (default, `px-6 py-3.5`) for primary calls to
  action; `size="sm"` (`px-5 py-2.5`) for secondary/inline actions — save,
  load more, re-run, expand/collapse. Both keep `text-sm`. This is the only
  sanctioned way to shrink a button; a call site should never override
  padding via `className`, that's how three near-duplicate ad-hoc sizes
  (`px-4 py-2`, `px-5 py-2.5`, `px-5 py-3`) crept into the app before this
  prop existed.

### Input

- **Default** — `bg: --color-surface`, `border: --color-border`,
  `text: --color-text-primary`.
- **Focus** — `border: --color-accent-secondary`, plus a subtle ring:
  `box-shadow: 0 0 0 3px` of teal at low opacity (use the
  `--color-signal-teal-subtle` tint, not a raw alpha hack). No border-color
  jump on top of a ring — pick one focus signal, not both fighting for
  attention.
- **Error** — `border: --color-error`, background tinted with
  `--color-muted-rose-subtle` so the state is visible even before you read
  the error text.
- **Disabled** — `bg: --color-surface-raised`, text at reduced opacity,
  `cursor: not-allowed`.

### Card

`bg: --color-surface` (white), `border: --color-border` (the warm grey-tan
line), `shadow: --shadow-card` — a soft ambient lift, not the old
no-shadow-by-default rule. On a cream page, a white card with a hairline
border and a soft shadow reads as a modern SaaS surface, which is now the
intended feel. Reserve `--shadow-overlay` (heavier) for content that's
actually floating above the page — modals, dropdowns, the hero preview
panel.

## 5. Border radius and elevation

**Direction: soft, rounded.** Buttons and badges are fully pill-shaped
(`--radius-full`); cards, panels, and inputs use a rounded scale that reads
as friendly and modern rather than sharp/print. This intentionally reverses
the earlier "no radius-full, nothing needs a pill" rule from the editorial
pass — the product's actual audience expects a SaaS-familiar shape language.

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8px | Inputs, small chips. |
| `--radius-md` | 14px | Cards, panels, selectable cards. |
| `--radius-lg` | 20px | Large surfaces — hero preview panel, big feature cards. |
| `--radius-full` | 999px | Buttons, badges, progress bars — anything pill-shaped. |

**Shadows: two tiers, warm-tinted.** Both shadow tokens use ink at low
opacity, not pure black — a black shadow on a warm cream page looks like a
mistake, a slightly muddy edge instead of a clean drop.

| Token | Value | Use |
|---|---|---|
| `--shadow-card` | `0 1px 2px rgba(43,33,29,0.04), 0 8px 24px -8px rgba(43,33,29,0.1)` | Everyday card elevation. |
| `--shadow-overlay` | `0 1px 2px rgba(43,33,29,0.12), 0 8px 20px -6px rgba(43,33,29,0.16), 0 24px 48px -12px rgba(43,33,29,0.12)` | Modals, dropdowns, anything floating above the page. |

## 6. Motion

Motion is part of the design system, not a decorative layer added after a
screen is complete. Use it to explain hierarchy, show a product process, or
confirm an interaction. Do not make every section use the same fade-up.

| Token | Value | Use |
|---|---|---|
| `--motion-duration-fast` | 160ms | Button, icon, and small hover feedback. |
| `--motion-duration-base` | 360ms | Accordion and ordinary state changes. |
| `--motion-duration-slow` | 640ms | Section-level product storytelling. |
| `--motion-ease-emphasized` | `cubic-bezier(0.16, 1, 0.3, 1)` | Landing-page entrances and product motion. |
| `--motion-ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Neutral state changes. |

Use the shared values in `inroad-web/lib/landing-motion.ts` for Framer Motion
components. That module also centralizes viewport defaults and reduced-motion
handling. A component may use a unique sequence — for example, bars filling,
cards assembling, or an accordion opening — but should not invent a new easing
curve or timing scale. Every motion implementation must work when the visitor
has enabled `prefers-reduced-motion`: essential content is immediately visible
and interactive, with decorative movement removed.

## 7. Icons

`inroad-web/components/ui/Icons.tsx` holds a small set of hand-drawn icons
(chevrons, grid, search, and similar) built on a 16-unit grid with
`currentColor` stroke, so an icon always matches the color of the row it
sits in. These predate `lucide-react` being added to the project and are not
being migrated — they work, and re-drawing working icons has no payoff.

For any new icon, use [`lucide-react`](https://lucide.dev) instead of
hand-drawing another custom SVG. It is already a dependency of
`inroad-web`. Set `strokeWidth={1.5}` and size via `className="h-4 w-4"` (or
whatever the surrounding row uses) to keep new icons visually consistent
with the existing hand-drawn set; Lucide's default stroke (2) and grid (24)
read slightly heavier than `Icons.tsx`'s icons if left unset side by side
with them.

Don't add a new hand-drawn icon to `Icons.tsx` unless Lucide's set doesn't
have a reasonable match, that's the one case where hand-drawing is still the
right call.
