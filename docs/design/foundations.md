# Foundations

This page describes the visual foundations of the IntroLee interface: colour, type, spacing, radius, elevation, grid and breakpoints. Values are taken from `introlee-web/styles/tokens.css` and `introlee-web/tailwind.config.ts`. For the full token list with usage notes, see [Tokens](tokens.md).

## Themes

IntroLee has two complete themes, light and dark. Both use the same token names with different values.

- Light is declared on `:root` in `tokens.css`. It is the fallback if nothing else applies.
- Dark overrides the colour and elevation tokens under `[data-theme="dark"]`. That block must stay after `:root`, because the attribute selector's higher specificity is what makes it win.
- The user chooses Light, Dark or System. The default preference is light (`DEFAULT_THEME_PREFERENCE` in `lib/theme/theme.constants.ts`).
- The choice is stored in `localStorage` under `inroad:theme`.
- A small inline script in `app/layout.tsx` sets `data-theme` on `<html>` before first paint, so there is no flash. `ThemeSync` keeps the attribute in step with later changes and with the operating system setting.
- Components read or change the theme only through `hooks/useTheme`. Do not read `localStorage` or the media query directly.

Dark is not an inverted copy of light. The dark values were chosen separately, so a dark colour is usually lighter and less saturated than its light counterpart to keep contrast.

## Colour

Colours are stored as `R G B` channel triplets, for example `--color-ink: 28 26 23`. Tailwind wraps them as `rgb(var(--color-ink) / <alpha-value>)`, so opacity modifiers work: `bg-ink/5`, `border-ink/15`. Raw CSS must wrap the variable the same way: `rgb(var(--color-ink))`.

### Neutrals

| Role | Token | Light | Dark |
| --- | --- | --- | --- |
| Primary text | `ink` | `#1C1A17` | `#EDE8E0` |
| Secondary text | `ink-muted` | `#524D46` | `#B3ACA2` |
| Quietest text (meta, hints, placeholders) | `ink-faint` | `#6F685E` | `#8F887E` |
| Page background | `paper` | `#F5F2EC` | `#161513` |
| Panels and cards | `surface` | `#FFFFFF` | `#1F1D1A` |
| Wells inside panels, nested cards | `surface-raised` | `#EFEBE4` | `#2A2825` |
| Hairline dividers | `line` | `#E3DDD2` | `#2A2825` |
| Control and secondary button borders | `line-strong` | `#CEC6B8` | `#3A3733` |

Light is a warm cream page with white cards. Dark is a warm near-black page with slightly lighter cards. The tint is warm in both, never blue-grey.

### Accent and semantic colours

Each accent has a base colour and a `-subtle` tint used as a background for badges and notices.

| Meaning | Token | Light | Dark | Typical use |
| --- | --- | --- | --- | --- |
| Progress, current item | `signal-amber` | `#D4900F` | `#E6A632` | Dots, active markers, selection highlight. Not a button fill. |
| Amber as text | `amber-ink` | `#8A5800` | `#E6A632` | Amber-toned text and icons. |
| Public source, links, focus | `signal-teal` | `#1E5E59` | `#7CC1B8` | Links, focus ring, done states. |
| Error, risk | `muted-rose` (alias `error`) | `#A23B2A` | `#E88C78` | Error text, invalid fields, destructive state. |
| Verified, success | `success` | `#2E6B47` | `#82C89B` | Confirmations, verified facts. |
| Warning | `warning` | `#7E5710` | `#D6AA52` | Cautions. Ochre, kept distinct from amber. |
| You told us, connected account | `blue` | `#2F5597` | `#8CAAE6` | Provenance for user-supplied data. |
| Inferred by IntroLee | `violet` | `#5B4796` | `#B4A0EB` | Provenance for derived data. |

### Rules for colour

