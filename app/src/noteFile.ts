// How notes are stored: one small note file (title, paper, page order) plus one file per page.
// Pen points are stored as whole numbers, each relative to the point before. That keeps page files
// several times smaller than plain decimal points.
import {
  PAGE_HEIGHT, PAPERS, isNote, isStroke, newId, newPage,
  type Note, type Page, type Paper, type Point, type Stroke, type TextBox,
} from "./note.ts";

export interface StoredMeta {
  [unknown: string]: unknown;
  format: 3;
  id: string;
  title: string;
  paper: Paper;
  pinned: boolean;
  pages: string[];
}
export interface StoredStroke extends Omit<Stroke, "points"> {
  points: number[];
}
export interface StoredPage {
  [unknown: string]: unknown;
  id: string;
  strokes: StoredStroke[];
  texts: TextBox[];
}

/** Positions are kept to 0.1 page units and pressure to 0.01, the same precision the app records. */
const POSITION = 10;
const PRESSURE = 100;

export function encodePoints(points: Point[]): number[] {
  const values: number[] = [];
  let [lastX, lastY, lastP] = [0, 0, 0];
  for (const [x, y, p] of points) {
    const [X, Y, P] = [Math.round(x * POSITION), Math.round(y * POSITION), Math.round(p * PRESSURE)];
    values.push(X - lastX, Y - lastY, P - lastP);
    [lastX, lastY, lastP] = [X, Y, P];
  }
  return values;
}

export function decodePoints(values: unknown): Point[] | null {
  if (!Array.isArray(values) || !values.length || values.length % 3 || !values.every(Number.isSafeInteger)) return null;
  const points: Point[] = [];
  let [x, y, p] = [0, 0, 0];
  for (let i = 0; i < values.length; i += 3) {
    x += values[i];
    y += values[i + 1];
    p += values[i + 2];
    points.push([x / POSITION, y / POSITION, p / PRESSURE]);
  }
  return points;
}

/** The format this version reads and writes. See docs/FORMAT.md before changing anything here. */
export const FORMAT = 3;

/** The note was made by a newer NoteTake. It must not be changed (docs/FORMAT.md, rule 3). */
export class NewerFormatError extends Error {
  constructor() {
    super("This note was made by a newer version of NoteTake. Update NoteTake to open it.");
  }
}
/** The note's files are missing parts or don't fit together. The app shows this in the user's language. */
export class DamagedNoteError extends Error {
  constructor() {
    super("The note file is damaged.");
  }
}
export const isNewer = (meta: unknown) => {
  const format = (meta as { format?: unknown } | null)?.format;
  return typeof format === "number" && format > FORMAT;
};

// Unknown fields are copied through on purpose (docs/FORMAT.md, rule 2), so the spreads below keep them.

export function toMeta(note: Note): StoredMeta {
  const { pages, ...rest } = note;
  return { ...rest, format: 3, pages: pages.map(p => p.id) };
}

export const toStoredPage = (page: Page): StoredPage => ({
  ...page,
  texts: page.texts.filter(t => t.text.trim()), // Empty boxes go away when they are left, so they are not kept.
  strokes: page.strokes.map(s => ({ ...s, points: encodePoints(s.points) })),
});

/** Rebuilds a note from its files. Throws if anything is missing or damaged, or if the note is newer. */
export function fromStored(meta: unknown, pages: unknown[]): Note {
  if (isNewer(meta)) throw new NewerFormatError();
  const m = meta as Partial<StoredMeta> | null;
  if (m?.format !== 3 || !Array.isArray(m.pages) || m.pages.length !== pages.length) {
    throw new DamagedNoteError();
  }
  const decoded = pages.map(raw => {
    const page = raw as Partial<StoredPage> | null;
    return {
      ...page,
      strokes: Array.isArray(page?.strokes)
        ? page.strokes.map(s => ({ ...s, points: decodePoints((s as Partial<StoredStroke> | null)?.points) }))
        : null,
    };
  });
  const note = { ...m, pages: decoded };
  if (!isNote(note) || note.pages.some((p, i) => p.id !== m.pages![i])) throw new DamagedNoteError();
  return note;
}

/** Rounds points to the precision format 3 stores. */
function roundPoints(note: Note): Note {
  for (const page of note.pages) {
    for (const s of page.strokes) s.points = decodePoints(encodePoints(s.points))!;
  }
  return note;
}

/** Converts a note saved by version 0.2.0 (format 2). Returns null for anything else. */
export function upgradeFromV2(v: unknown): Note | null {
  const old = v as { format?: unknown; paper?: unknown } | null;
  if (old?.format !== 2 || !PAPERS.includes(old.paper as Paper)) return null;
  const note: unknown = { ...old, format: 3, pinned: false };
  return isNote(note) ? roundPoints(note) : null;
}

const V1 = { margin: 60, gap: 20, textWidth: 880, textSize: 20, textColor: "#1d2433", lineHeight: 1.35 };

