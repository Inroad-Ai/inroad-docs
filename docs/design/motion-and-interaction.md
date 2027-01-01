# Motion and interaction

This page sets the rules for animation, reduced motion, keyboard use and focus in the IntroLee web app. Motion is restrained. It shows that something changed state or arrived, and nothing more. The values here come from `styles/tokens.css`, `tailwind.config.ts`, `app/globals.css` and `lib/landing-motion.ts` in `introlee-web`.

## Principles

1. **Motion explains.** Use it to show a change of state, a new arrival or a change of hierarchy. Do not use it to decorate.
2. **Short.** Most transitions are 160ms. Larger arrivals are 360ms. 640ms is the ceiling.
3. **Never required.** Every animation is decorative. The resolved state must be correct and usable without it.
4. **Move the cheap properties.** Animate `opacity` and `transform`. `ProgressBar` scales its fill instead of resizing it, so the change runs on the compositor.
5. **One at a time.** Do not run several unrelated animations on one view.

## Duration and easing tokens

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `--motion-duration-fast` | 160ms | `duration-fast` | Hover, focus, colour changes, small arrivals (menus, dialogs). |
| `--motion-duration-base` | 360ms | `duration-base` | Drawers sliding in, progress connector colour, step text changes. |
| `--motion-duration-slow` | 640ms | `duration-slow` | Landing page reveals only. |
| `--motion-ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | `ease-standard` | Colour, fill and small movement. |
| `--motion-ease-emphasized` | `cubic-bezier(0.16, 1, 0.3, 1)` | `ease-emphasized` | Things arriving: dialogs, drawers, reveals. It decelerates hard, so arrivals feel settled. |

The same easing curves exist in TypeScript as `LANDING_EASE` and `LANDING_EASE_STANDARD` in `lib/landing-motion.ts`, because Framer Motion takes JavaScript objects. Keep both in step.

## Animation classes

Defined in `tailwind.config.ts`. Use these rather than writing new keyframes.

| Class | What it does | Where it is used |
| --- | --- | --- |
| `animate-fade-in` | Opacity 0 to 1 over 160ms. | New rows in `LiveSteps`. |
| `animate-fade-up` | Opacity 0 to 1 and 6px rise over 350ms. | The check mark that appears when a research step finishes. |
| `animate-pop-in` | Opacity, 8px rise and a scale from 0.98 over 160ms. | `Modal`, `Menu` panels. |
| `animate-slide-in-left`, `animate-slide-in-right` | Slide from the edge over 360ms. | `Drawer`. |
| `animate-slide-in-up` | Comes up from the bottom edge over 360ms. | `Modal` on a phone. |
| `animate-pulse-dot` | Dot fades to 45% and shrinks to 82%, loops every 1.4s. | `StatusDot` in the pending state: "still checking". |
| `animate-ring-pulse` | An amber ring breathes out and fades, loops every 1.6s. | `Eyebrow` with `dot="live"`: something is still running. |
| `animate-shimmer` | Opacity 100% to 55% and back, loops every 1.6s. | `Skeleton`. |
| `animate-indeterminate` | A segment sweeps across a bar, loops every 1.2s. | `FileUpload` while uploading or parsing. |
| `animate-spin` (Tailwind) | Rotation. | `Spinner`, `SpinnerIcon`. |

Looping animations (pulse, ring, shimmer, indeterminate, spin) mean "work is in progress". Remove them the moment the work ends.

## Where Framer Motion is used

Framer Motion is used for a few cases the class-based animations cannot cover: scroll reveals on the landing page (`ui/Reveal`), the landing hero, the command palette panel, and the pipeline board cards that reorder. Rules:

- Take the shared values from `lib/landing-motion.ts` (`LANDING_EASE`, `LANDING_VIEWPORT`).
- Reveal on scroll once (`once: true`), with `amount: 0.22`.
- Check reduced motion first. `Reveal` and the command palette both do.
- A section with its own distinct motion (a staggered group, an accordion) keeps its own `motion.div`. Do not bend `Reveal` into shapes it was not built for.

## Reduced motion

The app honours `prefers-reduced-motion: reduce` at three levels.

1. **Global CSS.** In `app/globals.css`, under the media query, every element gets `animation-duration: 0.01ms`, `animation-iteration-count: 1` and `transition-duration: 0.01ms`, and smooth scrolling is turned off. Content jumps to its end state at once. This covers every class in the table above.
2. **Framer Motion.** `useReducedMotion` (wrapped by `useLandingMotion` for hydration safety) makes `Reveal` render `initial: false` with a zero duration, and the command palette skip its entrance.
3. **JavaScript timing and canvas.**
   - `research-runs.tsx` drops its 400ms minimum dwell per phase when reduced motion is on, since there is nothing to watch.
   - `NodeField` draws one still frame instead of animating.

Rules for contributors:

- Use CSS animations and transitions where you can, so the global rule applies for free.
- If you use JavaScript animation (Framer Motion, `requestAnimationFrame`, timers that exist to pace visuals), read the media query and skip it.
- Test with the operating system setting on. Every screen must still make sense.
- `motion-safe:` can gate a class (the done check in `ResearchSteps` uses `motion-safe:animate-fade-up`).
- On the server, the first render assumes motion is allowed. `useLandingMotion` returns `false` until after mount so hydration matches.

## Interaction states

| Interaction | Feedback |
| --- | --- |
| Hover | Colour change over 160ms. A card lifts 2px. Never a layout shift. |
| Press | Buttons move down 1px. |
| Focus | Teal outline, see below. |
| Toggle | Immediate. A switch moves its thumb. |
| Success of an action | Inline notice, or the changed state itself. |
| Long wait | Spinner on the button, or a step list. See [Patterns](patterns.md). |

Hover must never be the only way to reach something. Anything revealed on hover also appears on keyboard focus, and is always visible on devices without hover (`@media (hover: none)`).

## Keyboard behaviour

What exists in the code today.

| Component | Keys |
| --- | --- |
| Everything native (buttons, links, inputs, selects, checkboxes) | Standard browser behaviour. Use the native element when you can. |
| `Modal` | `Escape` closes. Focus moves to the panel on open, unless a field inside takes it, and returns to the opener on close. Body scroll is locked. |
| `Drawer` | `Escape` closes. Focus moves to the panel on open and returns to the opener on close. Body scroll is locked. |
| `Menu` | `Enter` or `Space` opens. Focus moves to the first enabled item. `ArrowDown`, `ArrowUp`, `Home`, `End` move between items. `Escape` closes. `Tab` closes and returns focus to the trigger. It closes on outside click, scroll and resize. |
| Command palette | `Ctrl K` or `Cmd K` opens from anywhere. `ArrowUp` and `ArrowDown` move through results, `Enter` runs the selected one, `Escape` closes, `Tab` is held inside the input. |
| `TagInput` | `Enter` or `,` adds a tag. `Backspace` on an empty field removes the last tag. |
| `Tabs` | Each tab is a button, so `Tab` and `Enter` or `Space` work. Arrow-key movement between tabs is not implemented. |
| `PasswordInput` toggle | Skipped in the tab order on purpose. It still works by click and by screen reader. |

Rules for new components:

- Prefer a native element. A `div` with a click handler is not a button.
- An element that acts like a button but cannot be one needs `role`, `tabIndex` and `Enter` and `Space` handling.
- Open overlays close on `Escape`.
- Overlays restore focus to what opened them. Use `useRestoreFocus`.
- Overlays lock body scroll. Use `useBodyScrollLock`.
- Do not trap focus in the page except inside a modal overlay.
- Do not remove the focus outline. Restyle it only through the token.

## Focus

- **Global rule.** `:focus-visible` shows a 2px solid outline in `signal-teal` with a 2px offset (`app/globals.css`). It appears for keyboard use and not for most mouse clicks.
- **Text controls** (`Input`, `Textarea`, `Select`, `TagInput`) remove the default outline and show a teal ring at 30% opacity plus an `ink` border on focus. The change is visible against both themes.
- **Cards** with `interactive` take the stronger ring on `focus-within`.
- **Selection colour** is amber with `on-amber` text, so highlighted text stays readable.
- **Focus order** follows the DOM. Do not use positive `tabIndex` values.
- **Programmatic focus** is used when a dialog, a drawer or a menu opens. A short list of other places call `.focus()` after an action, such as returning to a trigger.
- **Scroll margin.** `html` has `scroll-padding-top: 5rem`, so jump links and focus do not land under the sticky header.

## Touch and pointer

- Menus and dialogs close on `pointerdown` outside, so they work for touch and mouse.
- Every button size is at least 44px tall below 640px and on touch screens.
- Do not rely on double click, right click or long press.
