// The note format. These objects are saved to disk as JSON.

import { isSpan, type Span } from "./textStyle.ts";

export type Point = [x: number, y: number, pressure: number];
export type InkTool = "pen" | "highlighter";
export type Paper = "blank" | "lined" | "grid";

export interface Stroke {
  id: string;
  tool: InkTool;
  color: string;
  size: number;
  points: Point[];
}
/** A text box placed anywhere on a page. Positions and sizes are in page units. */
export interface TextBox {
  id: string;
  x: number;
  y: number;
  width: number;
  text: string;
  color: string;
  size: number;
  /** Parts of the text in other colors. Optional; see docs/FORMAT.md. */
  spans?: Span[];
}
export interface Page {
  id: string;
  strokes: Stroke[];
  texts: TextBox[];
}
export interface Note {
  format: 3;
  id: string;
  title: string;
  paper: Paper;
  pinned: boolean;
  pages: Page[];
}

/** Pages use fixed units with A4 proportions, so they scale to any window. */
export const PAGE_WIDTH = 1000;
export const PAGE_HEIGHT = 1414;
export const PAPERS: readonly Paper[] = ["blank", "lined", "grid"];
const MIN_TEXT_WIDTH = 160;
/** Pen samples closer than this to the previous one are skipped. */
export const MIN_POINT_DISTANCE = 0.3;
export const PEN_SIZES = { min: 0.5, max: 30 };
export const TEXT_SIZES = { min: 6, max: 120 };

export const newId = () => crypto.randomUUID();
export const newPage = (): Page => ({ id: newId(), strokes: [], texts: [] });
export const newNote = (): Note => ({ format: 3, id: newId(), title: "", paper: "lined", pinned: false, pages: [newPage()] });
export const newStroke = (tool: InkTool, color: string, size: number): Stroke =>
  ({ id: newId(), tool, color, size, points: [] });

export function newTextBox(x: number, y: number, color: string, size: number): TextBox {
  const left = clamp(x, 0, PAGE_WIDTH - MIN_TEXT_WIDTH - 20);
  return {
    id: newId(),
    x: left,
    y: clamp(y, 0, PAGE_HEIGHT - size * 1.5),
    width: Math.min(500, PAGE_WIDTH - 20 - left),
    text: "",
    color,
    size,
  };
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNumber = (v: unknown): v is number => Number.isFinite(v);
const inRange = (v: unknown, min: number, max: number) => isNumber(v) && v >= min && v <= max;
/** Only plain #rrggbb colors, because colors are put into styles. */
export const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export function isStroke(v: unknown): v is Stroke {
  return isObject(v) && typeof v.id === "string" && (v.tool === "pen" || v.tool === "highlighter") &&
    isColor(v.color) && inRange(v.size, 0.1, 100) && Array.isArray(v.points) && v.points.length > 0 &&
    v.points.every(p => Array.isArray(p) && p.length === 3 && p.every(isNumber));
}
function isTextBox(v: unknown): v is TextBox {
  return isObject(v) && typeof v.id === "string" && typeof v.text === "string" && isColor(v.color) &&
    inRange(v.x, 0, PAGE_WIDTH) && inRange(v.y, 0, PAGE_HEIGHT) && inRange(v.width, 1, PAGE_WIDTH) &&
    inRange(v.size, 1, 200) && (v.spans === undefined || (Array.isArray(v.spans) && v.spans.every(s => isSpan(s, isColor))));
}
export function isPage(v: unknown): v is Page {
  return isObject(v) && typeof v.id === "string" && Array.isArray(v.strokes) && v.strokes.every(isStroke) &&
    Array.isArray(v.texts) && v.texts.every(isTextBox);
}
export function isNote(v: unknown): v is Note {
  return isObject(v) && v.format === 3 && typeof v.id === "string" && typeof v.title === "string" &&
    typeof v.pinned === "boolean" && PAPERS.includes(v.paper as Paper) && Array.isArray(v.pages) && v.pages.length > 0 && v.pages.every(isPage);
}
