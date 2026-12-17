// How notes are stored: one small note file (title, paper, page order) plus one file per page.
// Pen points are stored as whole numbers, each relative to the point before. That keeps page files
// several times smaller than plain decimal points.
import {
  PAPERS, isNote, newId,
  type Note, type Page, type Paper, type Point, type Stroke, type TextBox,
} from "./note.ts";

export interface StoredMeta {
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

export const toMeta = (note: Note): StoredMeta => ({
  format: 3,
  id: note.id,
  title: note.title,
  paper: note.paper,
  pinned: note.pinned,
  pages: note.pages.map(p => p.id),
});

export const toStoredPage = (page: Page): StoredPage => ({
  id: page.id,
  strokes: page.strokes.map(s => ({ ...s, points: encodePoints(s.points) })),
  texts: page.texts,
});

/** Rebuilds a note from its files. Throws if anything is missing or damaged. */
export function fromStored(meta: unknown, pages: unknown[]): Note {
  const m = meta as Partial<StoredMeta> | null;
  if (m?.format !== 3 || !Array.isArray(m.pages) || m.pages.length !== pages.length) {
    throw new Error("The note file is damaged.");
  }
  const decoded = pages.map(raw => {
    const page = raw as Partial<StoredPage> | null;
    return {
      id: page?.id,
      texts: page?.texts,
      strokes: Array.isArray(page?.strokes)
        ? page.strokes.map(s => ({ ...s, points: decodePoints((s as Partial<StoredStroke> | null)?.points) }))
        : null,
    };
  });
  const note = { format: 3, id: m.id, title: m.title, paper: m.paper, pinned: m.pinned, pages: decoded };
  if (!isNote(note) || note.pages.some((p, i) => p.id !== m.pages![i])) throw new Error("The note file is damaged.");
  return note;
}

/** Converts a note saved by version 0.2.0 (one file, format 2). Returns null for anything else. */
export function upgradeFromV2(v: unknown): Note | null {
  const old = v as { format?: unknown; paper?: unknown } | null;
  if (old?.format !== 2 || !PAPERS.includes(old.paper as Paper)) return null;
  const note: unknown = { ...old, format: 3, pinned: false };
  if (!isNote(note)) return null;
  // Match the precision new notes are stored with.
  for (const page of note.pages) {
    for (const s of page.strokes) s.points = decodePoints(encodePoints(s.points))!;
  }
  return note;
}

/** A copy with new ids, so it is saved as a separate note. */
export function copyNote(note: Note, title: string): Note {
  return {
    ...structuredClone(note),
    id: newId(),
    title,
    pinned: false,
    pages: note.pages.map(p => ({ ...structuredClone(p), id: newId() })),
  };
}
