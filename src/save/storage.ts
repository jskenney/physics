import { parseScene, serializeScene, type SceneDoc } from '../scene/schema';

const PREFIX = 'physics-workshop:v1:';
const AUTOSAVE = `${PREFIX}autosave`;
const SCENES = `${PREFIX}scenes`;

export interface SavedScene {
  name: string;
  savedAt: number;
  json: string;
}

/**
 * Saves live in this browser's local storage: no account, nothing leaves the
 * device. If the browser blocks storage, every call degrades to a no-op and
 * `available` is false so the interface can say so.
 */
export class Storage {
  readonly available: boolean;

  constructor(private backend: globalThis.Storage | null = safeLocalStorage()) {
    this.available = backend !== null;
  }

  private read(key: string): string | null {
    try {
      return this.backend?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): boolean {
    try {
      this.backend?.setItem(key, value);
      return this.backend !== null;
    } catch {
      return false;
    }
  }

  /** Small pieces of saved state (progress, preferences, level attempts) by name. */
  get(name: string): string | null {
    return this.read(PREFIX + name);
  }

  set(name: string, value: string): boolean {
    return this.write(PREFIX + name, value);
  }

  saveAuto(doc: SceneDoc): boolean {
    return this.write(AUTOSAVE, serializeScene(doc));
  }

  /** The scene from last time, or null if there is none or it is unreadable. */
  loadAuto(): SceneDoc | null {
    const json = this.read(AUTOSAVE);
    if (!json) return null;
    try {
      return parseScene(json);
    } catch {
      return null;
    }
  }

  list(): SavedScene[] {
    const raw = this.read(SCENES);
    if (!raw) return [];
    try {
      const all = JSON.parse(raw) as SavedScene[];
      return Array.isArray(all) ? all.filter((s) => typeof s?.name === 'string' && typeof s?.json === 'string') : [];
    } catch {
      return [];
    }
  }

  save(name: string, doc: SceneDoc): boolean {
    const clean = name.trim().slice(0, 40);
    if (!clean) return false;
    const rest = this.list().filter((s) => s.name !== clean);
    return this.write(SCENES, JSON.stringify([{ name: clean, savedAt: Date.now(), json: serializeScene(doc) }, ...rest]));
  }

  open(name: string): SceneDoc | null {
    const found = this.list().find((s) => s.name === name);
    if (!found) return null;
    try {
      return parseScene(found.json);
    } catch {
      return null;
    }
  }

  remove(name: string): void {
    this.write(SCENES, JSON.stringify(this.list().filter((s) => s.name !== name)));
  }
}

function safeLocalStorage(): globalThis.Storage | null {
  try {
    const s = globalThis.localStorage;
    const probe = `${PREFIX}probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** Offer the scene as a downloadable file. */
export function exportScene(doc: SceneDoc, name: string): void {
  const blob = new Blob([JSON.stringify(JSON.parse(serializeScene(doc)), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w -]+/g, '').trim() || 'scene'}.workshop.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function importScene(file: File): Promise<SceneDoc> {
  if (file.size > 5_000_000) throw new Error('That file is too large to be a scene.');
  return parseScene(await file.text());
}
