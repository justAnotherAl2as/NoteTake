// Native right-click menus.
import { invoke } from "@tauri-apps/api/core";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { Menu, type MenuOptions } from "@tauri-apps/api/menu";

export type MenuEntry =
  | { text: string; action?: () => void; enabled?: boolean; checked?: boolean; items?: MenuEntry[] }
  | "separator";
type Item = NonNullable<MenuOptions["items"]>[number];

/** In test mode, menus are stored on window.lastMenu instead of shown, so tests can run their actions. */
const testMode = invoke<boolean>("test_mode").catch(() => false);
let showing = false;

function toItem(entry: MenuEntry): Item {
  if (entry === "separator") return { item: "Separator" };
  const { text, action, enabled = true, checked, items } = entry;
  if (items) return { text, enabled, items: items.map(toItem) };
  return checked === undefined ? { text, enabled, action } : { text, enabled, checked, action };
}

/** Shows a menu at a point in the window, or at the mouse if no point is given. */
export async function showMenu(entries: MenuEntry[], at?: { x: number; y: number }): Promise<void> {
  if (await testMode) {
    (window as unknown as { lastMenu: MenuEntry[] }).lastMenu = entries;
    return;
  }
  if (showing) return; // One menu at a time.
  showing = true;
  try {
    const menu = await Menu.new({ items: entries.map(toItem) });
    // popup() returns once the menu is closed. Closing a menu while another opens froze the app, so each
    // menu is released only after it is gone.
    await menu.popup(at ? new LogicalPosition(at.x, at.y) : undefined);
    await menu.close();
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
