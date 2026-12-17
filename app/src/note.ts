// The note format. These objects are saved to disk as JSON.

export type Point = [x: number, y: number, pressure: number];

export interface Stroke {
  id: string;
  color: string;
  size: number;
  points: Point[];
}
export interface TextBlock {
  id: string;
  type: "text";
  text: string;
}
export interface DrawingBlock {
  id: string;
  type: "drawing";
  height: number;
  strokes: Stroke[];
}
export type Block = TextBlock | DrawingBlock;

export interface Note {
  format: 1;
  id: string;
  title: string;
  blocks: Block[];
}

export const MAX_HEIGHT = 5000;

const newId = () => crypto.randomUUID();
export const newText = (text = ""): TextBlock => ({ id: newId(), type: "text", text });
export const newDrawing = (): DrawingBlock => ({ id: newId(), type: "drawing", height: 450, strokes: [] });
export const newStroke = (color: string, size: number): Stroke => ({ id: newId(), color, size, points: [] });
export const newNote = (): Note => ({ format: 1, id: newId(), title: "", blocks: [newText(), newDrawing(), newText()] });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNumber = (v: unknown): v is number => Number.isFinite(v);

function isStroke(v: unknown): v is Stroke {
  return isObject(v) && typeof v.id === "string" && typeof v.color === "string" && isNumber(v.size) &&
    Array.isArray(v.points) && v.points.length > 0 &&
    v.points.every(p => Array.isArray(p) && p.length === 3 && p.every(isNumber));
}
function isBlock(v: unknown): v is Block {
  if (!isObject(v) || typeof v.id !== "string") return false;
  if (v.type === "text") return typeof v.text === "string";
  return v.type === "drawing" && isNumber(v.height) && v.height > 0 && v.height <= MAX_HEIGHT &&
    Array.isArray(v.strokes) && v.strokes.every(isStroke);
}
export function isNote(v: unknown): v is Note {
  return isObject(v) && v.format === 1 && typeof v.id === "string" && typeof v.title === "string" &&
    Array.isArray(v.blocks) && v.blocks.every(isBlock);
}
