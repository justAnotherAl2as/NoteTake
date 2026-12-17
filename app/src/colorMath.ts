// Conversions between hex colors, RGB and HSV (hue, saturation, value).

export type Rgb = [r: number, g: number, b: number];
/** Hue in degrees (0 to 360). Saturation and value from 0 to 1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return [channel(5), channel(3), channel(1)];
}

export function rgbToHsv([r, g, b]: Rgb): Hsv {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue), range = max - Math.min(red, green, blue);
  let h = 0;
  if (range) {
    if (max === red) h = ((green - blue) / range) % 6;
    else if (max === green) h = (blue - red) / range + 2;
    else h = (red - green) / range + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? range / max : 0, v: max };
}

export const rgbToHex = (rgb: Rgb) => `#${rgb.map(c => c.toString(16).padStart(2, "0")).join("")}`;
export const hsvToHex = (hsv: Hsv) => rgbToHex(hsvToRgb(hsv));

/** Accepts #rgb or #rrggbb, with or without the #. Returns null for anything else. */
export function parseHex(text: string): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) return null;
  const hex = match[1].length === 3 ? [...match[1]].map(c => c + c).join("") : match[1];
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}
