# Design tokens

Source of truth: `inroad-web/styles/tokens.css`. This doc explains what's in
there and why. If the two ever disagree, the CSS file is right and this doc
is stale — fix the doc.

## Where this fits

Before this, `inroad-web` was scaffolded dark: `ink` was the page background,
`paper` was the text color, `color-scheme: dark` in `globals.css`. That was a
placeholder direction. The actual brand is light, warm, editorial — closer to
a printed page than a SaaS dashboard. This doc flips the semantics (ink is
now text, paper is now background) but keeps the same token *names*, because
every component already written (`Button`, `Badge`, `Input`, `StatusDot`,
`Hero`, `Nav`, `Footer`, the dashboard cards) references them by name.

That means: this pass updates `tokens.css` and `tailwind.config.ts` only.
`app/layout.tsx` still has `bg-ink text-paper` on the body and
`color-scheme: dark` in `globals.css` — both now backwards for a light theme.
Those are component-layer fixes, out of scope here (tokens only, per the
brief), but they're the very next thing that needs to happen before any page
renders correctly again.

## 1. Color

### Raw palette

Four families: ink, paper, amber, teal. Everything else (success/error/
warning) is a restrained, desaturated color that still reads like it belongs
on cream paper, not a system alert color lifted from a design system meant
for dark dashboards.

| Token | Hex | Role |
|---|---|---|
| `--color-ink` | `#1C1A17` | Primary text. Near-black but warm (a touch of brown in it), not a cold `#000`. |
| `--color-ink-muted` | `#6E6659` | Secondary text — captions, timestamps, helper copy. 5.0:1 contrast on paper. |
| `--color-paper` | `#F6F1E7` | Page background. Warm cream, not `#FFFFFF` — flat white reads clinical, this reads like stock. |
| `--color-surface` | `#FFFFFF` | Card/panel background. Pure white *is* used here, deliberately: a white card on a cream page is how the contrast between "content" and "page" gets established without a shadow. |
| `--color-surface-raised` | `#F1EBDD` | Hover/active background for surfaces and secondary buttons — a shade darker than paper, not lighter, since we're already near the top of the lightness range. |
| `--color-line` | `#DED6C4` | Borders. Warm grey-tan, visible on both paper and surface without being loud. |
| `--color-signal-amber` | `#D97F1E` | Primary accent. Warm amber, not a corporate orange — this is the CTA color. |
| `--color-signal-amber-hover` | `#B8690F` | Amber, darkened for hover/active on primary buttons. |
| `--color-signal-amber-subtle` | `#FBEBD5` | Light amber tint for badges/highlight backgrounds. |
| `--color-signal-teal` | `#2B766E` | Secondary accent. Links, secondary actions, focus rings. |
| `--color-signal-teal-hover` | `#205850` | Teal, darkened for hover/active. |
| `--color-signal-teal-subtle` | `#E3F0EE` | Light teal tint for badges/highlight backgrounds. |
| `--color-muted-rose` | `#A8453A` | Error. A brick red, not a saturated system red — it still sits in the warm family. |
| `--color-muted-rose-subtle` | `#F5E2DF` | Error banner/badge background. |
| `--color-success` | `#416A50` | Success. Muted forest green. |
| `--color-success-subtle` | `#E6EEE8` | Success banner/badge background. |
| `--color-warning` | `#7E5710` | Warning. Dark ochre — deliberately distinct from amber (which is already the primary CTA color and would be confusing doubled as a warning). |
| `--color-warning-subtle` | `#F4EAD6` | Warning banner/badge background. |

All text-on-background pairings above were checked against WCAG AA
(4.5:1 for normal text): ink-muted/paper (5.0:1), amber/ink for button
labels (5.8:1), teal/paper for links (4.8:1), rose/paper (5.2:1),
success/paper (5.5:1), warning/paper (5.7:1). If any raw value changes,
recheck contrast before shipping.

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

Fragment Mono for headings and UI labels (nav, buttons, eyebrows, badges) —
the deliberate technical/editorial note. Public Sans for body copy — it's
what carries paragraphs of research findings and outreach drafts, and needs
to stay readable at small sizes over long reading sessions.

