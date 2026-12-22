# Brand and assets

This page covers how to use the Inroad logo, where the brand files live, and the rules for third-party logos. The legal terms are in `TRADEMARKS.md` in the `inroad-web` repository. If this page and that file disagree, `TRADEMARKS.md` wins.

## The logo

The logo has two parts.

- **The mark.** A rounded square holding a path that runs up, turns right and ends in an arrowhead, with a small square at its foot. It reads as an inroad: a way in. It is drawn on a 32-unit grid with a 3-unit round stroke, so it holds up at 16px in a browser tab.
- **The wordmark.** "Inroad" set in the display serif (Newsreader) with slightly tight tracking.

The two together are the full logo. The mark alone is used where space is tight, such as a favicon or an avatar.

### Versions

| Version | Where | Notes |
| --- | --- | --- |
| Full logo, light | `.github/assets/inroad-logo-light.png` | 768 by 224 PNG. Amber tile, dark arrow, dark wordmark. For light backgrounds. |
| Full logo, dark | `.github/assets/inroad-logo-dark.png` | 768 by 224 PNG. Amber tile, dark arrow, cream wordmark. For dark backgrounds. |
| In-app logo | `components/ui/Logo.tsx` | SVG component with `variant="full"` or `variant="mark"`. Colours follow the theme tokens. |
| Favicon | `app/icon.svg` | The mark as a static SVG with literal colours. |
| Social preview | `.github/assets/inroad-preview.png` | 1440 by 900 screenshot used in the README. Not a logo. |

The README picks the right PNG for the reader's colour scheme with a `<picture>` element. Do the same wherever you show the logo on a page you do not render with our CSS.

### Use the component in the app

Inside the app, render the logo with `Logo` from `components/ui/Logo.tsx`. Do not copy the SVG into other files and do not redraw it.

```tsx
<Logo />                  // mark and wordmark
<Logo variant="mark" />   // mark only
```

The component sets the mark as `aria-hidden`, so give any link around it a name. The app shell does this: `<Link href="/overview" aria-label="Inroad home">`.

## Clear space

Keep a margin around the logo equal to the height of the mark's inner arrow glyph, about one third of the tile's height, on every side. Nothing else (text, images, edges of the container) may enter that space.

For the full logo this is roughly the width of the letter "I" in the wordmark. Use that as a quick check.

## Minimum size

| Version | Minimum |
| --- | --- |
| Mark only | 16px square. The grid was built for this size. |
| Full logo | 24px tall (mark height). The in-app header uses the 32px mark with the wordmark at 20px. |

Below these sizes use the mark alone, or leave the logo out.

## Colour

- The wordmark is `ink` on light backgrounds and cream on dark ones. It uses the `ink` token in the app, which flips with the theme.
- The mark on the PNG files is amber with a dark glyph, on both backgrounds.
- In the app component, the tile is `ink` and the glyph is `on-ink`, so the mark is a dark tile in light mode and a light tile in dark mode.
- Do not recolour the logo with other accents, gradients, or effects.
- Place the logo on backgrounds with enough contrast. The PNGs have transparent backgrounds.

## Do not

- Stretch, squash, rotate or skew the logo.
- Change the wordmark font, weight or spacing.
- Rearrange the mark and wordmark, or separate them inside the full logo.
- Add shadows, outlines, glows or animation.
- Put the logo on busy photos or low-contrast colours.
- Use the logo as a pattern or a decoration.
- Write the name as "InRoad" or "INROAD". See [Voice and content](voice-and-content.md#naming-the-product).

## Where brand files live

All paths are in `inroad-web`.

| Path | Contents |
| --- | --- |
| `components/ui/Logo.tsx` | The logo component. Source of truth for the artwork in the app. |
| `app/icon.svg` | The favicon. Next.js serves it automatically. |
| `.github/assets/` | README logo PNGs (light and dark) and the preview image. |
| `public/logos/` | Third-party logos for the Connections page (`apollo.svg`, `gmail.svg`, `hunter.png`, `prospeo.svg`). Not Inroad's own brand. |
| `public/templates/` | Career arc templates (`.docx`, `.md`). Not brand files. |
| `TRADEMARKS.md` | The trademark policy. |

When you change the artwork, update the component, the favicon and both PNGs together, or the brand will drift between surfaces.

## Trademark note

"Inroad", the Inroad logo and the Inroad wordmark are trademarks of the Inroad project and its maintainers. The repository license covers the code, not the name or the logo.

You may:

- Fork, study and modify the code, as the license allows.
- Say your project is "based on Inroad" or "compatible with Inroad", as long as that is true and does not suggest we made or endorse it.

You may not, without written permission:

- Use "Inroad" or the logo as the name, logo or domain of your own product or service.
- Use a name or logo that is confusingly similar.
- Suggest your fork or hosted service is the official Inroad.

If you publish a modified version, rename it and remove the Inroad logos from it. For permission or questions, use the contact in `TRADEMARKS.md`.

For contributors, this means: do not add the Inroad logo to a fork's marketing, and do not reuse it in a project that is not Inroad. Using it in a pull request to this repository is fine.

## Third-party logos

Logos for services such as Gmail, Apollo, Hunter and Prospeo appear in `public/logos/` and are shown on the Connections page. They belong to their owners. The rule is "works with" use only.

- Show a third-party logo only to say Inroad connects to that service.
- Do not imply partnership, sponsorship or endorsement. Do not place one beside our logo as if they were a joint mark.
- Use the logo as the owner supplies it. Do not recolour, crop, animate or alter it.
- Keep it at a modest size, never larger than the Inroad logo on the same screen.
- Show the service's name next to its logo (the cards do) so the name carries the meaning. The logo image itself is decorative (`alt=""`).
- Do not put a third-party logo on marketing pages as a "trusted by" mark.
- Before adding a new one, check the owner's brand guidelines and add it to `public/logos/` with the name in lower case. The README and `TRADEMARKS.md` already state that these marks belong to their owners. Add the new name to that list.
- Remove a logo if its owner asks.

Company logos shown inside company reports are different. They are fetched from the company's own domain, shown in a white tile (`chalk`), and replaced with a monogram if the image fails (`CompanyLogo`). They are data about the company, not part of our brand.

## Third-party licences for software

Dependency licences are listed in `THIRD_PARTY_LICENSES.md`. Fonts are loaded from Google Fonts through `next/font/google`: Newsreader, Schibsted Grotesk and IBM Plex Mono. Each is distributed under an open font licence by its authors.