- **Ink is the primary action colour.** The primary button is `bg-ink text-on-ink`. It flips with the theme.
- **Amber is a mark.** It shows progress and the current item. Use `amber-ink` when amber has to be text. The one amber fill that carries text is the notification count badge, which uses `on-amber`.
- **Teal is for links and focus.** Public source and "done" also use teal.
- **Never use colour alone.** Pair every status colour with a word or an icon. `Provenance`, `Badge` with `dot`, and `StatusDot` plus caller text all follow this.
- **Use the semantic alias when the choice is about role.** Write `text-error`, not `text-muted-rose`, for an error message.
- **Subtle tints pair with their base.** Put `text-success` on `bg-success-subtle`, `text-signal-teal` on `bg-signal-teal-subtle`, and so on. Those pairs are the ones checked for contrast.
- **Fixed colours exist for a reason.** `chalk`, `monogram-1` to `monogram-6`, `hero-shade` and `on-amber` do not flip between themes. They sit behind or on top of company logos and monograms, where the background is not under our control.

### Contrast

The target is WCAG 2.1 AA: 4.5:1 for normal text, 3:1 for large text and for the boundaries of controls. Ratios computed from the token values:

| Pair | Light | Dark |
| --- | --- | --- |
| `ink` on `paper` | 15.5 | 15.0 |
| `ink-muted` on `surface` | 8.4 | 7.5 |
| `ink-faint` on `paper` | 4.9 | 5.2 |
| `ink-faint` on `surface` | 5.5 | 4.8 |
| `ink-faint` on `surface-raised` | 4.6 | 4.2 |
| `on-ink` on `ink` (primary button) | 17.4 | 15.0 |
| `on-amber` on `signal-amber` | 5.8 | 7.4 |
| `amber-ink` on `signal-amber-subtle` | 5.4 | 7.2 |
| `signal-teal` on `surface` | 7.5 | 8.2 |
| `muted-rose` on `muted-rose-subtle` | 5.4 | 6.3 |
| `success` on `success-subtle` | 5.4 | 7.9 |
| `warning` on `warning-subtle` | 5.4 | 6.5 |
| `blue` on `blue-subtle` | 6.1 | 6.6 |
| `violet` on `violet-subtle` | 6.3 | 6.6 |
| `line-strong` on `surface` (control border) | 1.7 | 1.4 |

Two results are below target. Contributors should know about both:

- In dark mode, `ink-faint` on `surface-raised` is 4.2:1, below 4.5:1. `tokens.css` says `ink-faint` clears AA on every surface. That is true on `paper` and `surface` but not on `surface-raised` in dark. Avoid faint text on a raised well in dark mode until the token is adjusted.
- Control borders (`line-strong`) are 1.7:1 in light and 1.4:1 in dark against `surface`. WCAG 1.4.11 asks for 3:1 for the visual boundary of a control. Inputs also show a darker border on hover and `ink` on focus, but the resting border is below target.

`signal-amber` on `paper` is 2.4:1 in light. That is why amber is never used as text or as the only carrier of meaning in light mode.

## Typography

Three families, loaded with `next/font/google` in `app/layout.tsx` and exposed as CSS variables.

| Role | Family | Weights loaded | Token | Tailwind |
| --- | --- | --- | --- | --- |
| Page titles, headings, reading text | Newsreader (serif) | 400, 500 | `--font-display` | `font-display` |
| Interface | Schibsted Grotesk (sans) | 400, 500, 600, 700 | `--font-body` | `font-sans` |
| Data, sources, eyebrows, timestamps | IBM Plex Mono | 400, 500 | `--font-mono` | `font-mono` |

All three use `display: "swap"`. Each token ends in a system fallback stack (Georgia for the serif, the system UI stack for sans, `ui-monospace` for mono).

Body text uses `-webkit-font-smoothing: antialiased`.

### Weights

Weights are tokens: `font-sans-regular` (400), `font-sans-medium` (500), `font-sans-semibold` (600), `font-sans-bold` (700). Use the token classes, not Tailwind's default `font-medium` family. Newsreader is loaded at 400 and 500 only, but components apply `font-sans-semibold` to serif headings. The browser will synthesise or fall back for the missing weight, so do not rely on a visibly bolder serif.

### Scale

Sizes and line heights are paired tokens. Use the Tailwind class, which sets both.