/**
 * Converts a note saved by version 0.1.x (format 1): text blocks and drawing boxes stacked from the top.
 * They are laid out on lined pages; each item goes on the page where it starts. Returns null for anything else.
 */
export function upgradeFromV1(v: unknown): Note | null {
  const old = v as { format?: unknown; id?: unknown; title?: unknown; blocks?: unknown } | null;
  if (old?.format !== 1 || typeof old.id !== "string" || typeof old.title !== "string" || !Array.isArray(old.blocks)) {
    return null;
  }
  const items: ({ top: number; box: TextBox } | { top: number; stroke: Stroke })[] = [];
  let y = V1.margin;
  for (const raw of old.blocks) {
    const block = raw as { type?: unknown; text?: unknown; height?: unknown; strokes?: unknown } | null;
    if (block?.type === "text" && typeof block.text === "string") {
      if (!block.text.trim()) continue;
      items.push({ top: y, box: { id: newId(), x: V1.margin, y, width: V1.textWidth, text: block.text, color: V1.textColor, size: V1.textSize } });
      y += block.text.split("\n").length * V1.textSize * V1.lineHeight + V1.gap;
    } else if (block?.type === "drawing" && Number.isFinite(block.height) && Array.isArray(block.strokes)) {
      for (const rawStroke of block.strokes) {
        const s = rawStroke as { id?: unknown; color?: unknown; size?: unknown; points?: unknown } | null;
        const points = Array.isArray(s?.points)
          ? s.points.map(p => (Array.isArray(p) ? [p[0], p[1] + y, p[2]] : p))
          : null;
        const stroke = { id: typeof s?.id === "string" ? s.id : newId(), tool: "pen", color: s?.color, size: s?.size, points };
        if (!isStroke(stroke)) return null;
        items.push({ top: Math.min(...stroke.points.map(p => p[1])), stroke });
      }
      y += (block.height as number) + V1.gap;
    } else {
      return null;
    }
  }
  const pages: Page[] = [newPage()];
  for (const item of items) {
    const index = Math.max(0, Math.floor(item.top / PAGE_HEIGHT));
    while (pages.length <= index) pages.push(newPage());
    const shift = index * PAGE_HEIGHT;
    if ("box" in item) {
      item.box.y = Math.min(item.box.y - shift, PAGE_HEIGHT - item.box.size * 1.5);
      pages[index].texts.push(item.box);
    } else {
      item.stroke.points = item.stroke.points.map(([px, py, pp]) => [px, py - shift, pp]);
      pages[index].strokes.push(item.stroke);
    }
  }
  const note: unknown = { format: 3, id: old.id, title: old.title, paper: "lined", pinned: false, pages };
  return isNote(note) ? roundPoints(note) : null;
}

/** Converts any older format this version knows. */
export const upgradeOld = (v: unknown) => upgradeFromV2(v) ?? upgradeFromV1(v);

/** A copy with new ids everywhere, so it is saved as a separate note. */
export function copyNote(note: Note, title: string): Note {
  return {
    ...structuredClone({ ...note, pages: [] }),
    id: newId(),
    title,
    pinned: false,
    pages: note.pages.map(page => {
      const copy = structuredClone(page);
      for (const item of [...copy.strokes, ...copy.texts]) item.id = newId();
      return { ...copy, id: newId() };
    }),
  };
}

/* ---------- Single-file notes (.notetake): downloads from the web editor, imports into the app ---------- */

export const NOTE_FILE_TYPE = "notetake-note";
export const NOTE_FILE_EXTENSION = ".notetake";

/** The file is not a NoteTake note at all. */
export class NotANoteFileError extends Error {
  constructor() {
    super("This is not a NoteTake note file.");
  }
}

/** One note in one file: note.json and the page files, exactly as they are stored. See docs/FORMAT.md. */
export function toNoteFile(note: Note): string {
  return JSON.stringify({ type: NOTE_FILE_TYPE, note: toMeta(note), pages: note.pages.map(toStoredPage) });
}

/** Reads a .notetake file. Throws NotANoteFileError, NewerFormatError or DamagedNoteError. */
export function fromNoteFile(text: string): Note {
  let file: { type?: unknown; note?: unknown; pages?: unknown } | null;
  try {
    file = JSON.parse(text);
  } catch {
    throw new NotANoteFileError();
  }
  if (!file || typeof file !== "object" || file.type !== NOTE_FILE_TYPE) throw new NotANoteFileError();
  if (!Array.isArray(file.pages)) throw new DamagedNoteError();
  return fromStored(file.note, file.pages);
}

/** A file name for downloading a note. */
export function noteFileName(title: string, fallback: string): string {
  const allowed = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim();
  // Cut by whole characters, because half an emoji is not valid text.
  const name = [...allowed].slice(0, 80).join("").replace(/[. ]+$/, "") || fallback;
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name); // Windows keeps these names for devices.
  return (reserved ? "_" : "") + name + NOTE_FILE_EXTENSION;
}
