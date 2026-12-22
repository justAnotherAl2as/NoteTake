// Updates: checked shortly after start and every 6 hours, plus the button in About.
// An update is downloaded in the background and only installed after the user agrees.

import { invoke } from "./platform.ts";
import { ask } from "./dialog.ts";
import { t } from "./i18n.ts";

const FIRST_CHECK_MS = 10_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

interface UpdateInfo {
  version: string;
  notes: string | null;
}

export interface UpdateOptions {
  /** Saves everything. Returns false if something could not be saved. */
  saveAll(): Promise<boolean>;
  /** Shows a problem with an update the user agreed to. */
  report(problem: string): void;
  /** False in tests, so they don't go online. */
  automatic: boolean;
}

/** Returns a function that checks now and says what happened. */
export function setupUpdates(o: UpdateOptions): () => Promise<string> {
  let busy = false;
  let declined: string | null = null; // Not offered again automatically until NoteTake restarts.

  async function check(manual: boolean): Promise<string> {
    if (busy) return t.alreadyChecking;
    busy = true;
    let agreed = false;
    const problem = (text: string) => {
      if (agreed && !manual) o.report(text); // Nobody reads the result of an automatic check.
      return text;
    };
    try {
      const info = await invoke<UpdateInfo | null>("check_update");
      if (!info) return t.newest;
      if (!manual && declined === info.version) return "";
      await invoke("download_update");
      const now = await ask({
        title: t.updateReady(info.version),
        message: t.updateMessage,
        confirm: t.updateNow,
        cancel: t.later,
        unexpected: !manual,
      });
      if (!now) {
        declined = info.version;
        return t.offeredAgain(info.version);
      }
      agreed = true;
      if (!(await o.saveAll())) return problem(t.updateNotSaved);
      await invoke("install_update");
      return t.installing;
    } catch (error) {
      return problem(t.updateFailed(error instanceof Error ? error.message : String(error)));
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
