# Design tokens

This is the reference for every design token in Introlee. The source of truth is `introlee-web/styles/tokens.css`. Tailwind class names come from `introlee-web/tailwind.config.ts`. If this page and those files disagree, the files are right and this page needs a fix.

Values are shown as hex for readability. In the CSS they are stored as `R G B` triplets (for example `28 26 23`) so Tailwind opacity modifiers work. Reference them from raw CSS as `rgb(var(--color-ink))`, and from components as classes such as `text-ink` or `bg-ink/5`.

## How to add or change a token

1. Add the variable to `styles/tokens.css`. If the value differs per theme, add the dark value in the `[data-theme="dark"]` block.
2. If components will use it as a class, map it in `tailwind.config.ts`.
3. Check contrast in both themes (see [Foundations](foundations.md#contrast)).
4. Add a row to this page.

Never hardcode the value somewhere else as a shortcut. The static favicon (`app/icon.svg`) is the one place that carries literal colours, because an SVG file cannot read CSS variables.

## Colour: text

| Token | Class | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| `--color-ink` | `text-ink` | `#1C1A17` | `#EDE8E0` | Primary text, headings, the primary button fill. |
| `--color-ink-muted` | `text-ink-muted` | `#524D46` | `#B3ACA2` | Secondary text, descriptions, inactive nav. |
| `--color-ink-faint` | `text-ink-faint` | `#6F685E` | `#8F887E` | Meta, hints, placeholders. The quietest text allowed. |
| `--color-on-ink` | `text-on-ink` | `#FFFFFF` | `#161513` | Text on an ink fill. Flips with ink. |
| `--color-on-amber` | `text-on-amber` | `#2B211D` | `#2B211D` | Text on an amber fill. Fixed in both themes. |
| `--color-amber-ink` | `text-amber-ink` | `#8A5800` | `#E6A632` | Amber used as text or an icon. |

## Colour: surfaces and lines

| Token | Class | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| `--color-paper` | `bg-paper` | `#F5F2EC` | `#161513` | Page background. Set on `<body>`. |
| `--color-surface` | `bg-surface` | `#FFFFFF` | `#1F1D1A` | Cards, panels, dialogs, input fill. |
| `--color-surface-raised` | `bg-surface-raised` | `#EFEBE4` | `#2A2825` | Wells inside a card, nested cards, hover fill. |
| `--color-line` | `border-line` | `#E3DDD2` | `#2A2825` | Hairline dividers and card rings. |
| `--color-line-strong` | `border-line-strong` | `#CEC6B8` | `#3A3733` | Input and secondary-button borders. |
| `--color-scrim` | `bg-scrim/50` | `#1C1A17` | `#080605` | Dialog and drawer backdrop, always at 50% opacity. |
| `--color-chalk` | `bg-chalk` | `#FFFFFF` | `#FFFFFF` | Fixed white: monogram letters, the tile behind company logos. |

Translucent helpers:

| Token | Class | Use |
| --- | --- | --- |
| `--surface-lane` | `bg-lane` | A faint lane behind board columns (3% ink). |
| `--surface-panel` | `bg-panel` | A solid panel fill that follows `surface`. |
| `--surface-panel-chip` | `bg-panel-chip` | A chip fill that follows `surface-raised`. |

Fields and hover washes use ink with opacity rather than new tokens: `bg-ink/5` for a quiet fill, `bg-ink/10` for its hover or open state, `border-ink/15` for a quiet control border.

## Colour: accents and semantics

Every accent has a base and a `-subtle` tint for backgrounds.

| Token | Light | Dark | Meaning |
| --- | --- | --- | --- |
| `--color-signal-amber` | `#D4900F` | `#E6A632` | Progress mark, current item, selection highlight. |
| `--color-signal-amber-hover` | `#E6A632` | `#F0BC5A` | Hover state of amber. |
| `--color-signal-amber-subtle` | `#FBF1DC` | `#2E2412` | Tint behind amber badges. |
| `--color-signal-teal` | `#1E5E59` | `#7CC1B8` | Links, focus ring, public source, done. |
| `--color-signal-teal-hover` | `#164844` | `#9CD4CD` | Hover state of teal. |
| `--color-signal-teal-subtle` | `#E3F0EE` | `#1C2E2B` | Tint behind teal badges. |
| `--color-muted-rose` | `#A23B2A` | `#E88C78` | Error and risk. |
| `--color-muted-rose-subtle` | `#F6E5E1` | `#341E1A` | Error background. |
| `--color-success` | `#2E6B47` | `#82C89B` | Verified, success. |
| `--color-success-subtle` | `#E3EFE7` | `#18281E` | Success background. |
| `--color-warning` | `#7E5710` | `#D6AA52` | Caution. Ochre, distinct from amber. |
| `--color-warning-subtle` | `#F4EAD6` | `#342A16` | Warning background. |
| `--color-blue` | `#2F5597` | `#8CAAE6` | You told us, connected account. |
| `--color-blue-subtle` | `#E5EBF5` | `#1C2438` | Blue background. |
| `--color-violet` | `#5B4796` | `#B4A0EB` | Inferred by Introlee. |
| `--color-violet-subtle` | `#ECE8F5` | `#28223C` | Violet background. |

### Semantic aliases

| Token | Resolves to | Use |
| --- | --- | --- |
| `--color-error` (`text-error`) | `muted-rose` | Error text and invalid state. Prefer this when the choice is about role. |
| `--color-error-subtle` (`bg-error-subtle`) | `muted-rose-subtle` | Error notice background. |

### Meaning map

When choosing between accents, use the meaning, not the look.

| If the thing is... | Use |
| --- | --- |
| From a public web page | teal (`Provenance` kind `public`) |
| Verified | success (`verified`) |
| A weak or possible signal | amber (`signal`) |
| Derived by Introlee | violet (`inferred`) |
| Entered by the user or from their account | blue (`told`, `connected`) |
| Unknown origin | faint ink (`unknown`) |
| A failure | rose |
| A caution that is not a failure | warning |

## Colour: fixed brand and illustration

These do not change between themes.

| Token | Value | Use |
| --- | --- | --- |
| `--color-monogram-1` to `-6` | `#2B766E`, `#3D5A80`, `#5B4BA1`, `#A8453A`, `#8A5A2B`, `#416A50` | Fills for company monograms. `chalk` text on each clears AA. The fill is chosen from the seed (a domain or a name) in `ui/monogram.ts`, so the same company always gets the same colour. |
| `--color-chart-1` to `-8` | The accent, `#F47230`, `#00B894`, `#F2A600`, `#EE7FAC`, `#008A17`, `#6A4CE2`, `#EC4647` | Chart series, always in this order and never reused for a ninth. Neighbours stay apart for colour-blind readers. Some are under 3:1 on white, so a chart also shows its names and figures as text. |
| `--color-hero-shade` | Light `#1C1A17`, dark `#0E0C0B` | Far end of a company's tinted band, so chalk text on it clears AA. |
| `--color-node`, `--color-node-fit`, `--color-node-core` | Theme-specific | Colours of the `NodeField` canvas used behind the landing story, auth and onboarding. |

## Typography tokens

| Token | Value |
| --- | --- |
| `--font-display` | `var(--font-newsreader), Georgia, "Times New Roman", serif` |
| `--font-body` | `var(--font-schibsted), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif` |
| `--font-mono` | `var(--font-plex-mono), ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` |
| `--font-weight-sans-regular` | 400 |
| `--font-weight-sans-medium` | 500 |
| `--font-weight-sans-semibold` | 600 |
| `--font-weight-sans-bold` | 700 |
| `--tracking-display` | -0.015em |
| `--tracking-heading` | -0.01em |
| `--tracking-utility` | 0.04em |
| `--leading-display` | 1.1 |

The `--font-newsreader`, `--font-schibsted` and `--font-plex-mono` variables are set by `next/font` in `app/layout.tsx`.

### Size tokens

Each size has a `-size` and a `-line-height` variable. The Tailwind class sets both.

| Class | Size | Line height | Note |
| --- | --- | --- | --- |
| `text-eyebrow` | 0.65625rem | 1.4 | Data, table headers. |
| `text-2xs` | 0.6875rem | 1.4 | Meta. |
| `text-xs` | 0.78125rem | 1.45 | Small, dense lists. |
| `text-sm` | 0.875rem | 1.5 | Body. |
| `text-base` | 1rem | 1.6 | Reading. |
| `text-lg` | 1.125rem | 1.5 | |
| `text-xl` | 1.375rem | 1.15 | Title 2. |
| `text-2xl` | 1.75rem | 1.15 | |
| `text-3xl` | 2.125rem | 1.1 | Title 1. |
| `text-4xl` | 2.75rem | 1.08 | |
| `text-title` | clamp(2rem, 3.4vw, 2.125rem) | 1.1 | Every page, auth and onboarding heading. |
| `text-page-title` | 2.125rem | 1.1 | Dashboard page titles. |
| `text-section` | clamp(1.75rem, 3vw, 2.125rem) | 1.1 | Landing sections. |
| `text-chapter` | clamp(1.75rem, 3vw, 2.125rem) | 1.1 | Landing chapters. |
| `text-chapter-xl` | clamp(3rem, 8vw, 5rem) | 1 | Landing chapter display. |
| `text-hero` | clamp(2.5rem, 5vw, 3.5rem) | 1.04 | Landing hero. |

## Spacing and size tokens

| Token | Value | Class | Use |
| --- | --- | --- | --- |
| `--space-page` | clamp(1.25rem, 3vw, 2.5rem) | `p-page` and variants | Page side gutter. |
| `--space-gutter` | 1.25rem | `-mx-gutter` and variants | Dashboard side margin below 1024px. 1rem in Find customers below 768px. |
| `--space-safe` | env(safe-area-inset-bottom, 0px) | `pb-safe` and variants | Room for a phone's home bar. |
| `--size-tabbar` | calc(4rem + var(--space-safe)) | `bottom-tabbar`, `h-tabbar` | Bottom tab bar on a phone. |
| `--size-over-tabbar` | calc(var(--size-tabbar) + 2rem) | `bottom-over-tabbar` | Clear of the raised button on the Find customers bar. |
| `--size-page` | 100rem | `max-w-page` | Dashboard content width cap. |
| `--size-reading` | 42.5rem | `max-w-reading` | Reading column for dossiers and primers. |
| `--size-panel` | 44rem | `max-w-panel` | Right-hand editing drawer. |
| `--size-drawer` | 85vw | `max-w-drawer` | Maximum width of the left navigation drawer. |
| `--size-popover` | calc(100vw - 1.5rem) | `max-w-popover` | Popover width on small screens. |
| `--size-rail` | 13.375rem | `max-w-rail` | App navigation rail. |
| `--size-topbar` | 2.875rem | `max-w-topbar` | App top bar. |
| `--size-chart` | 17rem | `h-chart` | Overview chart canvas height. |
| `--size-bubble` | 88% | `max-w-bubble` | Console message bubble. |
| `--size-console` | 37.5rem | `h-console` | Landing console body. |
| `--size-wall` | 40rem | `h-wall` | Landing testimonial wall. |
| `--size-story-track` | 700vh | `h-story-track` | Scroll length of the pinned landing story. |
| `--size-bleed` | 160vw | `w-bleed` | Glow width, wider than the viewport. |

Several of these (`rail`, `topbar`, `page`, `reading`, `chart`) are defined but no component references the Tailwind class today. The dashboard shell sets its rail (236px) and top bar (52px) in `styles/dashboard.css` instead. Treat the token values as intent, check the CSS before relying on them, and when you touch the shell, move those pixel values onto tokens.

### Grid templates

| Token | Value |
| --- | --- |
| `--grid-main-aside` | `minmax(0, 1fr) 17rem` |
| `--grid-footer` | `minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr)` |
| `--grid-console` | `14.5rem minmax(0, 1fr)` |
| `--grid-story` | `minmax(0, 0.95fr) minmax(0, 1.05fr)` |
| `--grid-story-rows` | `auto minmax(0, 1fr)` |
| `--grid-label-value` | `4.5rem minmax(0, 1fr)` |
| `--grid-label-value-wide` | `5.5rem minmax(0, 1fr)` |
| `--grid-sources` | `1.5rem minmax(0, 1fr) auto` |
| `--grid-sources-wide` | `2rem minmax(0, 1fr) auto 6rem` |
| `--grid-meter` | `6rem minmax(0, 1fr) 2rem` |
| `--grid-checklist` | `4.5rem minmax(0, 1fr) auto` |

## Radius tokens

| Token | Value | Class |
| --- | --- | --- |
| `--radius-sm` | 7px | `rounded-sm` |
| `--radius-nest` | 7px | `rounded-nest` |
| `--radius-card` | 10px | `rounded-card` |
| `--radius-full` | 999px | `rounded-full` |

## Elevation tokens

| Token | Light value | Class |
| --- | --- | --- |
| `--shadow-card` | `0 0 0 1px line` | `shadow-card` |
| `--shadow-card-hover` | `0 0 0 1px line-strong` | `shadow-card-hover` |
| `--shadow-nest` | `0 0 0 1px line` | `shadow-nest` |
| `--shadow-pop` | ring + `0 2px 4px` at 6% + `0 16px 40px -8px` at 18% | `shadow-pop` |
| `--shadow-amber`, `--shadow-amber-hover` | `none` | `shadow-amber`, `shadow-amber-hover` (unused) |

In dark mode `--shadow-pop` uses the `line-strong` ring and heavier shadows (45% and 60% black).

## Glows

`--glow-amber`, `--glow-teal` and `--glow-ember` are soft radial backgrounds (`bg-glow-amber` and so on). Only the landing page was meant to use them, and the comment in `tokens.css` says they are removed with it. No component references them today. Do not use them in new work.

## Motion tokens

| Token | Value | Class |
| --- | --- | --- |
| `--motion-duration-fast` | 160ms | `duration-fast` |
| `--motion-duration-base` | 360ms | `duration-base` |
| `--motion-duration-slow` | 640ms | `duration-slow` |
| `--motion-ease-emphasized` | `cubic-bezier(0.16, 1, 0.3, 1)` | `ease-emphasized` |
| `--motion-ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | `ease-standard` |

Keyframes and animation classes (`animate-fade-in`, `animate-pop-in`, and others) are listed in [Motion and interaction](motion-and-interaction.md). The same easing values exist in TypeScript in `lib/landing-motion.ts`, because Framer Motion transitions are JavaScript objects. If you change one side, change the other.

## Component-level class conventions

| Class | Defined in | Purpose |
| --- | --- | --- |
| `.utility-label` | `app/globals.css` | Uppercase mono label style. |
| `.mask-fade-y`, `.mask-fade-x` | `app/globals.css` | Edge fade for scrolling strips. |
| `.scrollbar-none` | `app/globals.css` | Hide a scrollbar on a strip. |
| `.dash` | `styles/dashboard.css` | Scope for the dashboard class kit. |
| `.ui-quiet` | set in `DashboardShell` | Flattens cards and badges for the dashboard: no ring, status as dot and word. |

## Differences from the previous token doc
