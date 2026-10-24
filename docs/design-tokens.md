# Design tokens

Source of truth: `inroad-web/styles/tokens.css`. This doc explains what's in
there and why. If the two ever disagree, the CSS file is right and this doc
is stale — fix the doc.

## Where this fits

The design direction is **Cinema**, chosen by the founder from ten clickable
directions in October 2026 (see `project-overview.md`, build log). Cinema is
night-first: a near-black warm page, solid "soft elevated" cards separated by
shadow rather than borders, the same gold-amber CTA, DM Sans set tight for
headings and DM Mono for eyebrows and data. Daylight is a full second theme,
not an afterthought, built from the earlier cream-and-white palette.

The token *names* did not change (`ink`, `paper`, `surface`, `amber`, `teal`,
etc.), only their values, so components were restyled rather than
rearchitected. New tokens were added only where the system needed them
(`ink-faint`, glows, card/pop/nest shadows, card/nest radii, mono font,
display tracking).

## 1. Themes

Two themes, same token names, two sets of values:

- **Night** is declared on `:root` and is the default.
- **Daylight** overrides the colour and elevation tokens under
  `[data-theme="light"]`.

The user picks Light, Dark or System. With no stored choice the preference is
**Dark**. The choice is stored in `localStorage` (`inroad:theme`, via
`lib/theme/theme-store.ts`). A tiny inline script in `app/layout.tsx`'s
`<head>` (`lib/theme/theme-init-script.ts`) resolves it and sets
`data-theme` on `<html>` before first paint, so there is no flash.
`components/composed/ThemeSync.tsx`, mounted in the root layout, keeps the
attribute in step with later changes and the OS setting on **every route
group** (marketing, auth, onboarding, dashboard). If storage is blocked the
script sets nothing and `:root` gives night.

Components read and change the theme only through `hooks/useTheme`
(`preference`, `resolved`, `setPreference`). `ui/ThemeToggle` is the
controlled Light/Dark/System segmented control (`value`, `onChange`,
`compact`); `composed/dashboard/ThemeMenu` is the header's dropdown version.
Both share `THEME_OPTIONS` from `ui/ThemeToggle`.

## 2. Color

Values are stored as `"R G B"` triplets so Tailwind opacity modifiers work
(`bg-ink/5`, `border-ink/15`). Fields, hover washes and input borders use
those modifiers on `ink` rather than extra tokens: `bg-ink/5` is the field
fill, `bg-ink/10` its focus or hover, `border-ink/15` a control border. That
is what the Cinema mockup's translucent `--field` and `--line-2` values
resolve to in both themes.

| Token | Night | Daylight | Role |
|---|---|---|---|
| `--color-ink` | `#F4ECE2` | `#2B211D` | Primary text. |
| `--color-ink-muted` | `#A09284` | `#6B5F57` | Secondary text, captions, labels. |
| `--color-ink-faint` | `#94877A` | `#786C62` | Quietest text that still clears AA on every surface: meta, hints, placeholders. |
| `--color-paper` | `#0E0C0B` | `#FAF6F1` | Page background. |
| `--color-surface` | `#1A1715` | `#FFFFFF` | Card fill. |
| `--color-surface-raised` | `#24201D` | `#F7F2EB` | A card nested inside a card; selected segment backgrounds. |
| `--color-line` | `#2C2723` | `#ECE4DA` | Hairline dividers inside cards and tables. Cards have no border. |
| `--color-signal-amber` | `#F2A91C` | `#F2A91C` | Primary accent, the CTA. |
| `--color-signal-amber-hover` | `#FFC65A` | `#F7BC4A` | Amber lightened on hover, both themes. |
| `--color-signal-amber-subtle` | `#362911` | `#FDEED2` | Amber tint behind badges and selected option cards. |
| `--color-signal-teal` | `#6DBEB4` | `#2B766E` | Secondary accent: links, done states, focus ring. |
| `--color-signal-teal-hover` | `#8FD0C7` | `#205850` | Teal hover. |
| `--color-signal-teal-subtle` | `#1E302D` | `#E3F0EE` | Teal badge background. |
| `--color-muted-rose` | `#E99382` | `#A9442F` | Error. |
| `--color-muted-rose-subtle` | `#382420` | `#F7EAE7` | Error background. |
| `--color-success` | `#93CFA0` | `#2D7443` | Success. |
| `--color-success-subtle` | `#223226` | `#E6F0E9` | Success background. |
| `--color-warning` | `#D6AA52` | `#7E5710` | Warning ochre, kept distinct from the amber CTA. |
| `--color-warning-subtle` | `#342A16` | `#F4EAD6` | Warning background. |
| `--color-on-amber` | `#2B211D` | `#2B211D` | Text on amber; fixed so it never flips light. |
| `--color-scrim` | `#080605` | `#6A605B` | Modal/drawer backdrop, used at 50%. |
| `--color-chalk` | `#FFFFFF` | `#FFFFFF` | Fixed white: monogram letters and the tile behind company logos. |
| `--color-monogram-1…6` | fixed | fixed | Company monogram fills (teal, slate, violet, brick, umber, forest). Chalk on each clears AA. |
| `--color-node` / `-node-fit` / `-node-core` | warm white / amber / cream | umber / deep amber / deep amber | `NodeField` canvas colours. |

