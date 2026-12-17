// Undo and redo.

export interface Change {
  undo(): void;
  redo(): void;
}

export class History {
  private done: Change[] = [];
  private undone: Change[] = [];

  get canUndo() { return this.done.length > 0; }
  get canRedo() { return this.undone.length > 0; }

  /** Applies a change and remembers it. */
  run(change: Change): void {
    change.redo();
    this.done.push(change);
    this.undone = [];
  }
  undo(): boolean {
    const change = this.done.pop();
    if (!change) return false;
    change.undo();
    this.undone.push(change);
    return true;
  }
  redo(): boolean {
    const change = this.undone.pop();
    if (!change) return false;
    change.redo();
    this.done.push(change);
    return true;
  }
}
