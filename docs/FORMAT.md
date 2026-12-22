# NoteTake note format

**Current format: 3** (used since NoteTake 0.2.1)

This file is the contract for how notes are stored. The code must match it. If the code and this file disagree, the code is wrong.

Changing the format needs the project owner's approval (Al2as, GitHub `justAnotherAl2as`). Students' notes must keep working through every update.

## Rules for changing the format

1. **Add, don't change.** New features add new optional fields with a default value. The format number stays the same, and older notes keep working without conversion.
2. **Keep what you don't understand.** When NoteTake reads a field it doesn't know, it keeps the field and writes it back unchanged when saving. This lets an older version edit a note from a newer version without losing anything the newer version added, as long as the format number is the same.
3. **Never change a newer format.** If a note's `format` is higher than the app supports, the app does not open, rename, pin or save it. It says the note was made by a newer version of NoteTake. Moving it to the trash is still allowed, because that keeps all its files.
4. **Breaking changes are rare and never strand anyone.** If an old field has to change meaning or go away:
   - Raise the format number, and describe the new format here before writing the code.
   - Add a converter from every older format. Converters are never removed.
   - Keep the original files in the trash folder as a backup after converting.
5. **Tests enforce this.** Every format has sample notes in `app/tests/fixtures/format-<number>/`. Every build must open or convert all of them correctly. Sample notes are never edited after their format is released. Only new ones are added.

## Where notes live

The data folder is `%APPDATA%\io.github.notetake.app` on Windows. The `NOTETAKE_DATA_DIR` environment variable replaces it, for testing.

```text
<data folder>/
  settings.json            app settings: language and theme (since 0.4.0)
  notes/
    <note id>/
      note.json            the note: title, paper, pin, page order
      pages/
        <page id>.json     one file per page
  trash/                   deleted notes and backups of converted notes
```

- **IDs** are UUIDs: 36 characters made of hexadecimal digits and hyphens. They are used as folder and file names, so anything else is rejected.
- **Saving order:** the changed page files first, then `note.json`, then removing page files that `note.json` no longer lists. A crash part-way through can therefore never leave `note.json` pointing at a missing page.
- **Every file** is written to a `.tmp` file first and then renamed into place, so a crash never leaves half a file. Leftover `.tmp` files are ignored.
- **Text encoding** is UTF-8 JSON.

## `note.json`

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `format` | number | Always `3` for this format. |
| `id` | string | The note's ID. Must match its folder name. |
| `title` | string | The note's name. Can be empty. |
| `paper` | string | `"blank"`, `"lined"` or `"grid"`. Grid squares are 5 mm on A4 (1000 / 42 units); before 0.3.1 they were drawn at 8.4 mm. |
| `pinned` | boolean | Whether the note is pinned to the top of the list. |
| `pages` | array of strings | Page IDs in order. A note has at least one page. |

Example:

```json
{"format":3,"id":"0a0a0a0a-1111-4222-8333-444444444444","title":"Biology","paper":"grid","pinned":true,"pages":["0b0b0b0b-1111-4222-8333-444444444444"]}
```

## Page files: `pages/<page id>.json`

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `id` | string | The page's ID. Must match its file name and its place in `note.json`. |
| `strokes` | array | Pen and highlighter strokes, in drawing order. Later strokes are drawn on top. |
| `texts` | array | Text boxes. |

### Page size and units

A page is **1000 units wide and 1414 units tall** (A4 proportions). Position 0, 0 is the top-left corner, and y grows downwards. Everything on a page uses these units, so pages look the same at any window size.

### Strokes

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `id` | string | Unique within the note. |
| `tool` | string | `"pen"` or `"highlighter"`. |
| `color` | string | `#rrggbb`. Written in lowercase, read in either case. |
| `size` | number | 0.1 to 100. Pen line width is `size × (0.35 + 1.3 × pressure)`. Highlighter width is `size × 5`, drawn with the multiply blend mode. |
| `points` | array of whole numbers | The stroke's points, encoded as described below. At least one point. |

**Point encoding.** Each point is three whole numbers: x × 10, y × 10 and pressure × 100. So positions are kept to 0.1 units and pressure (0 to 1) to 0.01. The first point is stored as it is. Every later point is stored as the difference from the point before. The list is flat, three numbers per point.

Example: the points (100, 300, 0.5), (300, 320, 0.6) and (500, 300, 0.7) are stored as:

```json
[1000, 3000, 50,   2000, 200, 10,   2000, -200, 10]
```

The app skips pen samples closer than 0.3 units to the previous point, but readers must accept any points.

### Text boxes

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `id` | string | Unique within the note. |
| `x`, `y` | number | Top-left corner. `x` from 0 to 1000, `y` from 0 to 1414. |
| `width` | number | 1 to 1000. Text wraps at this width. The height follows the text. |
| `text` | string | Plain text. Line breaks are `\n`. Boxes without any text are not saved. |
| `color` | string | `#rrggbb`. |
| `size` | number | Font size in page units, 1 to 200. The line height is 1.35 × size. |
| `spans` | array | Optional (since 0.2.4). Parts of the text in other colors. Left out when all text is `color`. |

