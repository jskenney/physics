import type { SceneDoc } from '../scene/schema';

export type ChangeReason = 'commit' | 'preview' | 'undo' | 'redo' | 'load';
type Listener = (doc: SceneDoc, reason: ChangeReason) => void;

const MAX_HISTORY = 200;

/**
 * Holds the construction and its editing history.
 * Scene documents are treated as immutable: every edit produces a new one,
 * so history entries share everything that did not change.
 * This history is about edits only; it knows nothing about the simulation.
 */
export class Store {
  private undoStack: SceneDoc[] = [];
  private redoStack: SceneDoc[] = [];
  private listeners: Listener[] = [];
  /** The last committed document while a drag is being previewed. */
  private base: SceneDoc | null = null;
  selection = new Set<string>();
  /** A selected part (pin, glue, motor, spring or rope), if any. Never set together with bodies. */
  joint: string | null = null;
  /** Asked before each edit is recorded; answering false refuses it. Loading, undo and redo are never asked. */
  guard: ((next: SceneDoc, prev: SceneDoc) => boolean) | null = null;
  /** Applied to each edit before it is recorded, to keep the document consistent. */
  mend: ((next: SceneDoc) => SceneDoc) | null = null;

  constructor(public doc: SceneDoc) {}

  subscribe(fn: Listener): void {
    this.listeners.push(fn);
  }

  private emit(reason: ChangeReason): void {
    const ids = new Set(this.doc.bodies.map((b) => b.id));
    for (const id of this.selection) if (!ids.has(id)) this.selection.delete(id);
    if (this.joint && !this.doc.joints.some((j) => j.id === this.joint)) this.joint = null;
    for (const fn of this.listeners) fn(this.doc, reason);
  }

  /** Record an edit. Returns false, leaving everything as it was, if the page's rules refuse it. */
  commit(next: SceneDoc): boolean {
    const from = this.base ?? this.doc;
    this.base = null;
    if (next === from) {
      this.doc = next;
      this.emit('commit');
      return true;
    }
    if (this.mend) next = this.mend(next);
    if (this.guard && !this.guard(next, from)) {
      this.doc = from;
      this.emit('preview');
      return false;
    }
    this.undoStack.push(from);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.doc = next;
    this.emit('commit');
    return true;
  }

  /** Show an edit in progress (a drag) without recording it. */
  preview(next: SceneDoc): void {
    this.base ??= this.doc;
    this.doc = next;
    this.emit('preview');
  }

  cancelPreview(): void {
    if (!this.base) return;
    this.doc = this.base;
    this.base = null;
    this.emit('preview');
  }

  /** Replace the scene entirely (new, open, import). Clears history. */
  load(doc: SceneDoc): void {
    this.base = null;
    this.undoStack = [];
    this.redoStack = [];
    this.selection.clear();
    this.joint = null;
    this.doc = doc;
    this.emit('load');
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    this.cancelPreview();
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.doc);
    this.doc = prev;
    this.emit('undo');
  }

  redo(): void {
    this.cancelPreview();
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.doc);
    this.doc = next;
    this.emit('redo');
  }

  selectJoint(id: string | null): void {
    this.selection = new Set();
    this.joint = id;
    for (const fn of this.listeners) fn(this.doc, 'preview');
  }

  select(ids: Iterable<string>): void {
    this.selection = new Set(ids);
    this.joint = null;
    for (const fn of this.listeners) fn(this.doc, 'preview');
  }
}
