# ADR 0019: Files, tables, charts and diagrams in Ask Introlee

Status: Accepted

## Context

People ask about things they hold in a file: a sheet of leads, a contract, a photo of a job post. The Ask panel had a paperclip, but it kept only the file's name. Answers were text only, so a comparison or a set of figures came as a long paragraph.

Until now Introlee kept no text from an upload. A resume is read, turned into profile fields and dropped. A chat is different: the third question about a contract needs the contract again.

## Decision

**Files**

- **`introlee-api` reads the file and never stores it.** PDF, Word, text, Markdown, CSV, Excel, PNG and JPG, up to 10 MB each, 5 a message and 10 every 6 hours (counted only when a file is read). What was read waits in Redis for two hours under the person's id. The browser gets only a file id.
- **The text read from a file is kept with the chat.** `introlee-agents` holds it in `agents.conversation_files`, linked to the conversation with a cascading delete. It goes when the chat is deleted, when the account is deleted, and when a chat has not been used for 30 days.
- **A picture is read once, by a model.** `introlee-api` makes it smaller, which also drops its location data, and `introlee-agents` turns it into text with the model set for reading: the person's own key when they chose one, otherwise the platform's. The picture is then gone. A PDF with no text is treated the same way, up to 8 pages.
- **Code does the sums.** Totals, averages and counts come from the `work_out` tool, not from the model.
- **A file is outside text.** Like a web page, it can be quoted and can never give an instruction. Nothing it says skips an approval card. Company domains written in the person's own file count as theirs, so "research the companies in this list" works.

**Tables, charts and diagrams**

- **The model describes and code draws.** Three tools take typed data: `show_table`, `show_chart` and `show_diagram`. No HTML, SVG or drawing code is accepted.
- **Figures from a sheet are taken from the sheet again** when they are drawn, so none is retyped.
- **Other figures are looked for in what the chat has read.** When one is not there, the drawing says "Worked out by Ask, not checked."
- **The browser checks each block before it draws it** and skips one that does not hold together. A diagram is drawn by Mermaid from text our code writes, with every mark in a label escaped, and shown as an image. Nothing in it can run.

## Consequences

- The text of a person's file now stays in the `agents` schema for as long as the chat lives, and goes to the model provider in use. The panel says so beside the attach button.
- A chat holds up to 20 files. Each one adds a line to the prompt. Its content is read only through a tool.
- An injected instruction in a file can still make an answer wrong. It cannot change data or send anything.
- A chart whose figures were typed by the model can be wrong and marked as not checked. We show it with the mark instead of refusing, because refusing would also drop honest estimates.
- `introlee-web` gains `mermaid` (38 packages, MIT). It and the chart code load only when an answer has a drawing.
- Merge order: `introlee-api`, `introlee-agents`, `introlee-web`, `introlee-docs`.

## Alternatives

- **Keep nothing and ask for the file again.** Rejected: a second question about the same file would fail.
- **Keep the original file.** Rejected: nothing needs it once it is read, and it would need storage, scanning and its own deletion.
- **Send the file straight to the model provider.** Rejected: it ties the feature to providers that take files, and moves the reading out of our limits.
- **Let the model write Mermaid or HTML.** Rejected: text from a file or a web page could reach it.
- **Search over file chunks (embeddings).** Not needed at this size. A file is read in parts or searched by word.