**Semantic aliases** still in use: `--color-text-primary` (ink),
`--color-text-secondary` (ink-muted), `--color-error` (muted-rose),
`--color-error-subtle`. Unused aliases (`bg`, `border`, `accent-*`) were
removed.

**Contrast.** Every text/background pair the UI uses clears WCAG AA (4.5:1)
in both themes, including ink-faint on surface-raised (4.6 night, 4.6 day),
teal on teal-subtle (6.4 / 4.6), on-amber on amber (7.8). Re-check whenever
a value changes.

**Glows** are effects, like shadows, so they carry their own alpha:
`--glow-amber` (amber 30%), `--glow-teal` (teal 17% night, 11% day),
`--glow-ember` (orange 16%). Tailwind exposes them as radial washes:
`bg-glow-amber`, `bg-glow-teal`, `bg-glow-ember` on a positioned, blurred
div.

## 3. Type

DM Sans (variable) for everything readable, DM Mono 400/500 for eyebrows,
badges, data and meta. Both load through `next/font/google` in
`app/layout.tsx` and are self-hosted at build time; `--font-display`,
`--font-body` and `--font-mono` in tokens.css wrap the next/font variables
with system fallbacks. Tailwind: `font-display`, `font-sans`, `font-mono`.

**Display headings** are the Cinema signature: DM Sans 600, tracking
`-0.045em` (`tracking-display`), line-height `0.98` (`leading-display`).
Card and modal titles use `tracking-heading` (`-0.025em`).

**Eyebrows** use the `.utility-label` class (in `globals.css`), which
`ui/Eyebrow` and `ui/Badge` build on: DM Mono 500, 11.5px
(`--text-eyebrow-size`), uppercase, `tracking-utility` (`0.06em`).

| Token | Size | Line-height | Typical use |
|---|---|---|---|
| `--text-2xs` | 11px | 1.3 | Chart axis labels, inline tags |
| `--text-eyebrow` | 11.5px | 1.2 | Eyebrows, badges, table headers |
| `--text-xs` | 12px | 1.4 | Hints, errors, meta |
| `--text-sm` | 14px | 1.5 | Buttons, labels, small body |
| `--text-base` | 16px | 1.6 | Body, inputs |
| `--text-lg` | 18px | 1.6 | Lead paragraphs |
| `--text-xl` | 22px | 1.3 | Small headings, the wordmark |
| `--text-2xl` | 28px | 1.25 | Card and modal titles |
| `--text-3xl` | 36px | 1.15 | Section headings |
| `--text-4xl` | 48px | 1.1 | Page headings |
| `--text-hero` | 42–86px | 0.98 | Landing hero only |

| Weight token | Value | Use |
|---|---|---|
| `--font-weight-sans-regular` | 400 | Body. |
| `--font-weight-sans-medium` | 500 | Inputs, eyebrows, data values. |
| `--font-weight-sans-semibold` | 600 | Labels, headings, tabs, menu items. |
| `--font-weight-sans-bold` | 700 | Buttons and badges. |

## 4. Spacing

Tailwind's default 4px scale, inherited without an override. tokens.css
keeps only `--space-2` and `--space-3`, the two values raw CSS in
`globals.css` actually reads; add another here the day raw CSS needs it.

## 5. Radius and elevation: the card system

