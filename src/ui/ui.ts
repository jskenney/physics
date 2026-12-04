import { CRAYON_COLORS, THICKNESSES, type Settings, type ToolId } from '../core/settings';
import { EXAMPLES } from '../levels/examples';
import { allMaterials, getMaterial } from '../materials/registry';
import type { Complexity } from '../save/progress';
import type { SavedScene } from '../save/storage';
import type { BodyKind } from '../scene/schema';
import { icon } from './icons';

export interface UiActions {
  setTool(t: ToolId): void;
  setKind(k: BodyKind): void;
  setMaterial(id: string): void;
  setColor(c: string | null): void;
  setThickness(t: number): void;
  toggle(which: 'tidy' | 'snap'): void;
  undo(): void;
  redo(): void;
  playPause(): void;
  reset(): void;
  step(): void;
  setSpeed(s: number): void;
  clear(): void;
  zoom(factor: number): void;
  fit(): void;
  duplicate(): void;
  deleteSelection(): void;
  loadExample(id: string): void;
  saveScene(name: string): boolean;
  openScene(name: string): void;
  deleteScene(name: string): void;
  exportScene(): void;
  importScene(file: File): void;
  scenes(): SavedScene[];
  hint(): void;
  hintMore(): void;
  replay(): void;
}

export interface UiState {
  settings: Settings;
  /** What the object panel shows: the selection's properties, or the next drawing's. */
  shown: { kind: BodyKind | null; material: string | null; color: string | null };
  canUndo: boolean;
  canRedo: boolean;
  playing: boolean;
  live: boolean;
  selectionCount: number;
  userBodies: number;
  storageAvailable: boolean;
  /** The puzzle being played, or null in the sandbox. */
  level: { number: number; title: string; goal: string } | null;
  /** Tools and materials on offer right now. */
  tools: ToolId[];
  materials: string[];
  complexity: Complexity;
  steps: number;
}

export interface HintView {
  text: string;
  /** What the "more help" button says, or null when there is no more to give. */
  more: string | null;
}

export interface WinView {
  title: string;
  pieces: number;
  time: number;
  fresh: string[];
  /** Where "Next puzzle" goes, or null after the last one. */
  next: string | null;
}

const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'crayon', label: 'Draw', key: 'D' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'rect', label: 'Box', key: 'B' },
  { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'polygon', label: 'Shape', key: 'P' },
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'eraser', label: 'Erase', key: 'E' },
];

const KINDS: { id: BodyKind; label: string; icon: string; tip: string }[] = [
  { id: 'dynamic', label: 'Moving', icon: 'moving', tip: 'Falls and can be pushed' },
  { id: 'fixed', label: 'Fixed', icon: 'fixed', tip: 'Pinned in place' },
  { id: 'decor', label: 'Decoration', icon: 'decor', tip: 'Just a drawing; nothing touches it' },
];