| Class | Size | Line height | Use |
| --- | --- | --- | --- |
| `text-eyebrow` | 10.5px (0.65625rem) | 1.4 | Mono labels, table headers (`.utility-label`). |
| `text-2xs` | 11px (0.6875rem) | 1.4 | Captions and counts. |
| `text-xs` | 12.5px (0.78125rem) | 1.45 | Dense lists, hints, field errors. |
| `text-sm` | 14px (0.875rem) | 1.5 | Default body in the interface. |
| `text-base` | 16px (1rem) | 1.6 | Reading text: dossiers, primers. |
| `text-lg` | 18px (1.125rem) | 1.5 | Lead text. |
| `text-xl` | 22px (1.375rem) | 1.15 | Insight headlines, dialog and section titles. |
| `text-2xl` | 28px (1.75rem) | 1.15 | Dialog titles, larger headings. |
| `text-3xl` | 34px (2.125rem) | 1.1 | Title 1. |
| `text-4xl` | 44px (2.75rem) | 1.08 | Large display. |
| `text-title` | clamp(2rem, 3.4vw, 2.125rem) | 1.1 | Page, auth and onboarding headings. |
| `text-page-title` | 34px | 1.1 | Dashboard page titles. |
| `text-hero` | clamp(2.5rem, 5vw, 3.5rem) | 1.04 | Landing hero. |

`text-section`, `text-chapter` and `text-chapter-xl` exist for landing sections.

### Letter spacing and leading

| Token | Value | Use |
| --- | --- | --- |
| `tracking-display` | -0.015em | Large serif display text. |
| `tracking-heading` | -0.01em | Headings. |
| `tracking-utility` | 0.04em | Uppercase mono labels. |
| `leading-display` | 1.1 | Tight display lines. |

### Utility label

`.utility-label` (in `app/globals.css`) is the one definition of the small uppercase mono style: Plex Mono, weight 500, 10.5px, uppercase, 0.04em tracking. `Eyebrow`, badges, status labels and timestamps use it. Do not re-create it with ad hoc classes.

### Type rules

- Use the serif (`font-display`) for page and dialog titles and for text people read at length. Use the sans for everything else in the interface. Use mono for data: domains, counts, timers, keyboard hints.
- Show numbers that update, such as timers and counters, with `tabular-nums` so they do not jitter. `Stat` and `ResearchSteps` do this.
- Keep line length readable. The reading column token is 42.5rem (`--size-reading`).
- Do not set font families inline.

## Spacing

Spacing uses Tailwind's default 4px scale (`p-4` is 16px). These are the named tokens.

| Token | Value | Use |
| --- | --- | --- |
| `--space-page` (`p-page`) | clamp(1.25rem, 3vw, 2.5rem) | Page side gutter: 20px on a 360px phone, up to 40px on wide screens. |
| `--space-safe` (`pb-safe`) | `env(safe-area-inset-bottom)` | The part of the screen the phone's home bar covers. |
| `--space-gutter` (`-mx-gutter`) | 1.25rem, 1rem in Find customers below 768px | Side margin of a dashboard page below 1024px. Use the negative class for a strip that runs to the edges of the screen. |
| `--size-tabbar` (`bottom-tabbar`, `h-tabbar`) | 4rem plus `--space-safe` | Height of both bottom tab bars, for anything that sits above one. |
| `--size-over-tabbar` (`bottom-over-tabbar`) | `--size-tabbar` plus 2rem | The same, for Find customers, whose Talk button stands above the bar. |

Common patterns in the primitives:

- Card padding: `sm` 16px, `md` 20px (24px from the `sm` breakpoint), `lg` 24px (32px from `sm`).
- Field: label, 8px gap, control, 8px gap, hint or error.
- Dialog panel: 28px padding, 16px between title and body.
- Dashboard content: 28px top and 56px sides on desktop, 20px on screens below 1024px (`--space-gutter`). Find customers uses 16px below 768px.

Use the scale. Do not write arbitrary values such as `mt-[13px]`.

