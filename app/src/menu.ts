// Right-click menus: Windows menus in the app, menus drawn by the page in the web editor.
import { invoke, popupMenu } from "./platform.ts";

export type MenuEntry =
  | { text: string; action?: () => void; enabled?: boolean; checked?: boolean; items?: MenuEntry[] }
  | "separator";

/** In test mode, menus are stored on window.lastMenu instead of shown, so tests can run their actions. */
const testMode = invoke<boolean>("test_mode").catch(() => false);
let showing = false;

/** Shows a menu at a point in the window, or at the mouse if no point is given. */
export async function showMenu(entries: MenuEntry[], at?: { x: number; y: number }): Promise<void> {
  if (await testMode) {
    (window as unknown as { lastMenu: MenuEntry[] }).lastMenu = entries;
    return;
  }
  if (showing) return; // One menu at a time.
  showing = true;
  try {
    await popupMenu(entries, at);
  } finally {
    showing = false;
  }
}

/** Where to open a menu for an element when it was not opened with the mouse. */
export function below(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left, y: box.bottom };
}

/** Right-clicks open at the mouse. The menu key and Shift+F10 open below the element. */
export const menuPoint = (e: MouseEvent, element: Element) =>
  e.button === 2 && (e.clientX || e.clientY) ? undefined : below(element);
