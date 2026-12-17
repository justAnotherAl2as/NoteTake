// The mouse cursor over pages: a circle showing the size and color of what will be drawn.
import { strokeWidth } from "./ink.ts";
import { clamp } from "./note.ts";
import type { Settings } from "./page.ts";

const ERASER_WIDTH = 20;

export function inkCursor(settings: Settings, scale: number): string {
  const { tool } = settings;
  if (tool === "text") return "text";
  const width = tool === "eraser" ? ERASER_WIDTH : strokeWidth({ tool, size: settings.size, color: "", id: "", points: [] }, 0.5);
  const diameter = clamp(Math.round(width * scale), 6, 96);
  const size = diameter + 4;
  const c = size / 2;
  const fill = tool === "eraser" ? `fill="none"` : `fill="${settings.colors[tool]}" fill-opacity="0.45"`;
  // A white ring with a dark ring inside stays visible on any background.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
    `<circle cx="${c}" cy="${c}" r="${diameter / 2}" ${fill} stroke="#ffffff" stroke-width="2.5"/>` +
    `<circle cx="${c}" cy="${c}" r="${diameter / 2}" fill="none" stroke="#1d2433" stroke-width="1"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(c)} ${Math.round(c)}, crosshair`;
}
