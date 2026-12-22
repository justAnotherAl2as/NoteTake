// Saves changes one after the other: a moment after the last edit, and again by itself if saving failed.

export interface SaveOptions<C> {
  /** Collects what to write now. */
  take(): C;
  save(changes: C): Promise<void>;
  saved(changes: C): void;
  failed(changes: C, error: unknown): void;
  delayMs: number;
  retryMs: number;
}

export class SaveQueue<C> {
  /** True while there are edits that are not saved. */
  unsaved = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<unknown> = Promise.resolve();
  private options: SaveOptions<C>;

  constructor(options: SaveOptions<C>) {
    this.options = options;
  }

  /** Call after every edit. */
  changed(): void {
    this.unsaved = true;
    this.schedule(this.options.delayMs);
  }

  /**
   * Saves until nothing is left, including edits made while saving. Returns false if saving failed.
   * After `await flush()` returned true, code that runs without another `await` can't miss an edit.
   */
  async flush(): Promise<boolean> {
    this.clear();
    await this.run(async () => {
      while (this.unsaved && await this.saveOnce());
    });
    return !this.unsaved;
  }

  private run(task: () => Promise<unknown>): Promise<unknown> {
    this.running = this.running.catch(() => {}).then(task); // One bug must not stop all later saves.
    return this.running;
  }
  private async saveOnce(): Promise<boolean> {
    if (!this.unsaved) return true;
    this.unsaved = false;
    const changes = this.options.take();
    try {
      await this.options.save(changes);
    } catch (error) {
      this.unsaved = true;
      this.options.failed(changes, error);
      if (this.timer === undefined) this.schedule(this.options.retryMs);
      return false;
    }
    this.options.saved(changes);
    return true;
  }
  private schedule(ms: number): void {
    this.clear();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run(() => this.saveOnce());
    }, ms);
  }
  private clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
