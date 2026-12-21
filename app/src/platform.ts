// Everything that differs between the Windows app and the web editor. This file is the Windows app's version.
// The web build uses platform.web.ts instead (see vite.config.ts), which must export the same things.
// Nothing outside the two platform files may import @tauri-apps.
import { getVersion } from "@tauri-apps/api/app";
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { Menu, type MenuOptions } from "@tauri-apps/api/menu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MenuEntry } from "./menu.ts";

export const IS_WEB: boolean = false;

/** Calls the Rust side (src-tauri/src/lib.rs). */
export const invoke = <T>(command: string, args?: Record<string, unknown>) => tauriInvoke<T>(command, args);

export const appVersion = () => getVersion();

/** The title bar follows the theme. null follows Windows. */
export function setWindowTheme(theme: "light" | "dark" | null): void {
  void getCurrentWindow().setTheme(theme).catch(() => {});
}

/** Runs before the window closes. The handler may cancel closing. */
export function onWindowClose(handler: (cancel: () => void) => Promise<void>): void {
  void getCurrentWindow().onCloseRequested(event => handler(() => event.preventDefault()));
}

/**
 * Saves a note file where the user chooses, with the Windows "Save as" dialog.
 * kind names the file type in the dialog. Resolves false if the user cancelled.
 */
export const saveNoteFile = (name: string, kind: string, content: string) =>
  tauriInvoke<boolean>("export_note", { name, kind, content });

/** Picking a color from anywhere on the screen. */
export const canPickFromScreen: boolean = true;

type Item = NonNullable<MenuOptions["items"]>[number];
function toItem(entry: MenuEntry): Item {
  if (entry === "separator") return { item: "Separator" };
  const { text, action, enabled = true, checked, items } = entry;
  if (items) return { text, enabled, items: items.map(toItem) };
  return checked === undefined ? { text, enabled, action } : { text, enabled, checked, action };
}

/** Shows a Windows menu and returns once it is closed. No point means "at the mouse". */
export async function popupMenu(entries: MenuEntry[], at?: { x: number; y: number }): Promise<void> {
  const menu = await Menu.new({ items: entries.map(toItem) });
  // popup() returns once the menu is closed. Closing a menu while another opens froze the app, so each
  // menu is released only after it is gone.
  await menu.popup(at ? new LogicalPosition(at.x, at.y) : undefined);
  await menu.close();
}
