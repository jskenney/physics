import { Sound } from './audio/sound';
import { defaultSettings, DRAW_TOOLS, PART_TOOLS, type ToolId } from './core/settings';
import { Store } from './core/store';
import { Camera } from './input/camera';
import { InputManager } from './input/input';
import { BLUEPRINTS, insertBuild } from './levels/blueprints';
import { EXAMPLES } from './levels/examples';
import type { Build, LevelDef } from './levels/kit';
import { sketchOf, WORLD1 } from './levels/world1';
import { CUP, cup, DISPENSER, dispenser, MarbleRun, marbleStart, MARBLE_COUNTS, MARBLE_GAPS } from './levels/marbles';
import { breach, pieceCount } from './levels/rules';
import { SETS, setOf, type ChallengeSet } from './levels/sets';
import { WORLD2 } from './levels/world2';
import { WORLD3 } from './levels/world3';
import { allMaterials } from './materials/registry';
import { Evaluator } from './objectives/evaluator';
import { createPlanckWorld } from './physics/planck';
import { previewColorFor, Renderer, type Poof } from './render/renderer';
import { award, emptyProgress, isUnlocked, parsePrefs, parseProgress, recordSolve, type Prefs } from './save/progress';
import { exportScene, importScene, Storage } from './save/storage';
import { bodyBounds, duplicateBodies, removeBodies, removeJoints, unionBounds, updateBodies } from './scene/edit';
import { validateScene, type BodyDef, type SceneDoc, type Vec } from './scene/schema';
import { Simulation, STEP } from './sim/simulation';
import { createTools, MOTOR_SPEEDS, type ToolContext } from './tools/tools';
import { buildScreens, parseRoute } from './ui/screens';
import { buildUi, type UiActions } from './ui/ui';

const TOOL_KEYS: Record<string, ToolId> = {
  KeyD: 'crayon', KeyL: 'line', KeyB: 'rect', KeyC: 'circle', KeyP: 'polygon', KeyV: 'select', KeyE: 'eraser',
  KeyW: 'wheel', KeyN: 'pin', KeyU: 'weld', KeyM: 'motor', KeyS: 'spring', KeyO: 'rope',
  Digit1: 'crayon', Digit2: 'line', Digit3: 'rect', Digit4: 'circle', Digit5: 'polygon', Digit6: 'select', Digit7: 'eraser',
};

const LEVELS = [...WORLD1, ...WORLD2, ...WORLD3];
const ORDER = LEVELS.map((l) => l.id);
const LITTLE_TOOLS: ToolId[] = ['crayon', 'circle', 'select', 'eraser', 'wheel', 'pin'];
const ALL_TOOLS: ToolId[] = [...DRAW_TOOLS, ...PART_TOOLS];
/** What the way back to a set's page is called on a button. */
const backLabel = (set: ChallengeSet) => (set.id === 'inventor' ? 'Workshop' : set.noun === 'Mission' ? 'Missions' : 'Challenges');

/** One visit to a puzzle. */
interface Session {
  level: LevelDef;
  /** The challenge set it belongs to, or null for an Adventure puzzle. */
  set: ChallengeSet | null;
  /** 0 none, 1 words, 2 sketch, 3 worked example. */
  hintStep: number;
  celebrated: boolean;
  ghost: { points: Vec[]; closed: boolean }[];
}