**Weight availability, checked, not assumed:** Fragment Mono ships one
weight, 400 (regular) — there is no bold cut. Don't reference
`font-weight: 700` on anything set in Fragment Mono; emphasis in mono text
has to come from size, color, or letter-spacing, not weight. Public Sans is
a variable font loaded via `next/font` with its full weight range available,
so 400/500/600/700 are all real.

| Token | Size | Line-height | Font | Typical use |
|---|---|---|---|---|
| `--text-xs` | 0.75rem / 12px | 1.4 | Fragment Mono | Eyebrows, timestamps, status labels |
| `--text-sm` | 0.875rem / 14px | 1.5 | Fragment Mono (UI) / Public Sans (body) | Nav links, button labels, form labels / small body copy |
| `--text-base` | 1rem / 16px | 1.6 | Public Sans | Default body copy |
| `--text-lg` | 1.125rem / 18px | 1.6 | Public Sans | Lead paragraphs, card summaries |
| `--text-xl` | 1.375rem / 22px | 1.3 | Fragment Mono | H4, small section headings |
| `--text-2xl` | 1.75rem / 28px | 1.25 | Fragment Mono | H3, card titles |
| `--text-3xl` | 2.25rem / 36px | 1.15 | Fragment Mono | H2, section headings |
| `--text-4xl` | 3rem / 48px | 1.1 | Fragment Mono | H1, hero headline |

Body text (`text-base`, `text-lg`) gets a taller line-height (1.6) because
Public Sans is carrying paragraphs. Headings get tighter line-heights
because Fragment Mono headings are short — a loose line-height on a one-line
heading just looks like a mistake.

### Font weight tokens

| Token | Value | Notes |
|---|---|---|
| `--font-weight-mono-regular` | 400 | The only weight Fragment Mono has. |
| `--font-weight-sans-regular` | 400 | Body copy default. |
| `--font-weight-sans-medium` | 500 | Emphasis within body copy, form labels. |
| `--font-weight-sans-semibold` | 600 | Card titles set in Public Sans (rare — most titles are mono). |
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
  Hover: `--color-signal-amber-hover`. Active: same as hover, no additional
  darkening — this isn't a product that needs heavy tactile feedback.
  Disabled: amber at reduced opacity (~40%), `cursor: not-allowed`.
  Focus: 2px outline in `--color-accent-secondary` (teal), offset 2px —
  matches the existing global `:focus-visible` rule, so focus states read
  consistently whether you're on a button, link, or input.
- **Secondary** — `bg: --color-surface`, `border: --color-border`,
  `text: --color-text-primary`. Hover: border becomes
  `--color-accent-secondary` (teal), text follows. Disabled: text/border at
  reduced opacity. Focus: same teal outline as primary.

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
line), **no shadow**. On a cream page, a white card with a hairline border
already separates itself from the background — a drop shadow on top of that
reads as SaaS-dashboard chrome, which is the opposite of the editorial,
printed-page feel this product wants. Reserve shadows for content that's
actually floating above the page in a way a border can't communicate (see
Elevation below).

## 5. Border radius and elevation

**Direction: sharp-cornered, editorial.** The component code already leans
this way (`rounded-sm` throughout Button/Card/Input/Badge) — this doc makes
it the explicit, documented rule rather than an accident of what got typed
first. Pill-shaped buttons or heavily rounded cards read as marketing-site
SaaS; tight corners read as print/document, which fits a product about doing
research homework properly.

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 2px | Default — buttons, inputs, cards, badges. |
| `--radius-md` | 4px | Larger containers — modals, panels. |
| `--radius-lg` | 6px | Rare — only for large surfaces that would look severe at 2px. |

No `radius-full`. Nothing in this product's surface area needs a pill or a
circle-cropped button.

**Shadows: avoided by default, one exception.** Borders plus the
paper/surface contrast do the elevation work everywhere a card or panel sits
on the page. The one place a border genuinely can't communicate "this is
above everything else" is a modal or dropdown floating over other content —
for those, and only those, use:

| Token | Value |
|---|---|
| `--shadow-overlay` | `0 8px 24px -4px rgba(28, 26, 23, 0.18)` |

Note the shadow color is a warm near-black (`#1C1A17` — the ink token) at low
opacity, not a pure black shadow — a black shadow on a warm cream page looks
like a mistake, a slightly muddy edge instead of a clean drop.
