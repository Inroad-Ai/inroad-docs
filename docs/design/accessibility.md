# Accessibility

This page lists the accessibility requirements every contributor must meet, and then states what the `introlee-web` code does today, including the gaps. The target is WCAG 2.1 level AA. A change that breaks a requirement here should not merge.

## Requirements

### Contrast

- Normal text needs 4.5:1 against its background. Large text (18.5px bold or 24px regular and up) needs 3:1.
- The visual boundary of a control, and meaningful icons, need 3:1 against what is next to them.
- Check both themes. Pairs that are already checked are in [Foundations](foundations.md#contrast). Use those pairs (`text-success` on `bg-success-subtle`, `text-ink-muted` on `bg-surface`) instead of mixing tokens at random.
- `ink-faint` is the lowest text colour allowed. Do not lower its contrast further with an opacity modifier. An element at `text-ink-faint/60` is below target (the disabled tab does this on purpose, which is allowed for disabled controls only).
- Amber is never text. Use `amber-ink`.

### Colour is not the only signal

- Status, stage, source and error states always carry a word or an icon next to the colour. See `Provenance`, `Badge`, `StatusBadge`, and `EmailTrust` (which adds screen-reader text).
- Do not use red against green alone to mean good and bad.
- Links inside running text are teal and also underlined or otherwise distinct. Do not rely on hue.

### Keyboard

- Every action is reachable and usable with the keyboard alone.
- Use native elements: `button` for actions, `a` for navigation, `input`, `select`, `textarea` for fields.
- Tab order follows reading order. No positive `tabIndex`.
- Focus is always visible. Never remove the outline without replacing it. See [Motion and interaction](motion-and-interaction.md#focus).
- Overlays close with `Escape`, return focus to where it came from, and do not leave the page behind them scrollable.
- Anything that appears on hover also appears on focus, and is always shown on touch devices.
- No keyboard traps. The only intended hold is inside a modal overlay.

### Names, labels and instructions

- Every form control has a programmatic label. Use `Field` with `htmlFor`, or `aria-label` for controls with no visible label (the research domain input and notes box use a `sr-only` label).
- Icon-only buttons need a name. `IconButton` makes `label` required. Raw icon buttons need `aria-label`.
- Placeholder text is a hint, never a label.
- Describe state in the name or in an attribute. Use `aria-pressed`, `aria-selected`, `aria-checked`, `aria-expanded`, `aria-current`, and `aria-invalid`.
- Tell people about format requirements and constraints before they hit them, with a hint under the field.
- Required fields are marked in text, not only with an asterisk or colour.

### Semantics and structure

- One `h1` per page. Headings do not skip levels. Use `Eyebrow as="h2"` if an eyebrow is the heading.
- Use landmarks: `header`, `nav`, `main`, `aside`, each with a label when there is more than one of a kind.
- Lists are `ul` or `ol`. Label and value pairs are `dl`. Data tables are `table` with header cells.
- Use `role="dialog"` with `aria-modal` and a name for overlays.
- Set the page language. The root layout sets `lang="en"`.
- Decorative images and icons are hidden from assistive technology (`alt=""` or `aria-hidden`). Informative ones have text alternatives.

### Live updates

- Content that changes after load is announced. Use `role="status"` (polite) for progress and results, and `role="alert"` for errors that need attention.
- Do not announce rapid updates. The research timer is `aria-hidden` so a screen reader is not read a new number every second.
- Announce a state change instead of silently swapping a label. `PasswordInput` keeps its accessible name fixed and announces "Password is showing" or "Password is hidden" through a hidden `role="status"` element.

### Motion

- Respect `prefers-reduced-motion`. See [Motion and interaction](motion-and-interaction.md#reduced-motion).
- Nothing flashes more than three times a second.
- No auto-playing movement that cannot be stopped and lasts more than five seconds, except for loops that signal in-progress work and end with it.

### Touch and size

- Controls are at least 44px tall below 640px and on any touch screen (`Button`, `Tabs`, `Input`, `Select`, `Menu`, `IconButton`). Use the `touch` variant for this. See [Breakpoints](foundations.md#breakpoints).
- Layouts work at 320px wide and when text is zoomed to 200%. Use rem-based sizes from tokens, and `minmax(0, 1fr)` so content reflows.
- Do not disable zoom.

### Content

- Plain language. Short sentences. See [Voice and content](voice-and-content.md).
- Link text says where the link goes. Not "click here".
- Error messages say what went wrong and what to do.

## What the code does today

### In place

| Area | What exists |
| --- | --- |
| Themes | Light and dark, both tuned for AA on text pairs. A system option follows the OS. |
| Focus ring | Global 2px teal `:focus-visible` outline with offset. Text controls add a ring and an `ink` border. |
| Reduced motion | Global CSS rule, Framer Motion checks, a still frame for `NodeField`, no pacing delay in research runs. |
| Language | `<html lang="en">`. |
| Form fields | `Field` wires label, hint and error. Invalid fields set `aria-invalid`. Errors use `aria-live="polite"`. |
| Icon buttons | `IconButton` requires `label`. |
| Switch | `role="switch"` with `aria-checked` and `aria-label`. |
| Tabs | `role="tablist"`, `role="tab"`, `aria-selected`. |
| Pagination | `nav` with label "Pages" and `aria-current="page"`. |
| Progress | `ProgressBar` is a `progressbar` with `aria-valuenow` when labelled, decorative otherwise. |
| Live regions | About 70 uses of `role="status"`, `role="alert"` or `aria-live` across components. Research steps, command palette result count, errors and notices use them. |
| Menus | Portal, arrow keys, Home and End, `Escape`, focus returns to the trigger. |
| Command palette | `role="combobox"` with `aria-activedescendant` and a `listbox`. |
| Drawer | Focus moves in, focus returns to the opener, body scroll locked, `Escape` closes. |
| Side menu below 1024px | Focus moves in and returns to the opener, `Escape` closes. The page behind is `inert`, so `Tab` cannot reach it. A closed menu is out of the tab order. |
| Decorative marks | Dots, avatars, logos tiles, node field and skeletons are `aria-hidden` or `alt=""`. |
| Status not by colour | `Provenance` always pairs a dot with words. `EmailTrust` adds spoken meaning. Notification bell names the unread count. |
| Nav | Side rail is an `aside` labelled "Main". The current item has `aria-current="page"`. |
| Skeleton regions | `aria-busy` on the container, blocks hidden. |

### Gaps to know about

These are real gaps in the current code. Fixing one is a welcome contribution.

1. **Modal focus on close.** `Modal` moves focus into the dialog on open and hands it back on close, except when a field inside takes focus by itself (`autoFocus`).
2. **No focus trap.** Neither `Modal` nor `Drawer` keeps `Tab` inside the dialog. Focus can move to the page behind it.
3. **Tabs keyboard.** `Tabs` uses tab roles but not the arrow-key pattern, and every tab is in the tab order. Either add roving tabindex with arrow keys, or drop the tab roles.
4. **Tab panels.** `Tabs` renders the strip only. The panel that the caller renders has no `role="tabpanel"` or `aria-controls` link unless the caller adds it.
5. **Control border contrast.** Resting borders on inputs and secondary buttons (`line-strong`) are 1.7:1 in light and 1.4:1 in dark. WCAG 1.4.11 asks for 3:1. Hover and focus states are stronger.
6. **Faint text in dark on raised wells.** `ink-faint` on `surface-raised` is 4.2:1 in dark mode, under 4.5:1.
7. **No skip link.** There is no "Skip to content" link before the side rail.
8. **Unlabelled navigation.** The `nav` inside the side rail has no label of its own. The `aside` around it is labelled "Main".
9. **Command palette focus.** The palette opens with `aria-modal`, focuses its input with `autoFocus`, but it does not restore focus to the opener on close. It holds `Tab` inside the input, so focus does not escape while it is open.
10. **Dashboard kit sizes.** The `.dash` kit uses fixed pixel sizes, such as 12.5px and 13.5px text and a 30px small button. Fixed pixel text does not follow a changed browser font size. Rail rows and icon buttons grow to 44px on a phone or touch screen. Check the size of any other kit control you use there.
11. **Automated checks.** `package.json` lists no accessibility test tooling such as axe. Checks today are manual.

## How to check your change

Do these before you open a pull request.

1. **Keyboard pass.** Put the mouse away. Tab through the screen. Every control must be reachable, focus must be visible, and `Escape` must close what you opened.
2. **Screen reader pass.** Turn on VoiceOver (macOS) or NVDA (Windows). Check that labels, states and live updates are read.
3. **Both themes.** Switch with the theme menu. Look for faint text and borders.
4. **Zoom.** Zoom the page to 200% and check there is no overlap or sideways scroll.
5. **Reduced motion.** Turn it on in your operating system. Reload. The screen must still work.
6. **Browser tools.** Run the accessibility audit in your browser's developer tools. Treat each reported failure as a bug.
7. **Contrast.** For any new colour pair, compute the ratio. 4.5:1 for text, 3:1 for control boundaries.

## Reporting an accessibility problem

Open an issue in the `introlee-web` repository with the page, what you did, what happened, and the assistive technology and browser you used. Security problems go through the private process in `SECURITY.md` instead.