export function startApp(root: HTMLElement) {
  const storage = new Storage();
  const settings = defaultSettings();
  const store = new Store(storage.loadAuto() ?? EXAMPLES[0]!.build());
  const sim = new Simulation(store.doc, createPlanckWorld);
  const camera = new Camera();
  const sound = new Sound();
  const systemReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let reducedMotion = systemReducedMotion;
  let poofs: Poof[] = [];
  let saveTimer = 0;
  let progress = parseProgress(storage.get('progress'));
  let prefs = parsePrefs(storage.get('prefs'));
  sound.enabled = prefs.sound;
  /** The puzzle or challenge on the page, or null when the page is a free one. */
  let session: Session | null = null;
  /** Which free page is (or was last) open. */
  let page: 'sandbox' | 'marbles' = 'sandbox';
  const run = new MarbleRun();
  let runCheered = false;
  let pendingBlueprint: string | null = null;
  const inMarbles = () => !session && page === 'marbles';
  let judge = new Evaluator(store.doc.goals, store.doc);
  /** What the sandbox was set to draw, kept while a puzzle borrows the settings. */
  let sandboxPick = { kind: settings.kind, material: settings.material };

  const saveProgress = () => storage.set('progress', JSON.stringify(progress));
  const allowedTools = (): ToolId[] => (session?.level.rules.tools ?? ALL_TOOLS).filter((t) => prefs.complexity !== 'little' || LITTLE_TOOLS.includes(t));
  const allowedMaterials = (): string[] => session?.level.rules.materials ?? allMaterials().map((m) => m.id);

  function grant() {
    const out = award(progress, ORDER, Date.now());
    progress = out.progress;
    return out.fresh.map((a) => a.title);
  }

  const userBodies = (doc: SceneDoc) => doc.bodies.filter((b) => !b.locked);
  /** What Clear removes: in the Marble Run Studio the dispenser and the cup stay. */
  const clearable = (doc: SceneDoc) => userBodies(doc).filter((b) => !inMarbles() || (b.id !== DISPENSER && b.id !== CUP));
  const userJoints = (doc: SceneDoc) => doc.joints.filter((j) => !j.locked);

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
      const ids = new Set(clearable(store.doc).map((b) => b.id));
      const parts = new Set(userJoints(store.doc).map((j) => j.id));
      if (ids.size + parts.size === 0) return;
      sim.reset();
      store.commit(removeJoints(removeBodies(store.doc, ids), parts));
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
      if (store.commit(out.doc)) store.select(out.ids);
    },
    deleteSelection() {
      if (store.joint) return actions.deletePart();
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
    setPart(change) {
      const j = store.doc.joints.find((x) => x.id === store.joint);
      if (!j || j.locked) return;
      if (sim.live) return ui.toast('Press Reset to change parts.');
      const params = { ...j.params };
      if (change.motor) {
        params.motor = change.motor !== 'off';
        const speed = Math.abs(params.motorSpeed ?? MOTOR_SPEEDS[1]);
        params.motorSpeed = change.motor === 'ccw' ? speed : -speed;
        params.maxTorque ??= 60;
      }
      if (change.speed) params.motorSpeed = Math.sign(params.motorSpeed ?? -1) * change.speed;
      if (change.stiffness) params.stiffness = change.stiffness;
      const id = j.id;
      store.commit({ ...store.doc, joints: store.doc.joints.map((x) => (x === j ? { ...x, params } : x)) });
      store.selectJoint(id);
    },
    deletePart() {
      if (!store.joint) return;
      if (sim.live) return ui.toast('Press Reset to change parts.');
      store.commit(removeJoints(store.doc, new Set([store.joint])));
    },
    addBlueprint(id) {
      const bp = BLUEPRINTS.find((b) => b.id === id);
      if (!bp || (session && !session.set?.machines)) return;
      sim.reset();
      const out = insertBuild(store.doc, bp.build(), camera.x, Math.max(0, camera.y - 3));
      if (!out) return ui.toast('This page is full. Erase something to make room.');
      if (!store.commit(out.doc)) return;
      actions.setTool('select');
      store.select(out.ids);
      ui.toast(`${bp.name} added. Drag it where you want it, then press Play.`);
    },
    setMarbles(change) {
      if (change.count && MARBLE_COUNTS.includes(change.count)) run.count = change.count;
      if (change.gap && MARBLE_GAPS.some((g) => g.seconds === change.gap)) run.gap = change.gap;
      // A run already under way starts again with the new numbers.
      if (sim.live) sim.reset();
      saveNow();
      refresh();
    },
    marbleRestore() {
      if (!inMarbles()) return;
      const has = (id: string) => store.doc.bodies.some((b) => b.id === id);
      const add = [...(has(DISPENSER) ? [] : [dispenser(camera.x - 4, camera.y + 4)]), ...(has(CUP) ? [] : [cup(camera.x + 4, camera.y - 4)])];
      if (add.length === 0) return;
      sim.reset();
      store.commit({ ...store.doc, bodies: [...store.doc.bodies, ...add] });
      ui.toast('Back on the page. Use Select to move them.');
    },
    marbleFresh() {
      if (inMarbles()) replaceScene(marbleStart(), 'Starting run loaded. Undo brings your page back.');
    },
    hint() {
      if (!session) return;
      session.hintStep = Math.max(session.hintStep, 1);
      showHint();
    },
    hintMore() {
      if (!session || session.hintStep >= 3) return;
      session.hintStep++;
      const answer = session.level.solutions[0]!.build();
      if (session.hintStep === 2) session.ghost = sketchOf(answer);
      else {
        // The worked example is an ordinary edit: Undo brings the player's own drawings back.
        session.ghost = [];
        sim.reset();
        store.select([]);
        store.commit({ ...store.doc, bodies: [...store.doc.bodies.filter((b) => b.locked), ...answer.bodies], joints: [...store.doc.joints.filter((j) => j.locked), ...answer.joints] });
      }
      showHint();
    },
    replay() {
      sim.reset();
      sim.playing = true;
      refresh();
    },
  };

  function showHint() {
    if (!session) return;
    const step = session.hintStep;
    ui.showHint(
      step <= 1
        ? { text: session.level.hint, more: 'Show me a sketch' }
        : step === 2
          ? { text: `${session.level.hint} The dashed blue lines show one way to do it. There are others!`, more: 'Build it for me' }
          : { text: 'One way to do it is on the page. Press Play to watch it work. Undo brings your own drawings back.', more: null },
    );
  }

  function celebrate() {
    if (!session || session.celebrated) return;
    session.celebrated = true;
    const level = session.level;
    const pieces = userBodies(store.doc).length + userJoints(store.doc).length;
    const time = judge.finishedAt ?? sim.time;
    const set = session.set;
    if (set) progress = progress.inventions.includes(level.id) ? progress : { ...progress, inventions: [...progress.inventions, level.id] };
    else progress = recordSolve(progress, level.id, { pieces, time, hinted: session.hintStep > 0 });
    const fresh = grant();
    saveProgress();
    sound.win();
    ui.hideHint();
    if (set) {
      const next = set.levels[set.levels.indexOf(level) + 1];
      ui.showWin({ title: level.title, pieces, time, fresh, next: next ? { href: `#/${set.id}/${next.id}`, label: `Next ${set.noun.toLowerCase()}` } : null, home: { href: `#/${set.id}`, label: backLabel(set) } });
    } else {
      const next = LEVELS[LEVELS.indexOf(level) + 1];
      ui.showWin({ title: level.title, pieces, time, fresh, next: next ? { href: `#/level/${next.id}`, label: 'Next puzzle' } : null, home: { href: '#/map', label: 'Map' } });
    }
  }

  /** The moving things the player made, for goals about "anything you built". Fixed while a run lasts. */
  let mine: string[] = [];
  const findMine = () => (mine = store.doc.bodies.filter((b) => !b.locked && b.kind === 'dynamic').map((b) => b.id));

  function tellFailure() {
    const f = judge.failed;
    if (!f) return;
    const body = store.doc.bodies.find((b) => b.id === f.body);
    const who = body?.look === 'eggs' ? 'The eggs' : body?.look ? `The ${body.look}` : 'It';
    sound.oops();
    ui.showFail(f.why === 'broke' ? `${who} broke. Press Reset and try another way.` : `${who} took too hard a bump. Press Reset and try something gentler.`);
    refresh();
  }

  sim.onBreak = (id) => {
    const body = store.doc.bodies.find((b) => b.id === id);
    sound.crack(body?.material === 'glass');
  };
  sim.onStep = () => {
    const wasFailed = judge.failed;
    judge.step((id) => sim.state(id), STEP, sim.time, mine);
    if (judge.failed && !wasFailed) tellFailure();
    for (const id of judge.justDone) {
      sound.star();
      const z = store.doc.goals.find((g) => g.id === id)?.zone;
      if (z && !reducedMotion) poofs.push({ at: z.shape === 'circle' ? [z.x, z.y] : [(z.minX + z.maxX) / 2, (z.minY + z.maxY) / 2], born: performance.now() });
    }
    if (judge.complete) celebrate();
    if (inMarbles()) marbleStep();
  };
  sim.onReset = () => {
    run.reset();
    runCheered = false;
    judge.reset();
    if (session) session.celebrated = false;
    ui.hideWin();
    ui.hideFail();
  };

  /** Marble Run Studio: let marbles go on time, count them home, and cheer when they all are. */
  function marbleStep() {
    const before = run.released.length;
    const fresh = run.step(store.doc, sim);
    const cupNow = sim.state(CUP) ?? store.doc.bodies.find((b) => b.id === CUP)?.pose;
    for (let i = 0; i < fresh.length; i++) {
      sound.star();
      if (cupNow && !reducedMotion) poofs.push({ at: [cupNow.x, cupNow.y + 0.6], born: performance.now() });
    }
    if (run.complete && !runCheered) {
      runCheered = true;
      sound.win();
      const all = run.count === 1 ? 'The marble is home!' : `All ${run.count} marbles are home!`;
      if (run.count > progress.marbles) {
        progress = { ...progress, marbles: run.count };
        const earned = grant();
        saveProgress();
        ui.toast(earned.length ? `${all} New in your notebook: ${earned.join(', ')}` : all);
      } else ui.toast(all);
    }
    if (fresh.length || run.released.length !== before) refresh();
  }

  function applyPrefs() {
    reducedMotion = prefs.reduceMotion ?? systemReducedMotion;
    const html = document.documentElement;
    html.dataset.theme = prefs.theme;
    html.dataset.contrast = prefs.contrast ? 'high' : 'normal';
    html.dataset.big = prefs.bigButtons ? 'on' : 'off';
    html.dataset.motion = reducedMotion ? 'reduced' : 'full';
    renderer.setLook(prefs.theme, prefs.contrast);
  }

  const ui = buildUi(root, actions);
  const renderer = new Renderer(ui.canvas, camera);
  const input = new InputManager(ui.canvas, camera);
  applyPrefs();

  const toolCtx: ToolContext = {
    camera,
    store,
    sim,
    settings,
    toast: ui.toast,
    poof(at) {
      if (!reducedMotion) poofs.push({ at, born: performance.now() });
    },
    placed(what = 'drawing') {
      sound.place();
      progress = what === 'part' ? { ...progress, parts: progress.parts + 1 } : { ...progress, drawn: progress.drawn + 1 };
      const fresh = grant();
      if (fresh.length) ui.toast(`New in your notebook: ${fresh.join(', ')}`);
      saveProgress();
    },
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
    const part = store.doc.joints.find((j) => j.id === store.joint);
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
      userBodies: userBodies(store.doc).length + userJoints(store.doc).length,
      storageAvailable: storage.available,
      page: session
        ? {
            title: session.set ? `${session.set.noun} ${session.level.number}: ${session.level.title}` : `${session.level.number}. ${session.level.title}`,
            back: session.set ? { href: `#/${session.set.id}`, label: backLabel(session.set) } : { href: '#/map', label: 'Map' },
            goal: session.level.goal,
            pieces: session.level.rules.maxPieces ? { used: pieceCount(store.doc), max: session.level.rules.maxPieces } : null,
            puzzle: true,
            scenes: false,
            machines: !!session.set?.machines,
            marbles: null,
          }
        : page === 'marbles'
          ? {
              title: 'Marble Run Studio',
              back: { href: '#/', label: 'Menu' },
              goal: sim.live ? `Marbles home: ${run.home.size} of ${run.count}` : `Press Play to let ${run.count === 1 ? 'a marble' : `${run.count} marbles`} go`,
              puzzle: false,
              scenes: true,
              machines: true,
              pieces: null,
              marbles: { count: run.count, gap: run.gap, missing: !store.doc.bodies.some((b) => b.id === DISPENSER) || !store.doc.bodies.some((b) => b.id === CUP) },
            }
          : { title: 'Sandbox', back: { href: '#/', label: 'Menu' }, goal: null, pieces: null, puzzle: false, scenes: true, machines: true, marbles: null },
      tools: allowedTools(),
      materials: allowedMaterials(),
      complexity: prefs.complexity,
      steps: sim.steps,
      part: part
        ? {
            type: part.type === 'revolute' ? (part.params?.motor ? 'motor' : 'pin') : part.type,
            cw: (part.params?.motorSpeed ?? -1) < 0,
            speed: Math.abs(part.params?.motorSpeed ?? MOTOR_SPEEDS[1]),
            stiffness: part.params?.stiffness ?? 3,
          }
        : null,
    });
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (session) storage.set(`level:${session.level.id}`, JSON.stringify({ bodies: userBodies(store.doc), joints: userJoints(store.doc) }));
    else if (page === 'marbles') storage.set('marbles', JSON.stringify({ doc: store.doc, count: run.count, gap: run.gap }));
    else storage.saveAuto(store.doc);
  }

  /** The Marble Run page as it was left, or the starting run. */
  function savedMarbles(): SceneDoc {
    try {
      const raw = JSON.parse(storage.get('marbles') ?? 'null') as { doc?: unknown; count?: number; gap?: number } | null;
      if (raw?.doc) {
        const doc = validateScene(raw.doc as SceneDoc);
        if (raw.count && MARBLE_COUNTS.includes(raw.count)) run.count = raw.count;
        if (raw.gap && MARBLE_GAPS.some((g) => g.seconds === raw.gap)) run.gap = raw.gap;
        return doc;
      }
    } catch {
      /* unreadable: start again */
    }
    return marbleStart();
  }

  /** What the player had built in a puzzle last time, if it still fits the puzzle. */
  function savedPieces(level: LevelDef, base: SceneDoc): Build {
    try {
      const raw = JSON.parse(storage.get(`level:${level.id}`) ?? '{}') as Partial<Build> | BodyDef[];
      const saved: Partial<Build> = Array.isArray(raw) ? { bodies: raw } : raw;
      const taken = new Set(base.bodies.map((b) => b.id));
      const bodies = (saved.bodies ?? []).filter((b) => b && !b.locked && !taken.has(b.id) && b.kind === 'dynamic' && level.rules.materials.includes(b.material));
      const known = new Set([...taken, ...bodies.map((b) => b.id)]);
      const fixed = new Set(base.joints.map((j) => j.id));
      const joints = (saved.joints ?? []).filter((j) => j && !j.locked && !fixed.has(j.id) && known.has(j.a) && (j.b === null || known.has(j.b)));
      validateScene({ ...base, bodies: [...base.bodies, ...bodies], joints: [...base.joints, ...joints] });
      return { bodies, joints };
    } catch {
      return { bodies: [], joints: [] };
    }
  }

  function leavePage() {
    tools[settings.tool].cancel();
    sim.playing = false;
    saveNow();
    ui.hideHint();
    ui.hideWin();
    ui.hideFail();
    if (ui.dialog.open) ui.dialog.close();
  }

  function fitTools() {
    if (prefs.complexity === 'little') {
      settings.tidy = true;
      settings.snap = false;
    }
    if (!allowedTools().includes(settings.tool)) actions.setTool('crayon');
    if (!allowedMaterials().includes(settings.material)) settings.material = allowedMaterials()[0]!;
  }

  /** Remember what the sandbox was set to draw before another page borrows the settings. */
  function stashPick() {
    if (!session && page === 'sandbox') sandboxPick = { kind: settings.kind, material: settings.material };
  }

  function enterLevel(level: LevelDef, set: ChallengeSet | null) {
    leavePage();
    stashPick();
    const base = level.scene();
    session = { level, set, hintStep: 0, celebrated: false, ghost: [] };
    sim.reset();
    const mine = savedPieces(level, base);
    store.load({ ...base, bodies: [...base.bodies, ...mine.bodies], joints: [...base.joints, ...mine.joints] });
    settings.kind = 'dynamic';
    fitTools();
    fit();
    refresh();
  }

  function enterPage(which: 'sandbox' | 'marbles') {
    if (session || page !== which) {
      leavePage();
      stashPick();
      session = null;
      page = which;
      sim.reset();
      if (which === 'marbles') {
        store.load(savedMarbles());
        // Tracks stay where they are drawn.
        settings.kind = 'fixed';
        settings.material = 'wood';
      } else {
        store.load(storage.loadAuto() ?? EXAMPLES[0]!.build());
        settings.kind = sandboxPick.kind;
        settings.material = sandboxPick.material;
      }
    }
    fitTools();
    fit();
    refresh();
  }

  const screens = buildScreens(
    ui.screen,
    () => ({ progress, prefs, levels: LEVELS, storageAvailable: storage.available, systemReducedMotion }),
    {
      setSound(on) {
        prefs = { ...prefs, sound: on };
        sound.enabled = on;
        storage.set('prefs', JSON.stringify(prefs));
        if (on) sound.place();
      },
      setComplexity(c) {
        prefs = { ...prefs, complexity: c };
        storage.set('prefs', JSON.stringify(prefs));
        fitTools();
        refresh();
      },
      setPrefs(change: Partial<Prefs>) {
        prefs = { ...prefs, ...change };
        storage.set('prefs', JSON.stringify(prefs));
        applyPrefs();
      },
      openTemplate(id) {
        pendingBlueprint = id;
        location.hash = '#/sandbox';
      },
      eraseProgress() {
        progress = emptyProgress();
        saveProgress();
        for (const id of [...ORDER, ...SETS.flatMap((s) => s.levels.map((l) => l.id))]) storage.set(`level:${id}`, '{}');
      },
    },
  );

  /** While a full-page screen is up, the workshop behind it is out of reach of the keyboard and screen readers. */
  function setBehind(hidden: boolean) {
    root.querySelectorAll<HTMLElement>(':scope > .bar, :scope > .stage').forEach((el) => (el.inert = hidden));
  }

  function route() {
    const r = parseRoute(location.hash);
    if (r.name === 'level' || r.name === 'prompt') {
      const set = r.name === 'prompt' ? setOf(r.set)! : null;
      const level = (set ? set.levels : LEVELS).find((l) => l.id === r.id);
      if (!level || (!set && !isUnlocked(ORDER, progress, level.id))) return location.replace(set ? `#/${set.id}` : '#/map');
      screens.hide();
      setBehind(false);
      enterLevel(level, set);
      ui.canvas.focus({ preventScroll: true });
    } else if (r.name === 'sandbox' || r.name === 'marbles') {
      screens.hide();
      setBehind(false);
      enterPage(r.name);
      if (pendingBlueprint && r.name === 'sandbox') actions.addBlueprint(pendingBlueprint);
      pendingBlueprint = null;
      ui.canvas.focus({ preventScroll: true });
    } else {
      leavePage();
      refresh();
      setBehind(true);
      screens.show(r);
    }
  }
  window.addEventListener('hashchange', route);
  const unlock = () => sound.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  // A challenge's own rules (how many pieces, where to build) are checked on every edit.
  store.guard = (next, prev) => {
    const why = session ? breach(session.level.rules, next, prev) : null;
    if (why) {
      ui.toast(why);
      sound.erase();
    }
    return !why;
  };

  let bodyCount = store.doc.bodies.length + store.doc.joints.length;
  findMine();
  store.subscribe((doc, reason) => {
    if (reason !== 'preview') findMine();
    if (reason === 'load') judge = new Evaluator(doc.goals, doc);
    if (reason === 'commit' && doc.bodies.length + doc.joints.length < bodyCount) sound.erase();
    bodyCount = doc.bodies.length + doc.joints.length;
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
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || ui.dialog.open || screens.open) return;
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
      ui.hideHint();
    } else if (e.code === 'Enter') tools[settings.tool].confirm?.();
    else if (e.code === 'KeyR') actions.reset();
    else if (e.code === 'Period') actions.step();
    else if (e.code === 'KeyG') {
      if (prefs.complexity !== 'little') actions.toggle('snap');
    }
    else if (TOOL_KEYS[e.code]) {
      if (allowedTools().includes(TOOL_KEYS[e.code]!)) actions.setTool(TOOL_KEYS[e.code]!);
    }
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || ui.dialog.open || screens.open) return;
    const t = e.target;
    if (t instanceof HTMLButtonElement || t instanceof HTMLInputElement || t instanceof HTMLSelectElement) return;
    if (!input.spacePanned) actions.playPause();
  });

  new ResizeObserver(() => renderer.resize()).observe(ui.canvas);
  renderer.resize();
  route();
  ui.canvas.style.cursor = tools[settings.tool].cursor;

  /** What is on the page right now: the construction, minus anything that has broken, plus loose pieces and marbles. */
  let shownFor: { doc: SceneDoc; broken: number; marbles: number; out: SceneDoc } | null = null;
  function shownDoc(): SceneDoc {
    const doc = store.doc;
    if (sim.broken.size === 0 && run.released.length === 0) return doc;
    if (shownFor && shownFor.doc === doc && shownFor.broken === sim.broken.size && shownFor.marbles === run.released.length) return shownFor.out;
    const gone = sim.broken;
    const out = {
      ...doc,
      bodies: [...doc.bodies.filter((b) => !gone.has(b.id)), ...[...gone.values()].flat(), ...run.released],
      joints: doc.joints.filter((j) => !gone.has(j.a) && !(j.b !== null && gone.has(j.b))),
    };
    shownFor = { doc, broken: gone.size, marbles: run.released.length, out };
    return out;
  }

  let last = performance.now();
  let wasLive = false;
  function frame(now: number) {
    sim.advance((now - last) / 1000);
    last = now;
    poofs = poofs.filter((p) => now - p.born < 450);
    renderer.draw({
      // Marbles in flight are part of the run, not of the construction.
      doc: shownDoc(),
      // While building, draw straight from the document so drags are instant.
      poseOf: (id) => (sim.live ? sim.renderPose(id) : undefined),
      ropeOf: (id) => (sim.live ? sim.ropePath(id) : undefined),
      overlays: tools[settings.tool].overlay(),
      selection: store.selection,
      previewColor: previewColorFor(settings.material, settings.color),
      showGrid: settings.snap,
      showHandles: settings.tool === 'select' && !sim.live,
      poofs,
      now,
      goals: store.doc.goals.map((goal) => ({ goal, done: judge.progress.get(goal.id)?.done ?? false, fraction: judge.progress.get(goal.id)?.fraction ?? 0 })),
      ghost: session?.ghost ?? [],
      area: sim.live ? null : (session?.level.rules.area ?? null),
      joint: store.joint,
      still: reducedMotion,
    });
    if (sim.playing) sound.knock(sim.takeImpact(), now);
    if (sim.live !== wasLive) {
      wasLive = sim.live;
      refresh();
    }
    ui.clock.textContent = prefs.complexity === 'master' ? `${sim.time.toFixed(1)} s · step ${sim.steps}` : `${sim.time.toFixed(1)} s`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  refresh();
  if (!storage.available) ui.toast('This browser is blocking storage, so your page will not be kept. Use Scenes → Save to a file.');

  // Handle for automated browser tests.
  return { camera, sim, store, settings, actions, sound, judge: () => judge, progress: () => progress, prefs: () => prefs, marbles: () => ({ count: run.count, gap: run.gap, released: run.released.length, home: run.home.size }) };
}
