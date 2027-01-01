# IntroLee design guideline

This is the design guideline for IntroLee. It describes the interface as it is built in `introlee-web`, so a contributor or designer can add to it without guessing. Every rule here is taken from the code. When this guide and the code disagree, the code is right and this guide needs a fix.

## Contents

| Page | What it covers |
| --- | --- |
| [Foundations](foundations.md) | Colour, type, spacing, radius, elevation, layout, breakpoints. |
| [Tokens](tokens.md) | Reference for every token in `styles/tokens.css`, with when to use it. |
| [Components](components.md) | The `ui/` primitives, the `composed/` components, props conventions, states, and a catalogue. |
| [Patterns](patterns.md) | App shell, lists, cards, forms, dialogs, notices, empty and loading states, long-running research, dossiers and evidence. |
| [Page standards](page-standards.md) | The one file for each kind of page (Home, list, how we choose, records) and for search, page numbers, side panels and loading. Every pipeline shares them. |
| [Motion and interaction](motion-and-interaction.md) | Durations, easing, reduced motion, keyboard and focus behaviour. |
| [Accessibility](accessibility.md) | What contributors must meet, and what the code does today. |
| [Voice and content](voice-and-content.md) | Product voice, microcopy, error style, names, dates and numbers. |
| [Brand and assets](brand-and-assets.md) | Logo, clear space, minimum size, file locations, trademark note. |

## Where the design lives in code

All paths are in the `introlee-web` repository.

| Concern | Location |
| --- | --- |
| Design tokens (single source of truth) | `styles/tokens.css` |
| Token names exposed to Tailwind | `tailwind.config.ts` |
| Base styles, focus ring, reduced motion | `app/globals.css` |
| Dashboard layout and the `.dash` class kit | `styles/dashboard.css`, `components/ui/kit.tsx` |
| Fonts | `app/layout.tsx` (loaded with `next/font/google`) |
| Theme logic | `lib/theme/`, `hooks/useTheme.ts`, `components/composed/ThemeSync.tsx` |
| Primitives | `components/ui/` |
| Feature components | `components/composed/` |
| Logo component and favicon | `components/ui/Logo.tsx`, `app/icon.svg` |

## Design principles

These are the principles the current interface follows. Each one is visible in the code.

1. **Quiet by default.** The page is warm paper and ink. Colour is rare, so when it appears it means something. The primary button is ink, not a bright colour. Amber is a mark for progress and the current item, never a normal button (see the comment on `--color-signal-amber` in `tokens.css`).
2. **Say where a fact came from.** IntroLee shows research, so it shows sources. The `Provenance` component always pairs a dot with words ("Public source", "Inferred by IntroLee", "You told us"). Colour is never the only signal.
3. **Tokens, not values.** Colour, type, spacing and motion come from `styles/tokens.css`. No raw hex, no arbitrary pixel values, no inline font declarations outside it. If a token is missing, add it first.
4. **Two tiers of components.** `components/ui/` holds primitives and is the only place allowed to touch raw tokens. `components/composed/` builds features out of those primitives.
5. **Light and dark are equal.** Both themes are complete and both are checked against the same contrast targets. The default preference is light, and users can choose dark or follow the system.
6. **Motion explains change.** Animation shows that something changed state or arrived. It is short, and it is removed for people who ask for reduced motion.
7. **Honest progress.** Long research runs show real steps as the backend reports them. We do not fake percentages. When we cannot measure progress, we show an indeterminate bar or a list of steps.
8. **Plain words.** Copy is direct and specific. No hype words, no filler. See [Voice and content](voice-and-content.md).

## How to contribute a design change

1. Read the page that covers your change.
2. Check whether a primitive already does the job. Look in the [component catalogue](components.md).
3. If you need a new value, add a token to `styles/tokens.css`, map it in `tailwind.config.ts` if components will use it as a class, and document it in [Tokens](tokens.md).
4. Build in both themes. Check contrast with the targets in [Accessibility](accessibility.md).
5. Tab through your change with the keyboard only.
6. Before opening a pull request, run `pnpm format:check`, `pnpm typecheck`, `pnpm lint` and `pnpm build`, as described in `CONTRIBUTING.md` in the `introlee-web` repository.

## Rules inherited from the repository

These come from `CLAUDE.md` and `CONTRIBUTING.md` in `introlee-web` and apply to all design work.

- Only `ui/` primitives use raw design tokens. Composed components do not hardcode colour, spacing or font values.
- Never write a raw hex value, arbitrary pixel value or inline font declaration outside `styles/tokens.css`.
- Do not add a second design token source.
- Do not leave `console.log()` calls in committed code.
- Copy and comments use plain language. Avoid "leverage", "seamless", "revolutionize", "AI-powered" and "empower".
- Commit messages use no em dashes and no emojis.

## Known gaps

This guide is honest about places where the code does not yet match the rules. The detail is on each page. In short:

- The dashboard uses a second styling layer (`.dash` classes in `styles/dashboard.css`, used through `components/ui/kit.tsx`) that contains pixel values. It sits beside the Tailwind primitives and does not follow the token rule everywhere.
- Some tokens in `tokens.css` are defined but not referenced by any component today. They are marked in [Tokens](tokens.md).
- `Modal` and `Tabs` do not yet have full keyboard behaviour. See [Accessibility](accessibility.md).

## Quick reference

| Question | Answer | Page |
| --- | --- | --- |
| What colour is the primary button? | Ink (`bg-ink text-on-ink`). | [Components](components.md) |
| Which fonts do we use? | Newsreader, Schibsted Grotesk, IBM Plex Mono. | [Foundations](foundations.md#typography) |
| What is the default theme? | Light, with Dark and System as choices. | [Foundations](foundations.md#themes) |
| How round are cards? | 10px (`rounded-card`). Controls 7px. Pills full. | [Foundations](foundations.md#radius) |
| How long are transitions? | 160ms for most, 360ms for drawers. | [Motion and interaction](motion-and-interaction.md) |
| How do I show where a fact came from? | `Provenance`: a dot and words. | [Patterns](patterns.md#data-heavy-views-dossiers-and-evidence) |
| How do I show a long research run? | Real steps in a live region, never a fake percentage. | [Patterns](patterns.md#long-research-runs) |
| How do I word an error? | What failed, what is safe, what to do. | [Voice and content](voice-and-content.md#error-messages) |
| May I use the logo in my fork? | No, rename and remove it. | [Brand and assets](brand-and-assets.md#trademark-note) |

## Reading order

New contributors: read this page, then [Foundations](foundations.md), then [Components](components.md). Designers proposing new screens: add [Patterns](patterns.md) and [Voice and content](voice-and-content.md). Before you merge, read [Accessibility](accessibility.md).

## Related files

- `docs/product-identity.md` holds the core product copy used in [Voice and content](voice-and-content.md).
- `docs/code-standards.md` holds the code-level standards that sit beside this guide.

## Scope

This guide covers the web application and its marketing pages. It does not cover the API, the sourcing service or email templates sent by the backend. For the shape of the whole system, see `docs/architecture/system-architecture.md`.
