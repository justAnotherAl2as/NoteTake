// App settings: language and theme. Stored in settings.json in the app's data folder (see docs/FORMAT.md,
// "App settings"). Once accounts exist, they will follow the account (docs/LATER.md).
import { LANGUAGES, systemLanguage, type Language } from "./i18n.ts";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export interface Prefs {
  language: Language;
  theme: Theme;
}

/** What settings.json holds. Fields this version does not know are kept, so newer versions don't lose theirs. */
export type StoredPrefs = Partial<Prefs> & Record<string, unknown>;

export const defaultPrefs = (systemLanguages: readonly string[]): Prefs =>
  ({ language: systemLanguage(systemLanguages), theme: "system" });

/** Reads settings.json. Missing, unknown or damaged values fall back to the defaults. */
export function readPrefs(text: string | null, systemLanguages: readonly string[]): { prefs: Prefs; stored: StoredPrefs } {
  let stored: StoredPrefs = {};
  try {
    const parsed: unknown = text === null ? {} : JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as StoredPrefs;
  } catch {
    // A damaged file is replaced the next time a setting changes.
  }
  const fallback = defaultPrefs(systemLanguages);
  const pick = <T extends string>(value: unknown, allowed: readonly T[], otherwise: T) =>
    allowed.includes(value as T) ? (value as T) : otherwise;
  return {
    prefs: {
      language: pick(stored.language, LANGUAGES, fallback.language),
      theme: pick(stored.theme, THEMES, fallback.theme),
    },
    stored,
  };
}

/** The text to write: the stored file with the changed values, unknown fields kept. */
export const writePrefs = (stored: StoredPrefs, prefs: Prefs): string =>
  JSON.stringify({ ...stored, language: prefs.language, theme: prefs.theme }, null, 2);