**Soft elevated.** A card is a solid fill (`surface`) with no border,
separated from the page by layered shadow alone. Anything inside a card
(a summary box, a list row, an option card) is a nested card: `surface-raised`
fill, smaller radius, usually no shadow. Interactive cards lift 2px and take
the hover shadow. `ui/Card` implements all three (`variant`: `default`,
`nested`, `interactive`).

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8px | Tags inside inputs. |
| `--radius-nest` | 10px | Nested cards, inputs, menu items, monogram tiles. |
| `--radius-card` | 14px | Cards, modals, menus, drawers. Tailwind `rounded-card`; `rounded-md` is the same radius. |
| `--radius-lg` | 20px | Large legacy surfaces still on it. |
| `--radius-full` | 999px | Buttons, badges, segmented controls, pills. |

Shadows are pure black at night (higher alpha, because a dark card on a dark
page needs more to separate) and warm ink by day. At night `card`, `card-hover`
and `pop` add a 1px inset top highlight so the card's edge doesn't dissolve
into the page.

| Token | Use |
|---|---|
| `--shadow-card` | Every card. |
| `--shadow-card-hover` | Interactive card on hover. |
| `--shadow-pop` | Anything floating: modal, menu, drawer, hero preview. |
| `--shadow-nest` | Small raised things inside a card: selected segment, file row. |
| `--shadow-amber` / `-hover` | The primary button's amber glow and lit top edge. |

## 6. Component states

- **Button** (`ui/Button`): `primary` is an amber pill with on-amber text and
  the amber shadow, lightening on hover; `quiet` is the secondary, an
  `ink/5` pill with an `ink/15` border; `ghost` is text-only with a wash on
  hover. Sizes `sm` (36px), `md` (44px), `lg` (48px). `icon` +
  `iconPosition` add an icon; `loading` disables it and shows a spinner.
  Disabled is 50% opacity.
- **Inputs** (`Input`, `Textarea`, `Select`, `TagInput`, `PasswordInput`,
  `UrlInput`) share `ui/control-styles.ts`: `ink/5` fill, `ink/15` border,
  10px radius. Focus: amber border, `ink/10` fill, a 4px `amber/15` ring.
  `aria-invalid="true"`: rose border and ring.
- **Focus outline** everywhere else stays the global 2px teal
  `:focus-visible` ring, which clears 3:1 against both pages where amber
  would not on daylight.
- **Badges** (`Badge`, `StatusBadge`, `PersonStageBadge`): borderless 24px
  pills on a tone's subtle fill; stage badges add a dot. Tones: neutral,
  teal, success, warning, rose, amber.
- **Menus, modals, drawers**: solid `surface`, `rounded-card`,
  `shadow-pop`, no border, a short pop-in.

## 7. Motion

Motion explains hierarchy or a change in state; it is never decoration for
its own sake.

| Token | Value | Tailwind | Use |
|---|---|---|---|
| `--motion-duration-fast` | 160ms | `duration-fast` | Hover, press, small feedback. |
| `--motion-duration-base` | 360ms | `duration-base` | Ordinary state changes, drawers. |
| `--motion-duration-slow` | 640ms | `duration-slow` | Section-level storytelling. |
| `--motion-ease-emphasized` | `cubic-bezier(0.16, 1, 0.3, 1)` | `ease-emphasized` | Entrances. |
| `--motion-ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | `ease-standard` | Neutral changes. |

Framer Motion components use the same values from
`inroad-web/lib/landing-motion.ts`. Everything must work under
`prefers-reduced-motion`: `globals.css` collapses CSS animation, `ui/Reveal`
renders content in place, and `ui/NodeField` draws a single still frame.

**NodeField** (`ui/NodeField`) is the canvas behind the landing story, the
auth panel and the onboarding launch screen. Modes: `ambient` (rings of
nodes probed and lit in turn), `story` (driven by a 0–1 `progress`: gather,
then filter down to the fits) and `research` (named `nodes` researched in
order by `activeIndex`). `masks` fade the field out under elements on top of
it. It reads its colours from the tokens above and redraws on theme change,
pauses off-screen and in hidden tabs, and caps the device pixel ratio at 2.

## 8. Icons

`inroad-web/components/ui/Icons.tsx` holds a small set of hand-drawn icons
on a 16-unit grid with `currentColor` stroke, so an icon always matches the
row it sits in. They predate `lucide-react` and are not being migrated.

For any new icon, use [`lucide-react`](https://lucide.dev) with
`strokeWidth={1.5}` and size via `className="h-4 w-4"`, so it matches the
hand-drawn set. Only hand-draw a new icon when Lucide has no reasonable
match.

The Inroad logo (`ui/Logo.tsx`, `app/icon.svg`) is unchanged artwork; the
wordmark is DM Sans 600 with `tracking-heading`.
