// Colors for parts of a text box. See "spans" in docs/FORMAT.md.
// Offsets count UTF-16 code units, as JavaScript strings do.

export interface Span {
  from: number;
  to: number;
  color: string;
}
interface Styled {
  text: string;
  color: string;
  spans?: Span[];
}

const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** One entry per character: its color, or null for the box's own color. Spans past the text are ignored. */
export function expand(box: Styled): (string | null)[] {
  const out: (string | null)[] = new Array(box.text.length).fill(null);
  for (const s of box.spans ?? []) {
    for (let i = Math.max(0, s.from); i < Math.min(s.to, out.length); i++) out[i] = sameColor(s.color, box.color) ? null : s.color;
  }
  return out;
}

/** Span fields this version doesn't know. They stay with their letters (docs/FORMAT.md, rule 2). */
type Extra = Record<string, unknown> | undefined;
function extras(box: Styled): Extra[] {
  const out: Extra[] = new Array(box.text.length).fill(undefined);
  for (const { from, to, color: _, ...rest } of box.spans ?? []) {
    out.fill(Object.keys(rest).length ? rest : undefined, Math.min(from, out.length), Math.min(to, out.length));
  }
  return out;
}

/** Turns per-character colors back into the fewest spans. Returns undefined when nothing differs from the box. */
function compact(colors: (string | null)[], base: string, extra: Extra[]): Span[] | undefined {
  const spans: Span[] = [];
  let lastExtra: Extra;
  for (let i = 0; i < colors.length; i++) {
    const c = colors[i] ?? base;
    if (sameColor(c, base) && !extra[i]) continue;
    const last = spans.at(-1);
    if (last && last.to === i && sameColor(last.color, c) && lastExtra === extra[i]) last.to = i + 1;
    else spans.push({ ...extra[i], from: i, to: i + 1, color: c.toLowerCase() });
    lastExtra = extra[i];
  }
  return spans.length ? spans : undefined;
}

/** The text split into pieces of one color each, for drawing. */
export function runs(box: Styled): { text: string; color: string }[] {
  const colors = expand(box);
  const out: { text: string; color: string }[] = [];
  for (let i = 0; i < colors.length; i++) {
    const color = colors[i] ?? box.color;
    const last = out.at(-1);
    if (last && last.color === color) last.text += box.text[i];
    else out.push({ text: box.text[i], color });
  }
  return out;
}

/** Spans after coloring the characters from..to. */
export function recolor(box: Styled, from: number, to: number, color: string): Span[] | undefined {
  const colors = expand(box);
  for (let i = Math.max(0, from); i < Math.min(to, colors.length); i++) colors[i] = color;
  return compact(colors, box.color, extras(box));
}

/** The color of the character before a position, which is what text typed there gets. */
export function colorBefore(box: Styled, at: number): string {
  const colors = expand(box);
  return (at > 0 ? colors[at - 1] : colors[0]) ?? box.color;
}

/**
 * Spans after the text changed to newText. New characters take `typing` if given, otherwise the color of the
 * first character they replace, otherwise the color of the character before them. `caret` is where the cursor ended up; it tells where the change was when the same
 * letter repeats.
 */
export function edit(box: Styled, newText: string, typing: string | null, caret = newText.length): Span[] | undefined {
  const old = box.text;
  let suffix = 0;
  while (suffix < old.length && suffix < newText.length && old[old.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix++;
  suffix = Math.min(suffix, Math.max(0, newText.length - caret));
  let prefix = 0;
  const limit = Math.min(old.length, newText.length) - suffix;
  while (prefix < limit && old[prefix] === newText[prefix]) prefix++;
  const colors = expand(box);
  const added = newText.length - prefix - suffix;
  // Typing over a selection keeps the color of what it replaces.
  const source = old.length - suffix > prefix || prefix === 0 ? prefix : prefix - 1;
  const change = <T>(list: T[], value: T): T[] =>
    [...list.slice(0, prefix), ...new Array<T>(added).fill(value), ...list.slice(old.length - suffix)];
  const extra = extras(box);
  return compact(change(colors, typing ?? colors[source] ?? null), box.color, change(extra, extra[source]));
}

export const isSpan = (v: unknown, isColor: (c: unknown) => boolean): v is Span => {
  const s = v as Partial<Span> | null;
  return typeof s === "object" && s !== null && Number.isInteger(s.from) && Number.isInteger(s.to) &&
    s.from! >= 0 && s.to! > s.from! && isColor(s.color);
};
