# Page standards

Every pipeline (Find customers, Find a job, Meet people, Explore an industry) has the same kinds of page: a Home, lists, a page for how we choose, and records of past work. This page names the one file for each, so a page in one pipeline looks and works like the same page in another. Find customers was built first and is the example to copy from.

Paths are in the `introlee-web` repository. Three rules hold for all of it:

- Use these files. Do not copy one into a pipeline's folder, and do not build a second version.
- If one lacks something, add a prop to it. Every pipeline gets the change, so check the other pipelines' pages in the browser too.
- Leave out the parts a page has nothing for. An empty side column or a filter with one choice is worse than none.

## Page layouts

All are in `components/composed/screen/`.

| Page | File | What it lays out | Example |
| --- | --- | --- | --- |
| Home | `HomeTemplate.tsx` | A greeting and one line on what waits, the numbers, what to do now on the left, what is coming on the right | `founder/home/FounderHomePage.tsx` |
| A list | `ListPage.tsx` | Title and one main action, work that is running, how many, search and filters, the list, page numbers, and what the list means on the right | `founder/live/LiveCompetitorsPage.tsx` |
| How we choose | `ChoosePage.tsx` | The rules on the left and what they do to the person's own list on the right. Nothing is saved until the person says so | `rules/FounderChoosing.tsx` |
| Live work, History, Reports | `RecordPage.tsx` | What happened in one sentence, the numbers, then the record, with a side column when there is something to say about it | `founder/history/FounderHistoryPage.tsx` |

The examples are in `components/composed/journeys/`.

## Shared parts

| Need | File |
| --- | --- |
| Search bar, filters, list or table | `components/ui/ListTools.tsx`, with `FilterPanel.tsx` and `TickGroup.tsx` for the filters that do not fit in the bar |
| Page numbers | `components/ui/Pagination.tsx`, `hooks/usePagination.ts`, `lib/list-page.ts` |
| Side panel | `components/ui/SidePanel.tsx` (`SidePanel` and `PanelFrame`), `hooks/usePanelWidth.ts`, `lib/panel-width.ts` |
| Cards in a grid | `components/ui/ItemCard.tsx` in `components/ui/CardGrid.tsx` |
| A row of numbers | `components/ui/StatStrip.tsx` |
| Numbered steps of a pipeline | `components/ui/StepRail.tsx` |
| Work that is running | `components/ui/PipelineLoader.tsx`. It is the only loader for running work |
| Something is loading | `components/composed/screen/Skeletons.tsx`, built from `components/ui/Skeleton.tsx` |
| Nothing yet, or it failed | `EmptyBlock` and `ErrorBlock` in `components/composed/screen/Screen.tsx` |
| The filters hide everything | `components/composed/screen/NoMatch.tsx` |
| A whole page broke or does not exist | `app/error.tsx`, `app/(dashboard)/error.tsx`, `app/not-found.tsx`, with their words in `lib/page-errors.ts` |

## Lists

- **Search and filters appear from 4 items** (`needsTools`). A shorter list is read faster than it is searched. If a link has already narrowed a short list, show the tools anyway, or the person cannot undo it.
- **Leave out a filter nobody can use**, such as Location when no company gives one.
- **On a phone** the search box stays on the page and the filters go behind one Filters button. Pass `panel` to get this.
- **A page holds 10 rows or 12 cards** (`ROWS_PAGE`, `CARDS_PAGE`). Twelve fills rows of two and of three.
- **Page numbers** show the first two, the last two and those around the current page: 1 2 … 9 10. A list that fits on one page shows none.
- **A search or filter goes back to page 1.** Pass the search and filters to `usePagination` as `resetOn`.

## Side panel

A company, a person or a short form opens in a `SidePanel` over the page, so the list behind it keeps its place. Put a `PanelFrame` inside: its header and footer stay put and only the middle scrolls.

| `size` | Use |
| --- | --- |
| `form` | A few questions, or filters |
| `read` | One record |
| `work` | Work as it runs |

The person can drag the panel's left edge, or focus it and use the arrow keys, Home and End. The width is kept between 384px and the screen width less 120px, and each size remembers its own.

While the panel loads, keep the `PanelFrame` and put a skeleton in it that has the shape of the content. The shapes in `Skeletons.tsx` fill the box they are in and set no width, so they cannot spill out of the panel.

## Finished, still working, nothing found

A person who comes back to a page must be able to tell these apart without waiting:

| State | What the page says |
| --- | --- |
| Working | `PipelineLoader`, and that the person can leave and come back |
| Finished with results | That it finished, and how many |
| Finished with nothing | That it finished, what it looked for, how it looked, and what to do next |
| Failed | What could not load, and Try again |

"We could not find it" is never the last word. Say what the person can do, turn it into a question they can ask, or leave the line out.

## Order of what is shown

Results the person came for go first. What they told us goes last. On Home, a running search for customers shows companies, people and emails before the founder's own product.