**Spans.** Each span is `{"from": number, "to": number, "color": "#rrggbb"}` and colors the characters from `from` up to, but not including, `to`. Positions count UTF-16 code units, as JavaScript strings do, starting at 0. Text outside every span uses the box's `color`. Writers keep spans sorted, without overlaps, and merge neighbors of the same color. Readers must accept spans in any order (a later span wins where they overlap) and ignore any part past the end of the text.

Example: "hello world" with "world" in red:

```json
{"text": "hello world", "color": "#1d2433", "spans": [{"from": 6, "to": 11, "color": "#ff0000"}]}
```

NoteTake 0.2.2 and 0.2.3 don't know `spans`. They show the whole box in `color` and keep the spans when saving, but don't move them when the text is edited, so colors can end up on the wrong letters.

## Older formats

These are converted to format 3 when NoteTake starts. The original file moves to `trash/<note id>.json`. If a format 3 note with the same ID already exists, the old file is never converted over it.

### Format 2 (NoteTake 0.2.0)

One file per note: `notes/<note id>.json`. It is the same as format 3, except:

- `pages` holds the full page objects instead of IDs.
- Stroke points are plain `[x, y, pressure]` triples with decimals.
- There is no `pinned` field.

**Conversion:** pages are split into page files, points are rounded to the format 3 precision, and `pinned` becomes `false`.

### Format 1 (NoteTake 0.1.x)

One file per note: `notes/<note id>.json`, with `format`, `id`, `title` and `blocks`. `blocks` is a list of text blocks (`{"type": "text", "text"}`) and drawing boxes (`{"type": "drawing", "height", "strokes"}`), stacked from top to bottom. Drawing boxes were 1000 units wide. Strokes had no `tool` field and used plain `[x, y, pressure]` points.

**Conversion:** blocks are laid out from the top, 60 units from the edges, on lined paper:

- **Text blocks** become text boxes 880 units wide, at size 20, in the color `#1d2433`. Empty text blocks are dropped.
- **Drawing boxes** keep their strokes, moved down to where the box was. Strokes become pen strokes.
- **Pages:** a new page starts whenever the content passes the bottom of a page. Each stroke and text box goes on the page where it starts.

## Single-file notes: `.notetake`

Added in 0.5.0. The web editor keeps nothing, so people download a note as one file, and the Windows app imports it with "Import note…". Since 0.6.0 the Windows app also exports notes as these files (**⋯ → Export…**). The file holds exactly what a note folder holds:

```json
{ "type": "notetake-note", "note": { ...note.json... }, "pages": [ { ...page file... }, ... ] }
```

- `type` is always `"notetake-note"`. Files without it are refused as "not a NoteTake note file".
- `note` is the content of `note.json`, including its `format` number, and `pages` are the page files in the order `note.pages` lists them. Both follow every rule in this document: a newer format is refused, unknown fields are kept.
- Importing gives the note, its pages, strokes and text boxes new ids, so importing the same file twice makes two notes and never replaces one.
- The file is UTF-8 JSON. Its name is the note's title with characters Windows does not allow removed.

## App settings: `settings.json`

Added in 0.4.0. Not part of a note, so it has no format number, but the same care applies: fields are only added, never renamed or given a new meaning, and unknown fields are kept when the file is saved.

```json
{ "language": "de", "theme": "dark" }
```

| Field | Values | Meaning |
| :--- | :--- | :--- |
| `language` | `"en"`, `"de"` | The app's language. If it is missing or unknown, the Windows language is used if NoteTake has it, else English. |
| `theme` | `"system"`, `"light"`, `"dark"` | The interface colors. `system` follows the Windows setting. Pages stay white in every theme. |

In the web editor the same values are kept in the browser's local storage. A missing or damaged file means the defaults are used. It is written the first time a setting changes. Once accounts exist, these settings will follow the account (see `docs/LATER.md`).

## Planned, not yet part of the format

- **Syncing** will not change the format of notes. Notes of an account will live in `accounts/<account id>/notes/`, with a `sync.json` next to that folder. The server keeps the version history. See `docs/BACKEND.md`.

## Format history

| Format | First version | Change |
| :--- | :--- | :--- |
| 1 | 0.1.0 | Text blocks and drawing boxes in one file. |
| 2 | 0.2.0 | Paper pages, highlighter, text boxes anywhere. Still one file. |
| 3 | 0.2.1 | One folder per note and one file per page, compact points, pinning. |
| 3 | 0.2.4 | Added the optional `spans` field to text boxes. |
| 3 | 0.5.0 | Added single-file `.notetake` notes for downloading and importing. Note folders did not change. |
