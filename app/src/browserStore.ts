// Small values kept in the browser storage. Browsers can block it (by school policy, for example). Then the
// values only last until the tab closes, and everything else keeps working.
const memory = new Map<string, string>();

export function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function writeStore(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked or full: the copy in memory is used.
  }
}