export function buildUi(root: HTMLElement, act: UiActions) {
  root.innerHTML = `
    <header class="bar top">
      <a class="btn" id="back" href="#/" title="Leave this page (your work is kept)">‹ <span id="back-label">Menu</span></a>
      <h1 id="title">Sandbox</h1>
      <button type="button" class="btn" data-act="scenes" title="Open, save and example scenes">${icon('scenes', 20)}<span>Scenes</span></button>
      <span class="chip" id="mode">Building</span>
      <span class="goal" id="goal" hidden></span>
      <span class="spacer"></span>
      <span class="note" id="tip"></span>
      <button type="button" class="btn" data-act="hint" id="hint-button" title="Stuck? Hints are free" hidden>? <span>Hint</span></button>
    </header>
    <div class="stage">
      <canvas id="world" aria-label="Drawing page" tabindex="0"></canvas>
      <p class="empty-hint" id="empty">Draw something, then press Play</p>
      <nav class="rail left" aria-label="Tools">
        <div class="rail-body">
          ${TOOLS.map((t, i) => `<button type="button" class="tool" data-tool="${t.id}" title="${t.label} (${t.key} or ${i + 1})" aria-pressed="false">${icon(t.id, 26)}<span>${t.label}</span></button>`).join('')}
        </div>
        <button type="button" class="rail-tab" data-collapse="left" title="Hide or show tools" aria-label="Hide or show tools">${icon('chevron', 16)}</button>
      </nav>
      <aside class="rail right" aria-label="Object properties">
        <button type="button" class="rail-tab" data-collapse="right" title="Hide or show properties" aria-label="Hide or show properties">${icon('chevron', 16)}</button>
        <div class="rail-body">
          <h2 id="panel-title">Next drawing</h2>
          <div class="group" role="group" aria-label="Kind">
            ${KINDS.map((k) => `<button type="button" class="opt wide" data-kind="${k.id}" title="${k.tip}" aria-pressed="false">${icon(k.icon, 20)}<span>${k.label}</span></button>`).join('')}
          </div>
          <h3>Material</h3>
          <div class="group grid2" role="group" aria-label="Material">
            ${allMaterials().map((m) => `<button type="button" class="opt" data-material="${m.id}" aria-pressed="false"><i class="swatch" style="background:${m.fill};border-color:${m.ink}"></i><span>${m.label}</span></button>`).join('')}
          </div>
          <p class="note" id="values" hidden></p>
          <h3>Colour</h3>
          <div class="group colors" role="group" aria-label="Colour">
            <button type="button" class="dot auto" data-color="" title="Use the material's colour" aria-pressed="false">A</button>
            ${CRAYON_COLORS.map((c) => `<button type="button" class="dot" data-color="${c}" style="--c:${c}" title="Crayon colour" aria-label="Colour ${c}" aria-pressed="false"></button>`).join('')}
          </div>
          <div id="draw-only">
            <h3>Line</h3>
            <div class="group" role="group" aria-label="Line thickness">
              ${THICKNESSES.map((t, i) => `<button type="button" class="opt thick" data-thick="${t}" title="${['Thin', 'Medium', 'Thick'][i]} line" aria-label="${['Thin', 'Medium', 'Thick'][i]} line" aria-pressed="false"><i style="height:${3 + i * 4}px"></i></button>`).join('')}
            </div>
            <h3>Helpers</h3>
            <div class="group">
              <button type="button" class="opt wide" data-toggle="tidy" title="Straighten nearly straight lines and round nearly round circles" aria-pressed="false">${icon('tidy', 20)}<span>Tidy shapes</span></button>
              <button type="button" class="opt wide" data-toggle="snap" title="Show a grid and snap shapes to it (G)" aria-pressed="false">${icon('grid', 20)}<span>Grid</span></button>
            </div>
          </div>
          <div id="selection-only" hidden>
            <h3>Selection</h3>
            <div class="group">
              <button type="button" class="opt wide" data-act="duplicate" title="Duplicate (Ctrl+D)">${icon('duplicate', 20)}<span>Duplicate</span></button>
              <button type="button" class="opt wide" data-act="delete" title="Delete (Del)">${icon('trash', 20)}<span>Delete</span></button>
            </div>
          </div>
        </div>
      </aside>
      <section class="card" id="hint" aria-label="Hint" hidden>
        <p id="hint-text"></p>
        <div class="row"><button type="button" class="btn" data-act="hintMore" id="hint-more"></button><button type="button" class="btn" data-act="hintClose">Close</button></div>
      </section>
      <section class="card" id="win" aria-label="Puzzle solved" hidden>
        <h2>★ Solved!</h2>
        <p id="win-stats"></p>
        <p id="win-fresh" class="fresh" hidden></p>
        <div class="row">
          <a class="btn primary" id="win-next" href="#/map">Next puzzle</a>
          <button type="button" class="btn" data-act="replay">Watch again</button>
          <button type="button" class="btn" data-act="winClose">Keep tinkering</button>
          <a class="btn" id="win-map" href="#/map">Map</a>
        </div>
      </section>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>
    </div>
    <footer class="bar bottom">
      <button type="button" class="btn sq" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${icon('undo')}</button>
      <button type="button" class="btn sq" data-act="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${icon('redo')}</button>
      <span class="sep"></span>
      <button type="button" class="btn primary" id="play" data-act="play" title="Play or pause (Space)"></button>
      <button type="button" class="btn" data-act="reset" title="Put everything back where you built it (R)">${icon('reset', 20)}<span>Reset</span></button>
      <button type="button" class="btn" data-act="step" title="Advance one step (.)">${icon('step', 20)}<span>Step</span></button>
      <label class="speed">Speed
        <select id="speed" title="Simulation speed">
          <option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option>
        </select>
      </label>
      <span class="spacer"></span>
      <span id="clock" class="note">0.0 s</span>
      <button type="button" class="btn sq" data-act="zoomOut" title="Zoom out" aria-label="Zoom out">${icon('zoomOut')}</button>
      <button type="button" class="btn sq" data-act="zoomIn" title="Zoom in" aria-label="Zoom in">${icon('zoomIn')}</button>
      <button type="button" class="btn sq" data-act="fit" title="Show everything" aria-label="Show everything">${icon('fit')}</button>
      <span class="sep"></span>
      <button type="button" class="btn" data-act="clear" title="Remove everything you added">${icon('trash', 20)}<span>Clear</span></button>
    </footer>
    <div id="screen" class="screen" hidden></div>
    <dialog id="scenes" aria-labelledby="scenes-title">
      <div class="dialog-head"><h2 id="scenes-title">Scenes</h2><button type="button" class="btn sq" data-act="closeScenes" aria-label="Close">${icon('close')}</button></div>
      <h3>Examples to take apart</h3>
      <div class="row">${EXAMPLES.map((e) => `<button type="button" class="btn" data-example="${e.id}">${e.name}</button>`).join('')}</div>
      <h3>Saved in this browser</h3>
      <p class="note" id="storage-note"></p>
      <form class="row" id="save-form"><input id="save-name" type="text" maxlength="40" placeholder="Name this scene" aria-label="Scene name" required /><button type="submit" class="btn primary">Save</button></form>
      <ul id="saved-list"></ul>
      <h3>As a file</h3>
      <div class="row">
        <button type="button" class="btn" data-act="export">Save to a file</button>
        <button type="button" class="btn" data-act="import">Open a file</button>
        <input id="import-file" type="file" accept=".json,application/json" hidden />
      </div>
    </dialog>`;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const canvas = $<HTMLCanvasElement>('#world');
  const dialog = $<HTMLDialogElement>('#scenes');
  const toastEl = $('#toast');
  const fileInput = $<HTMLInputElement>('#import-file');
  const nameInput = $<HTMLInputElement>('#save-name');
  let toastTimer = 0;

  /** Close the dialog and hand focus back to the page at once, so Space plays instead of reopening it. */
  function closeDialog() {
    dialog.close();
    canvas.focus({ preventScroll: true });
  }

  function toast(message: string) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function showHint(h: HintView) {
    $('#hint-text').textContent = h.text;
    const more = $<HTMLButtonElement>('#hint-more');
    more.hidden = h.more === null;
    more.textContent = h.more ?? '';
    $('#hint').hidden = false;
  }
  function hideHint() {
    $('#hint').hidden = true;
  }
  function showWin(w: WinView) {
    $('#win-stats').textContent = `${w.title}: ${w.pieces} drawing${w.pieces === 1 ? '' : 's'}, ${w.time.toFixed(1)} seconds.`;
    const fresh = $('#win-fresh');
    fresh.hidden = w.fresh.length === 0;
    fresh.textContent = w.fresh.length ? `New in your notebook: ${w.fresh.join(', ')}` : '';
    const next = $<HTMLAnchorElement>('#win-next');
    next.hidden = w.next === null;
    if (w.next) next.href = w.next;
    $('#win-map').classList.toggle('primary', w.next === null);
    $('#win').hidden = false;
  }
  function hideWin() {
    $('#win').hidden = true;
  }

  function renderSaved() {
    const list = $('#saved-list');
    const scenes = act.scenes();
    list.innerHTML = scenes.length
      ? scenes
          .map((s, i) => `<li><span class="name"></span><span class="note">${new Date(s.savedAt).toLocaleDateString()}</span><button type="button" class="btn" data-open="${i}">Open</button><button type="button" class="btn sq" data-remove="${i}" aria-label="Delete saved scene">${icon('trash', 20)}</button></li>`)
          .join('')
      : '<li class="note">Nothing saved yet.</li>';
    list.querySelectorAll<HTMLElement>('.name').forEach((el, i) => (el.textContent = scenes[i]!.name));
  }

  const actions: Record<string, () => void> = {
    undo: act.undo,
    redo: act.redo,
    play: act.playPause,
    reset: act.reset,
    step: act.step,
    clear: act.clear,
    zoomIn: () => act.zoom(1.3),
    zoomOut: () => act.zoom(1 / 1.3),
    fit: act.fit,
    duplicate: act.duplicate,
    delete: act.deleteSelection,
    scenes: () => {
      renderSaved();
      dialog.showModal();
    },
    closeScenes: () => closeDialog(),
    export: act.exportScene,
    import: () => fileInput.click(),
    hint: act.hint,
    hintMore: act.hintMore,
    hintClose: () => hideHint(),
    replay: act.replay,
    winClose: () => hideWin(),
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const d = b.dataset;
    if (d.act) actions[d.act]?.();
    else if (d.tool) act.setTool(d.tool as ToolId);
    else if (d.kind) act.setKind(d.kind as BodyKind);
    else if (d.material) act.setMaterial(d.material);
    else if (d.color !== undefined) act.setColor(d.color || null);
    else if (d.thick) act.setThickness(Number(d.thick));
    else if (d.toggle) act.toggle(d.toggle as 'tidy' | 'snap');
    else if (d.collapse) b.closest('.rail')!.classList.toggle('collapsed');
    else if (d.example) {
      act.loadExample(d.example);
      closeDialog();
    } else if (d.open !== undefined) {
      act.openScene(act.scenes()[Number(d.open)]!.name);
      closeDialog();
    } else if (d.remove !== undefined) {
      act.deleteScene(act.scenes()[Number(d.remove)]!.name);
      renderSaved();
    }
    // Keep keyboard shortcuts working after a toolbar click.
    if (!dialog.open && b.closest('.rail, .bar')) b.blur();
  });

  $<HTMLSelectElement>('#speed').addEventListener('change', (e) => {
    act.setSpeed(Number((e.target as HTMLSelectElement).value));
    (e.target as HTMLElement).blur();
  });
  $<HTMLFormElement>('#save-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (act.saveScene(nameInput.value)) {
      nameInput.value = '';
      renderSaved();
    }
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) {
      act.importScene(file);
      closeDialog();
    }
  });
  // Closing the dialog hands focus back to the page, so Space plays instead of reopening it.
  dialog.addEventListener('close', () => canvas.focus({ preventScroll: true }));
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) closeDialog();
  });

  const press = (sel: string, on: (el: HTMLElement) => boolean) =>
    root.querySelectorAll<HTMLElement>(sel).forEach((el) => el.setAttribute('aria-pressed', String(on(el))));

  function refresh(s: UiState) {
    root.dataset.complexity = s.complexity;
    root.querySelectorAll<HTMLElement>('[data-tool]').forEach((el) => (el.hidden = !s.tools.includes(el.dataset.tool as ToolId)));
    root.querySelectorAll<HTMLElement>('[data-material]').forEach((el) => (el.hidden = !s.materials.includes(el.dataset.material!)));
    root.querySelectorAll<HTMLElement>('[data-kind]').forEach((el) => (el.hidden = s.level !== null || (s.complexity === 'little' && el.dataset.kind === 'decor')));
    $('#title').textContent = s.level ? `${s.level.number}. ${s.level.title}` : 'Sandbox';
    $('#back-label').textContent = s.level ? 'Map' : 'Menu';
    $<HTMLAnchorElement>('#back').href = s.level ? '#/map' : '#/';
    $('[data-act="scenes"]').hidden = s.level !== null;
    $('#hint-button').hidden = s.level === null;
    const goal = $('#goal');
    goal.hidden = s.level === null;
    goal.textContent = s.level?.goal ?? '';
    const values = $('#values');
    const m = s.shown.material ? getMaterial(s.shown.material) : null;
    values.hidden = s.complexity !== 'master' || !m;
    if (m) values.textContent = `Weight ${m.density} · Grip ${m.friction} · Bounce ${m.restitution}`;
    press('[data-tool]', (el) => el.dataset.tool === s.settings.tool);
    press('[data-kind]', (el) => el.dataset.kind === s.shown.kind);
    press('[data-material]', (el) => el.dataset.material === s.shown.material);
    press('[data-color]', (el) => (el.dataset.color || null) === s.shown.color);
    press('[data-thick]', (el) => Number(el.dataset.thick) === s.settings.thickness);
    press('[data-toggle]', (el) => s.settings[el.dataset.toggle as 'tidy' | 'snap']);
    $<HTMLButtonElement>('[data-act="undo"]').disabled = !s.canUndo;
    $<HTMLButtonElement>('[data-act="redo"]').disabled = !s.canRedo;
    $<HTMLButtonElement>('[data-act="clear"]').disabled = s.userBodies === 0;
    $<HTMLButtonElement>('[data-act="reset"]').disabled = !s.live;
    $('#play').innerHTML = `${icon(s.playing ? 'pause' : 'play', 22)}<span>${s.playing ? 'Pause' : 'Play'}</span>`;
    const mode = $('#mode');
    mode.textContent = s.playing ? 'Running' : s.live ? 'Paused' : 'Building';
    mode.dataset.mode = s.playing ? 'run' : s.live ? 'pause' : 'build';
    $('#tip').hidden = s.level !== null;
    $('#tip').textContent = s.live ? 'You can keep drawing while it runs' : 'Scroll to zoom · right-drag or hold Space to move the page';
    const selecting = s.selectionCount > 0;
    $('#panel-title').textContent = selecting ? `Selected (${s.selectionCount})` : 'Next drawing';
    $('#selection-only').hidden = !selecting;
    $('#draw-only').hidden = selecting;
    $('#empty').hidden = s.userBodies > 0 || s.live || s.level !== null;
    $('#storage-note').textContent = s.storageAvailable
      ? 'Your page is kept automatically in this browser. Clearing browser data removes it, so save important scenes to a file too.'
      : 'This browser is blocking storage, so nothing can be kept here. Use “Save to a file” instead.';
    $<HTMLButtonElement>('#save-form button').disabled = !s.storageAvailable;
  }

  return { canvas, refresh, toast, clock: $('#clock'), dialog, screen: $('#screen'), showHint, hideHint, showWin, hideWin };
}
