import { defaultSettings, type ToolId } from './core/settings';
import { Store } from './core/store';
import { Camera } from './input/camera';
import { InputManager } from './input/input';
import { EXAMPLES } from './levels/examples';
import { createPlanckWorld } from './physics/planck';
import { previewColorFor, Renderer, type Poof } from './render/renderer';
import { exportScene, importScene, Storage } from './save/storage';
import { bodyBounds, duplicateBodies, removeBodies, unionBounds, updateBodies } from './scene/edit';
import type { SceneDoc } from './scene/schema';
import { Simulation } from './sim/simulation';
import { createTools, type ToolContext } from './tools/tools';
import { buildUi, type UiActions } from './ui/ui';

const TOOL_KEYS: Record<string, ToolId> = {
  KeyD: 'crayon', KeyL: 'line', KeyB: 'rect', KeyC: 'circle', KeyP: 'polygon', KeyV: 'select', KeyE: 'eraser',
  Digit1: 'crayon', Digit2: 'line', Digit3: 'rect', Digit4: 'circle', Digit5: 'polygon', Digit6: 'select', Digit7: 'eraser',
};

export function startApp(root: HTMLElement) {
  const storage = new Storage();
  const settings = defaultSettings();
  const store = new Store(storage.loadAuto() ?? EXAMPLES[0]!.build());
  const sim = new Simulation(store.doc, createPlanckWorld);
  const camera = new Camera();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let poofs: Poof[] = [];
  let saveTimer = 0;

  const userBodies = (doc: SceneDoc) => doc.bodies.filter((b) => !b.locked);

  const actions: UiActions = {
    setTool(t) {
      tools[settings.tool].cancel();
      settings.tool = t;
      input.tool = tools[t];
      ui.canvas.style.cursor = tools[t].cursor;
      if (t !== 'select') store.select([]);
      refresh();
    },
    setKind(kind) {
      if (!applyToSelection((b) => ({ ...b, kind }))) settings.kind = kind;
      refresh();
    },
    setMaterial(material) {
      if (!applyToSelection((b) => ({ ...b, material }))) settings.material = material;
      refresh();
    },
    setColor(color) {
      const changed = applyToSelection((b) => {
        const { color: _old, ...rest } = b;
        return color ? { ...rest, color } : rest;
      });
      if (!changed) settings.color = color;
      refresh();
    },
    setThickness(t) {
      settings.thickness = t;
      refresh();
    },
    toggle(which) {
      settings[which] = !settings[which];
      refresh();
    },
    undo: () => store.undo(),
    redo: () => store.redo(),
    playPause() {
      sim.playing = !sim.playing;
      if (sim.playing) store.select([]);
      refresh();
    },
    reset() {
      sim.reset();
      refresh();
    },
    step() {
      sim.playing = false;
      store.select([]);
      sim.stepOnce();
      refresh();
    },
    setSpeed(s) {
      sim.speed = s;
    },
    clear() {
      const ids = new Set(userBodies(store.doc).map((b) => b.id));
      if (ids.size === 0) return;
      sim.reset();
      store.commit(removeBodies(store.doc, ids));
      ui.toast('Page cleared. Undo brings it back.');
    },
    zoom(factor) {
      camera.zoomAt(camera.width / 2, camera.height / 2, factor);
    },
    fit,
    duplicate() {
      if (sim.live || store.selection.size === 0) return;
      const d = 0.4;
      const out = duplicateBodies(store.doc, store.selection, d, d);
      if (out.ids.length === 0) return ui.toast('This page is full. Erase something to draw more.');
      store.commit(out.doc);
      store.select(out.ids);
    },
    deleteSelection() {
      if (sim.live || store.selection.size === 0) return;
      store.commit(removeBodies(store.doc, store.selection));
    },
    loadExample(id) {
      const ex = EXAMPLES.find((e) => e.id === id);
      if (ex) replaceScene(ex.build(), `${ex.name} loaded. Undo brings your page back.`);
    },
    saveScene(name) {
      const ok = storage.save(name, store.doc);
      ui.toast(ok ? `Saved “${name.trim()}” in this browser.` : 'Could not save here. Try “Save to a file”.');
      return ok;
    },
    openScene(name) {
      const doc = storage.open(name);
      if (doc) replaceScene(doc, `Opened “${name}”. Undo brings your page back.`);
      else ui.toast('That saved scene could not be read.');
    },
    deleteScene: (name) => storage.remove(name),
    exportScene: () => exportScene(store.doc, 'physics-workshop-scene'),
    importScene(file) {
      importScene(file).then(
        (doc) => replaceScene(doc, 'File opened. Undo brings your page back.'),
        (err: unknown) => ui.toast(`That file is not a Physics Workshop scene (${err instanceof Error ? err.message : 'unreadable'}).`),
      );
    },
    scenes: () => storage.list(),
  };

  const ui = buildUi(root, actions);
  const renderer = new Renderer(ui.canvas, camera);
  const input = new InputManager(ui.canvas, camera);

  const toolCtx: ToolContext = {
    camera,
    store,
    sim,
    settings,
    toast: ui.toast,
    poof(at) {
      if (!reducedMotion) poofs.push({ at, born: performance.now() });
    },
    placed() {},
  };
  const tools = createTools(toolCtx);
  input.tool = tools[settings.tool];
  input.onHover = (sx, sy) => tools[settings.tool].hover?.(sx, sy);

  /** Swapping the whole scene is an ordinary edit, so Undo restores the previous page. */
  function replaceScene(doc: SceneDoc, message: string) {
    sim.reset();
    store.select([]);
    store.commit(doc);
    fit();
    ui.toast(message);
  }

  function applyToSelection(fn: Parameters<typeof updateBodies>[2]): boolean {
    if (store.selection.size === 0) return false;
    if (sim.live) {
      ui.toast('Press Reset to move or change things.');
      return true;
    }
    store.commit(updateBodies(store.doc, store.selection, fn));
    return true;
  }

  function fit() {
    const box = unionBounds(store.doc.bodies.map((b) => bodyBounds(b, b.pose)));
    if (!box) return;
    const w = Math.max(box.maxX - box.minX, 8);
    const h = Math.max(box.maxY - box.minY + 5, 8);
    camera.zoom = Math.max(10, Math.min(60, (camera.width - 200) / w, (camera.height - 60) / h));
    camera.x = (box.minX + box.maxX) / 2;
    camera.y = (box.minY + box.maxY + 5) / 2;
  }

  function refresh() {
    const sel = store.doc.bodies.filter((b) => store.selection.has(b.id));
    const same = <T,>(pick: (b: (typeof sel)[number]) => T): T | null => (sel.every((b) => pick(b) === pick(sel[0]!)) ? pick(sel[0]!) : null);
    ui.refresh({
      settings,
      shown: sel.length
        ? { kind: same((b) => b.kind), material: same((b) => b.material), color: same((b) => b.color ?? null) }
        : { kind: settings.kind, material: settings.material, color: settings.color },
      canUndo: store.canUndo,
      canRedo: store.canRedo,
      playing: sim.playing,
      live: sim.live,
      selectionCount: sel.length,
      userBodies: userBodies(store.doc).length,
      storageAvailable: storage.available,
    });
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    storage.saveAuto(store.doc);
  }

  store.subscribe((doc, reason) => {
    sim.setScene(doc);
    refresh();
    if (reason !== 'preview') {
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(saveNow, 300);
    }
  });
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || ui.dialog.open) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === 'KeyZ') e.shiftKey ? store.redo() : store.undo();
    else if (mod && e.code === 'KeyY') store.redo();
    else if (mod && e.code === 'KeyD') actions.duplicate();
    else if (mod && e.code === 'KeyA') {
      actions.setTool('select');
      if (!sim.live) store.select(userBodies(store.doc).map((b) => b.id));
    } else if (mod || e.altKey) return;
    else if (e.code === 'Space') {
      // Acted on at key release, so holding Space to move the page does not also press Play.
      if (t instanceof HTMLButtonElement) return;
    } else if (e.code === 'Delete' || e.code === 'Backspace') actions.deleteSelection();
    else if (e.code === 'Escape') {
      tools[settings.tool].cancel();
      store.select([]);
    } else if (e.code === 'Enter') tools[settings.tool].confirm?.();
    else if (e.code === 'KeyR') actions.reset();
    else if (e.code === 'Period') actions.step();
    else if (e.code === 'KeyG') actions.toggle('snap');
    else if (TOOL_KEYS[e.code]) actions.setTool(TOOL_KEYS[e.code]!);
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || ui.dialog.open) return;
    const t = e.target;
    if (t instanceof HTMLButtonElement || t instanceof HTMLInputElement || t instanceof HTMLSelectElement) return;
    if (!input.spacePanned) actions.playPause();
  });

  new ResizeObserver(() => renderer.resize()).observe(ui.canvas);
  renderer.resize();
  fit();
  ui.canvas.style.cursor = tools[settings.tool].cursor;

  let last = performance.now();
  let wasLive = false;
  function frame(now: number) {
    sim.advance((now - last) / 1000);
    last = now;
    poofs = poofs.filter((p) => now - p.born < 450);
    renderer.draw({
      doc: store.doc,
      // While building, draw straight from the document so drags are instant.
      poseOf: (id) => (sim.live ? sim.renderPose(id) : undefined),
      overlays: tools[settings.tool].overlay(),
      selection: store.selection,
      previewColor: previewColorFor(settings.material, settings.color),
      showGrid: settings.snap,
      showHandles: settings.tool === 'select' && !sim.live,
      poofs,
      now,
    });
    if (sim.live !== wasLive) {
      wasLive = sim.live;
      refresh();
    }
    ui.clock.textContent = `${sim.time.toFixed(1)} s`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  refresh();
  if (!storage.available) ui.toast('This browser is blocking storage, so your page will not be kept. Use Scenes → Save to a file.');

  // Handle for automated browser tests.
  return { camera, sim, store, settings, actions };
}
