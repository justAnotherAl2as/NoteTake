// Updates: checked shortly after start and every 6 hours, plus the button in About.
// An update is downloaded in the background and only installed after the user agrees.

import { invoke } from "@tauri-apps/api/core";
import { ask } from "./dialog.ts";

const FIRST_CHECK_MS = 10_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

interface UpdateInfo {
  version: string;
  notes: string | null;
}

export interface UpdateOptions {
  /** Saves everything. Returns false if something could not be saved. */
  saveAll(): Promise<boolean>;
  /** False in tests, so they don't go online. */
  automatic: boolean;
}

/** Returns a function that checks now and says what happened. */
export function setupUpdates(o: UpdateOptions): () => Promise<string> {
  let busy = false;
  let declined: string | null = null; // Not offered again automatically until NoteTake restarts.

  async function check(manual: boolean): Promise<string> {
    if (busy) return "Already checking.";
    busy = true;
    try {
      const info = await invoke<UpdateInfo | null>("check_update");
      if (!info) return "You have the newest version.";
      if (!manual && declined === info.version) return "";
      await invoke("download_update");
      const now = await ask({
        title: `NoteTake ${info.version} is ready`,
        message: "NoteTake will save your notes, close, install the update and open again.",
        confirm: "Update now",
        cancel: "Later",
      });
      if (!now) {
        declined = info.version;
        return `NoteTake ${info.version} will be offered again the next time you open NoteTake.`;
      }
      if (!(await o.saveAll())) return "The update was not installed, because your notes could not be saved.";
      await invoke("install_update");
      return "Installing the update.";
    } catch (error) {
      return `Could not check for updates: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      busy = false;
    }
  }

  if (o.automatic) {
    // Being offline is normal, so automatic checks stay quiet unless there is an update.
    setTimeout(() => void check(false), FIRST_CHECK_MS);
    setInterval(() => void check(false), CHECK_EVERY_MS);
  }
  return () => check(true);
}