## Radius

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `--radius-sm` | 7px | `rounded-sm` | Buttons. |
| `--radius-nest` | 7px | `rounded-nest` | Inputs, nested cards, notices, anything sitting inside a panel. |
| `--radius-card` | 10px | `rounded-card` | Cards, dialogs, drawers. |
| `--radius-full` | 999px | `rounded-full` | Pills, chips, avatars, icon buttons, tabs. |

Nested radius is never larger than the parent radius.

## Elevation

Surfaces are separated by a 1px ring drawn with `box-shadow`, not by a CSS border, so they never shift layout. Real drop shadows are reserved for things that float.

| Token | Tailwind | Use |
| --- | --- | --- |
| `--shadow-card` | `shadow-card` | Resting card: a 1px `line` ring. |
| `--shadow-card-hover` | `shadow-card-hover` | Interactive card on hover or focus: a 1px `line-strong` ring. |
| `--shadow-nest` | `shadow-nest` | Raised element inside a card, such as the selected segmented tab. |
| `--shadow-pop` | `shadow-pop` | Menus, drawers, dialogs. Ring plus two soft shadows. Heavier in dark mode. |

Inside the dashboard (`.ui-quiet`), cards drop their ring entirely and rely on spacing and fill. `--shadow-amber` and `--shadow-amber-hover` are set to `none`.

## Layout and grid

### Page width

`--size-page` is 100rem (1600px) and is defined for the dashboard content width. No component references it as a class today, so check the page you are editing before assuming a cap.

### App shell

The dashboard is a flex row: a sticky side rail 236px wide and a main column. The main column has a sticky 52px top bar and a content area. See [Patterns](patterns.md) for the shell.

### Content grids

Tailwind's grid utilities are the default. Named grid templates exist in `tokens.css` for repeated shapes.

| Template | Value | Use |
| --- | --- | --- |
| `grid-cols-main-aside` | `minmax(0, 1fr) 17rem` | Content with a narrow aside. |
| `grid-cols-label-value` | `4.5rem minmax(0, 1fr)` | Compact label and value rows. |
| `grid-cols-label-value-wide` | `5.5rem minmax(0, 1fr)` | Same, wider label. |
| `grid-cols-sources` | `1.5rem minmax(0, 1fr) auto` | Source list rows. |
| `grid-cols-meter` | `6rem minmax(0, 1fr) 2rem` | Label, bar, value. |
| `grid-cols-checklist` | `4.5rem minmax(0, 1fr) auto` | Checklist rows. |

The company dossier uses a two-thirds and one-third split from `lg` up: `grid gap-6 lg:grid-cols-3`, with the main column spanning two.

Always use `minmax(0, 1fr)` rather than bare `1fr` so long text can shrink instead of pushing the layout.

## Breakpoints

Tailwind's defaults apply, plus three custom variants.

| Name | Width | Notes |
| --- | --- | --- |
| `sm` | 640px | Card padding steps up. |
| `md` | 768px | |
| `lg` | 1024px | Dossier columns appear. |
| `xl` | 1280px | |
| `2xl` | 1536px | |
| `short` | height up to 760px | Custom variant for phones held in landscape. Used by the landing page. |
| `touch` | width up to 639px, or a coarse pointer | Custom variant for finger sizes: 44px controls and 16px typed text. It covers touch tablets as well as phones. |
| `tiny` | width up to 374px | Custom variant for the narrowest phones, where a bar has room for icons only. |

The dashboard has its own switch at 1023px (CSS `max-width: 1023px`). Below it, the side rail becomes an off-canvas drawer opened from a menu button, the scrim covers the page, and content padding shrinks to 20px. Below 768px, Find customers and Meet people have a bottom tab bar, and its More button opens the drawer instead. Design mobile first: a layout must work at 320px wide.

On devices without hover (`@media (hover: none)`), controls that normally appear on hover, such as the stage-move button, are always visible.

## Iconography

Icons are inline SVG, drawn on a 24px viewBox with a 1.7 stroke, round caps and joins, and `currentColor`. The dashboard class kit renders them at 17px by default, with `s` (15px), `xs` (13px) and `l` (20px) variants. Primitives such as `Button` size any child SVG to 16px. Icons inherit text colour, so they follow the theme. Decorative icons carry `aria-hidden`.
