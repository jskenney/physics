import { Music } from './audio/music';
import { Narrator } from './audio/narrator';
import { Sound } from './audio/sound';
import { defaultSettings, HARD_KICK, isObjectTool, OBJECT_TOOLS, DRAW_TOOLS, LEVEL_TOOLS, PART_TOOLS, ROLE_INFO, roleInfo, SLIDER_SPEEDS, withRole, type ToolId } from './core/settings';
import { Store } from './core/store';
import { Camera } from './input/camera';
import { InputManager } from './input/input';
import { BLUEPRINTS, insertBuild } from './levels/blueprints';
import { EXAMPLES } from './levels/examples';
import { EXPERIMENTS, experiment, GRAVITIES, labRecord, noMeasure, TEMPERATURES, WINDS, type Measure } from './levels/lab';
import { ROOM } from './physics/melt';
import { describeGoals, levelFromDoc, mendGoals, readSetup, setChain, writeSetup } from './levels/custom';
import type { Build, LevelDef } from './levels/kit';
import { sketchOf, WORLD1 } from './levels/world1';
import { CUP, cup, DISPENSER, dispenser, MarbleRun, marbleStart, MARBLE_COUNTS, MARBLE_GAPS } from './levels/marbles';
import { breach, pieceCount } from './levels/rules';
import { SETS, setOf, type ChallengeSet } from './levels/sets';
import { WORLD2 } from './levels/world2';
import { WORLD3 } from './levels/world3';
import { WORLD4 } from './levels/world4';
import { WORLD5 } from './levels/world5';
import { WORLD6 } from './levels/world6';
import { WORLD7 } from './levels/world7';
import { WORLD8 } from './levels/world8';
import { allMaterials, getMaterial } from './materials/registry';
import { ChainLog, HAPPENINGS } from './objectives/chain';
import { Evaluator } from './objectives/evaluator';
import { createPlanckWorld } from './physics/planck';
import { drawGraph } from './render/graph';
import { previewColorFor, Renderer, type Poof, type Ripple, type Spray } from './render/renderer';
import { getTheme } from './render/theme';
import { award, emptyProgress, isUnlocked, parsePrefs, parseProgress, recordSolve, type Prefs } from './save/progress';
import { freshName, loadMachines, machineFrom, MAX_MACHINES, saveMachines } from './save/machines';
import { exportScene, importScene, Storage } from './save/storage';
import { bodyBounds, duplicateBodies, removeBodies, removeJoints, unionBounds, updateBodies } from './scene/edit';
import { isObject, OBJECTS } from './scene/objects';
import { addPlayer, currentPlayer, freshTurns, listPlayers, nextTurn, removePlayer, renamePlayer, startTurns, turnTally, type Player, type Turns } from './save/players';
import { GRADES, lesson, LESSONS, tourRecord } from './levels/tour';
import { explain, nameOf, summarize, tell, type Level, type Moment } from './explain/explain';
import type { BodyState, Force } from './physics/adapter';
import { WIND_SPEED } from './physics/planck';
import { emptyScene, MAX_RULES, validateScene, type AutoRule, type BodyDef, type BodyKind, type Role, type SceneDoc, type Vec } from './scene/schema';
import { Recorder } from './sim/recorder';
import { Simulation, STEP } from './sim/simulation';
import { createTools, MOTOR_SPEEDS, type ToolContext } from './tools/tools';
import { buildScreens, parseRoute } from './ui/screens';
import { buildUi, type UiActions, type UiState } from './ui/ui';

const TOOL_KEYS: Record<string, ToolId> = {
  KeyD: 'crayon', KeyL: 'line', KeyB: 'rect', KeyC: 'circle', KeyP: 'polygon', KeyV: 'select', KeyE: 'eraser',
  KeyW: 'wheel', KeyN: 'pin', KeyU: 'weld', KeyM: 'motor', KeyS: 'spring', KeyO: 'rope', KeyT: 'gear', KeyY: 'pulley', KeyI: 'slider',
  Digit1: 'crayon', Digit2: 'line', Digit3: 'rect', Digit4: 'circle', Digit5: 'polygon', Digit6: 'select', Digit7: 'eraser',
};

const LEVELS = [...WORLD1, ...WORLD2, ...WORLD3, ...WORLD4, ...WORLD5, ...WORLD6, ...WORLD7, ...WORLD8];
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
  /** A level from the Level Creator being played. Nothing about it is recorded. */
  custom: boolean;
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
  const music = new Music();
  const narrator = new Narrator();
  const systemReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let reducedMotion = systemReducedMotion;
  let poofs: Poof[] = [];
  /** Spray thrown up where something lands in water, and the ripples it sends along a pool. Looks only. */
  let sprays: Spray[] = [];
  let ripples: Ripple[] = [];
  function splashAt(waterId: string, thingId: string) {
    const st = sim.state(thingId);
    const thing = store.doc.bodies.find((b) => b.id === thingId);
    if (!st || !thing) return;
    const speed = Math.hypot(st.vx, st.vy);
    const box = bodyBounds(thing, { x: st.x, y: st.y, angle: st.angle });
    const pool = waterId === thingId ? null : store.doc.bodies.find((b) => b.id === waterId);
    // In a pool the spray starts at the pool's surface; in loose water, at the underside of the thing.
    const y = pool ? bodyBounds(pool, pool.pose).maxY : box.minY + 0.05;
    const wide = Math.max(0.2, box.maxX - box.minX);
    // Timed by the simulation's own clock, so that spray stops in mid-air when the run is paused.
    const born = sim.time;
    const n = Math.round(Math.min(20, 6 + speed * 2.5));
    for (let i = 0; i < n; i++) {
      // Thrown up and outwards from both edges of what landed, harder the faster it came.
      const side = i % 2 ? 1 : -1;
      const out = Math.random();
      sprays.push({ x: st.cx + side * wide * (0.3 + 0.25 * out), y, vx: side * (0.4 + out * (0.8 + 0.3 * speed)), vy: (0.5 + Math.random() * 0.7) * (1.4 + 0.38 * speed), born, size: 0.03 + Math.random() * 0.035, ...(reducedMotion ? { still: true } : {}) });
    }
    // Ripples run along a pool, or along loose water (which has no name of its own). Not for those who have asked for less movement.
    if (!reducedMotion) ripples.push({ water: pool ? pool.id : '', x: st.cx, born, size: Math.min(0.12, 0.03 + speed * 0.012) });
  }
  let saveTimer = 0;
  let progress = parseProgress(storage.get('progress'));
  let prefs = parsePrefs(storage.get('prefs'));
  sound.enabled = prefs.sound;
  /** The puzzle or challenge on the page, or null when the page is a free one. */
  let session: Session | null = null;
  /** Which free page is (or was last) open. */
  let page: 'sandbox' | 'marbles' | 'creator' | 'lab' | 'tour' = 'sandbox';
  /** The Physics Tour: the lesson on the page, and whether it has run long enough to say what happened. */
  let tourId = LESSONS[0]!.id;
  let tourRan = false;
  const inTour = () => !session && page === 'tour';
  /** Science Lab: the experiment on the page. */
  let labId = EXPERIMENTS[0]!.id;
  let measure: Measure = noMeasure();
  /** The object the trail and the graph are about, if the player has chosen one. */
  let followId: string | null = null;
  /** Who is taking turns at this screen, if anyone. Kept only while the page is open. */
  let turns: Turns | null = null;
  /** Whether one object is being explained, and how fully. It starts at the level the player chose for the whole game. */
  let explaining = false;
  let explainLevel: Level | null = null;
  let watchedId: string | null = null;
  let watchedAwake = false;
  /** What the explained object's energy was when the run began, what has just happened to it, and how it was moving a step ago. */
  let explainStart: { ke: number; pe: number } | null = null;
  let moments: Moment[] = [];
  let explainPrev: { vx: number; vy: number } | null = null;
  /** What was acting on the explained object at each recent step, so that looking back can be explained too. */
  let explainPast: { time: number; state: BodyState; forces: Force[]; warmth: number; burning: boolean }[] = [];
  const forgetMoments = () => {
    explainStart = null;
    moments = [];
    explainPrev = null;
    explainPast = [];
  };
  const MOMENT_KINDS = new Set(['launch', 'bounce', 'splash', 'switch', 'sensor', 'conveyor', 'gate', 'burn', 'hazard', 'fire', 'melt', 'douse', 'trapdoor']);
  /** After every step: note the explained object's starting energy, any hard knock, and anything a special part did to it. */
  function watchMoments() {
    if (!watchedId) return;
    const st = sim.state(watchedId);
    const doc = store.doc;
    const note = (mo: Moment) => {
      const last = moments[0];
      if (last && last.kind === mo.kind && last.who === mo.who && mo.time - last.time < 0.5) return;
      moments = [mo, ...moments].slice(0, 4);
    };
    for (const e of sim.events) {
      if (!MOMENT_KINDS.has(e.kind) || (e.other !== watchedId && e.body !== watchedId)) continue;
      const part = doc.bodies.find((b) => b.id === (e.body === watchedId && e.other ? e.other : e.body));
      note({ kind: e.kind as Exclude<Moment['kind'], 'hit'>, time: sim.time, who: nameOf(part), after: st ? Math.hypot(st.vx, st.vy) : 0, mass: st?.mass ?? 0 });
    }
    if (!st) return;
    const g = Math.hypot(doc.world.gravity[0], doc.world.gravity[1]);
    explainPast.push({ time: sim.time, state: st, forces: sim.forces(), warmth: sim.warmth(st.cx, st.cy), burning: sim.burning().includes(watchedId) });
    if (explainPast.length > 1800) explainPast.shift();
    if (!explainStart) explainStart = { ke: 0.5 * st.mass * (st.vx * st.vx + st.vy * st.vy) + 0.5 * st.inertia * st.omega * st.omega, pe: st.mass * g * st.cy };
    const change = explainPrev ? Math.hypot(st.vx - explainPrev.vx, st.vy - explainPrev.vy) : 0;
    // A knock: its velocity changed by a metre a second or more in one step, far more than any steady force does.
    if (explainPrev && change >= 1 && !sim.events.some((e) => e.other === watchedId && (e.kind === 'launch' || e.kind === 'bounce'))) {
      const press = sim.forces().filter((f) => f.kind === 'press').sort((a, b) => Math.hypot(b.fx, b.fy) - Math.hypot(a.fx, a.fy))[0];
      const before = Math.hypot(explainPrev.vx, explainPrev.vy);
      // Along the line of the knock, and relative to the thing it hit, which may be moving too.
      const size = press ? Math.hypot(press.fx, press.fy) : 0;
      const o = press?.other ? sim.state(press.other) : undefined;
      const along = press && size > 0 ? { closing: -((explainPrev.vx - (o?.vx ?? 0)) * press.fx + (explainPrev.vy - (o?.vy ?? 0)) * press.fy) / size, parting: ((st.vx - (o?.vx ?? 0)) * press.fx + (st.vy - (o?.vy ?? 0)) * press.fy) / size } : {};
      note({ kind: 'hit', time: sim.time, who: press?.other ? nameOf(doc.bodies.find((b) => b.id === press.other)) : 'something', before, after: Math.hypot(st.vx, st.vy), mass: st.mass, change, back: st.vx * explainPrev.vx + st.vy * explainPrev.vy < 0, ...along });
    }
    explainPrev = { vx: st.vx, vy: st.vy };
  }
  const rec = new Recorder();
  /** The remembered step being looked at, or null when the page shows where the run has got to. */
  let viewAt: number | null = null;
  const inCreator = () => !session && page === 'creator';
  const run = new MarbleRun();
  let runCheered = false;
  let pendingBlueprint: string | null = null;
  let machines = loadMachines(storage);
  const inMarbles = () => !session && page === 'marbles';
  let judge = new Evaluator(store.doc.goals, store.doc);
  const chain = new ChainLog(store.doc);
  /** What the sandbox was set to draw, kept while a puzzle borrows the settings. */
  let sandboxPick = { kind: settings.kind, material: settings.material };

  /** What the drawing tools were set to make, kept while an object's tool is in hand. */
  let drawPick: { kind: BodyKind; role: Role | null } = { kind: settings.kind, role: null };
  const fixedAllowed = () => !session || !!session.level.rules.fixed;

  const saveProgress = () => storage.set('progress', JSON.stringify(progress));
  const allowedTools = (): ToolId[] => (inTour() ? ['select'] : (session?.level.rules.tools ?? (inCreator() ? [...ALL_TOOLS, ...LEVEL_TOOLS] : ALL_TOOLS)).filter((t) => prefs.complexity !== 'little' || LITTLE_TOOLS.includes(t)).concat(OBJECT_TOOLS.filter((o) => allowedRoles().includes(o))));
  const PLAY_ROLES = ROLE_INFO.map((r) => r.id).filter((r) => r !== 'hazard');
  const allowedRoles = (): Role[] => (inTour() || prefs.complexity === 'little' ? [] : session ? (session.level.rules.roles ?? []) : inCreator() ? ROLE_INFO.map((r) => r.id) : PLAY_ROLES);
  const allowedMaterials = (): string[] => session?.level.rules.materials ?? allMaterials().map((m) => m.id);

  function grant() {
    const out = award(progress, ORDER, Date.now());
    progress = out.progress;
    return out.fresh.map((a) => a.title);
  }

  /** The special behaviours a level's pieces may have: those it lists, and gears wherever the Gear tool is on offer. */
  const rolesOf = (level: LevelDef): Role[] => [...(level.rules.roles ?? []), ...(level.rules.tools.includes('gear') && !level.rules.roles?.includes('gear') ? (['gear'] as Role[]) : [])];

  const userBodies = (doc: SceneDoc) => doc.bodies.filter((b) => !b.locked);
  /** What Clear removes: in the Marble Run Studio the dispenser and the cup stay. */
  const clearable = (doc: SceneDoc) => userBodies(doc).filter((b) => !inMarbles() || (b.id !== DISPENSER && b.id !== CUP));
  const userJoints = (doc: SceneDoc) => doc.joints.filter((j) => !j.locked);

  const actions: UiActions = {
    setTool(t) {
      tools[settings.tool].cancel();
      // An object's tool makes that object and nothing else; what the drawing tools were set to is put back afterwards.
      if (isObjectTool(t)) {
        if (!isObjectTool(settings.tool)) drawPick = { kind: settings.kind, role: settings.role };
        settings.role = t;
        settings.kind = fixedAllowed() ? OBJECTS[t].kind : 'dynamic';
      } else if (isObjectTool(settings.tool)) {
        settings.kind = drawPick.kind;
        settings.role = drawPick.role;
      }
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
    setRole(change) {
      const sel = store.doc.bodies.filter((b) => store.selection.has(b.id));
      if (sel.length === 0) {
        if (change.role !== undefined) settings.role = change.role;
        if (change.signal !== undefined) settings.signal = change.signal;
        if (change.dir !== undefined) settings.dir = change.dir;
        if (change.seconds !== undefined) settings.seconds = change.seconds;
        if (change.power !== undefined) settings.power = change.power;
        if (change.kick !== undefined) settings.kick = change.kick;
        return refresh();
      }
      applyToSelection((b) => {
        const role = change.role !== undefined ? change.role : (b.props?.role ?? null);
        // What a fan, thruster or magnet works on is kept only between those: a switch's signal does not become a fan's.
        const had = b.props?.role && roleInfo(b.props.role).power ? (b.props.signal ?? null) : null;
        const o = { signal: change.signal ?? b.props?.signal ?? settings.signal, dir: change.dir ?? b.props?.dir ?? settings.dir, seconds: change.seconds ?? b.props?.seconds ?? settings.seconds, power: change.power !== undefined ? change.power : had, kick: change.kick ?? b.props?.kick ?? HARD_KICK };
        const { props: _old, ...rest } = b;
        const props = withRole(b.props, role, o);
        return props ? { ...rest, props } : rest;
      });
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
      viewAt = null;
      sim.playing = !sim.playing;
      if (sim.playing) store.select([]);
      if (sim.playing && !session && page === 'lab' && !progress.inventions.includes(labRecord(labId))) {
        progress = { ...progress, inventions: [...progress.inventions, labRecord(labId)] };
        const fresh = grant();
        saveProgress();
        if (fresh.length) ui.toast(`New in your notebook: ${fresh.join(', ')}`);
      }
      refresh();
    },
    reset() {
      sim.reset();
      refresh();
    },
    step() {
      viewAt = null;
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
      // The player's own rules go too; a level's rules stay.
      const kept = (store.doc.automation ?? []).filter((r) => r.locked || !rulesEditable());
      const rules = (store.doc.automation ?? []).length - kept.length;
      if (ids.size + parts.size + rules === 0) return;
      sim.reset();
      const { automation: _gone, ...rest } = removeJoints(removeBodies(store.doc, ids), parts);
      store.commit(kept.length ? { ...rest, automation: kept } : rest);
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
      if (change.wait === null) delete params.waitFor;
      else if (change.wait !== undefined) params.waitFor = change.wait;
      if (change.slide) {
        params.motor = change.slide !== 'off';
        params.motorSpeed = Math.abs(params.motorSpeed ?? SLIDER_SPEEDS[0]);
        if (change.slide === 'piston') params.piston = true;
        else delete params.piston;
        if (change.slide === 'off') delete params.waitFor;
      }
      if (change.slideSpeed) params.motorSpeed = change.slideSpeed;
      const id = j.id;
      store.commit({ ...store.doc, joints: store.doc.joints.map((x) => (x === j ? { ...x, params } : x)) });
      store.selectJoint(id);
    },
    deletePart() {
      if (!store.joint) return;
      if (sim.live) return ui.toast('Press Reset to change parts.');
      store.commit(removeJoints(store.doc, new Set([store.joint])));
    },
    addRule() {
      if (!rulesEditable()) return;
      if (sim.live) return ui.toast('Press Reset to change the rules.');
      const rules = store.doc.automation ?? [];
      if (rules.length >= MAX_RULES) return ui.toast(`There is room for ${MAX_RULES} rules.`);
      let n = 1;
      while (rules.some((r) => r.id === `r${n}`)) n++;
      // A level's own rules count towards the room there is.
      store.commit({ ...store.doc, automation: [...rules, { id: `r${n}`, when: { on: 0 }, wait: 0, then: 'on', signal: 1 }] });
    },
    setRule(index, rule) {
      const rules = store.doc.automation ?? [];
      if (!rulesEditable() || !rules[index] || rules[index].locked) return;
      if (sim.live) return ui.toast('Press Reset to change the rules.');
      try {
        store.commit(validateScene({ ...store.doc, automation: rules.map((r, i) => (i === index ? { ...rule, id: r.id } : r)) }));
      } catch {
        refresh();
      }
    },
    removeRule(index) {
      const rules = store.doc.automation ?? [];
      if (!rulesEditable() || !rules[index] || rules[index].locked) return;
      if (sim.live) return ui.toast('Press Reset to change the rules.');
      const { automation: _old, ...rest } = store.doc;
      const left = rules.filter((_r: AutoRule, i) => i !== index);
      store.commit(left.length ? { ...rest, automation: left } : rest);
    },
    machines: () => machines,
    saveMachine() {
      if (sim.live) return ui.toast('Press Reset to save a machine.');
      const build = machineFrom(store.doc, store.selection);
      if (!build) return ui.toast('Select something you have built first.');
      if (machines.length >= MAX_MACHINES) return ui.toast(`There is room for ${MAX_MACHINES} machines. Delete one to save another.`);
      const name = freshName(machines);
      machines = [...machines, { name, build }];
      const kept = saveMachines(storage, machines);
      ui.toast(kept ? `Saved as “${name}”. It is under ${session || page !== 'sandbox' ? 'Machines' : 'Scenes'}, where you can rename it.` : 'This browser is blocking storage, so the machine will be gone when the page closes.');
    },
    renameMachine(index, name) {
      const clean = name.trim().slice(0, 30);
      if (!machines[index] || !clean) return;
      machines = machines.map((m, i) => (i === index ? { ...m, name: clean } : m));
      saveMachines(storage, machines);
    },
    removeMachine(index) {
      machines = machines.filter((_m, i) => i !== index);
      saveMachines(storage, machines);
    },
    addBlueprint(id) {
      const bp = id.startsWith('my:') ? machines[Number(id.slice(3))] : BLUEPRINTS.find((b) => b.id === id);
      if (!bp || (session && !session.set?.machines)) return;
      const build = 'id' in bp ? bp.build() : bp.build;
      if (session) {
        // A challenge only takes machines made of what the challenge itself allows.
        const r = session.level.rules;
        const fits = build.bodies.every((b) => r.materials.includes(b.material) && (b.kind === 'dynamic' || r.fixed) && (!b.props?.role || rolesOf(session!.level).includes(b.props.role)));
        if (!fits) return ui.toast('That machine uses materials or special parts this challenge does not allow.');
      }
      sim.reset();
      const out = insertBuild(store.doc, build, camera.x, Math.max(0, camera.y - 3));
      if (!out) return ui.toast('This page is full. Erase something to make room.');
      if (!store.commit(out.doc)) return;
      actions.setTool('select');
      store.select(out.ids);
      ui.toast(`${bp.name} added. Drag it where you want it, then press Play.`);
    },
    setLevel(change) {
      if (!inCreator()) return;
      if (sim.live) return ui.toast('Press Reset to change the level.');
      store.commit(writeSetup(store.doc, change));
    },
    levelTarget(selected) {
      if (!inCreator()) return;
      const id = selected ? [...store.selection][0] : undefined;
      if (selected && (!id || store.selection.size !== 1)) return ui.toast('Select one object first.');
      if (id && store.doc.bodies.find((b) => b.id === id)?.kind !== 'dynamic') return ui.toast('Choose something that moves: a goal is never reached by a fixed thing.');
      actions.setLevel({ target: id ?? null });
    },
    removeGoal(index) {
      if (!inCreator() || sim.live) return;
      const places = store.doc.goals.filter((g) => g.type !== 'events');
      const gone = places[index];
      if (gone) store.commit({ ...store.doc, goals: store.doc.goals.filter((g) => g !== gone) });
    },
    setChainGoal(count) {
      if (!inCreator()) return;
      if (sim.live) return ui.toast('Press Reset to change the level.');
      store.commit(setChain(store.doc, count));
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
      if (!session || session.level.solutions.length === 0) return;
      session.hintStep = Math.max(session.hintStep, 1);
      showHint();
    },
    hintMore() {
      if (!session || session.hintStep >= 3 || session.level.solutions.length === 0) return;
      session.hintStep++;
      const answer = session.level.solutions[0]!.build();
      if (session.hintStep === 2) session.ghost = sketchOf(answer);
      else {
        // The worked example is an ordinary edit: Undo brings the player's own drawings back.
        session.ghost = [];
        sim.reset();
        store.select([]);
        const rules = [...(store.doc.automation ?? []).filter((r) => r.locked), ...(answer.rules ?? [])];
        const { automation: _old, ...rest } = store.doc;
        store.commit({ ...rest, bodies: [...store.doc.bodies.filter((b) => b.locked), ...answer.bodies], joints: [...store.doc.joints.filter((j) => j.locked), ...answer.joints], ...(rules.length ? { automation: rules } : {}) });
      }
      showHint();
    },
    replay() {
      sim.reset();
      sim.playing = true;
      refresh();
    },
    setExperiment(id) {
      const ex = experiment(id);
      if (!ex || session || page !== 'lab') return;
      labId = id;
      sim.reset();
      store.load(ex.build());
      measure = { ...noMeasure(), ...ex.measure };
      followId = ex.follow ?? null;
      saveNow();
      fit();
      refresh();
      narrator.say(ex.question);
    },
    setGrade(grade) {
      prefs = { ...prefs, grade };
      storage.set('prefs', JSON.stringify(prefs));
      if (inTour()) {
        explainLevel = GRADES.find((g) => g.id === grade)!.level;
        measure = { ...noMeasure(), ...(grade === 'k3' ? {} : lesson(tourId)!.measure) };
      }
      refresh();
    },
    passTurn() {
      if (!turns) return;
      turns = nextTurn(turns, false);
      ui.toast(`${turns.players[turns.at]!.name}’s turn`);
      refresh();
    },
    toggleExplain() {
      explaining = !explaining;

      refresh();
    },
    setExplainLevel(level) {
      explainLevel = level;
      refresh();
    },
    toggleMeasure(which) {
      measure = { ...measure, [which]: !measure[which] };
      refresh();
    },
    follow() {
      const id = [...store.selection][0];
      if (!id || store.selection.size !== 1) return ui.toast('Select one object first.');
      if (store.doc.bodies.find((b) => b.id === id)?.kind !== 'dynamic') return ui.toast('Choose something that moves.');
      followId = id;
      refresh();
    },
    setWorld(change) {
      if (session || (change.gravity !== undefined && !GRAVITIES.some((g) => g.g === change.gravity)) || (change.wind !== undefined && !WINDS.some((w) => w.wind === change.wind)) || (change.temperature !== undefined && !TEMPERATURES.some((t) => t.t === change.temperature))) return;
      if (sim.live) return ui.toast('Press Reset to change gravity, temperature or wind.');
      const { wind: _old, temperature: _was, ...world } = store.doc.world;
      const wind = change.wind ?? store.doc.world.wind ?? 0;
      const temperature = change.temperature ?? store.doc.world.temperature ?? ROOM;
      // An ordinary room and still air are what a page has unless it says otherwise.
      store.commit({ ...store.doc, world: { ...world, gravity: change.gravity === undefined ? world.gravity : [0, change.gravity === 0 ? 0 : -change.gravity], ...(wind ? { wind } : {}), ...(temperature !== ROOM ? { temperature } : {}) } });
    },
    coachSkip() {
      endCoach(true);
    },
    scrub(index) {
      if (!sim.live || rec.length < 2) return;
      sim.playing = false;
      viewAt = index === null || index >= rec.length - 1 ? null : Math.max(0, Math.round(index));
      refresh();
    },
  };

  /**
   * First steps: three tips, each put away by doing what it says. 0 means the guide is not showing.
   * It is offered in the first puzzle and in the Sandbox until it has been followed to the end.
   */
  let coach = 0;
  let coachStart = 0;
  const COACH = [
    { text: 'Draw a line or a shape on the page, with the mouse or a finger. Whatever you draw becomes a real object.', target: '[data-tool="crayon"]' },
    { text: 'Now press Play and see what really happens.', target: '#play' },
    { text: 'Press Reset to put everything back, then change your drawing and try again. Undo takes back your last change.', target: '[data-act="reset"]' },
  ];
  function showCoach(step: number) {
    coach = step;
    const c = COACH[step - 1]!;
    const text = step === 3 && session ? `${c.text} Stuck? Hint, at the top, is free.` : c.text;
    ui.showCoach({ text, step, of: COACH.length, target: c.target });
    narrator.say(text);
  }
  function startCoach() {
    if (!prefs.guide) return;
    coachStart = userBodies(store.doc).length;
    showCoach(1);
  }
  /** Put the guide away. `done` means for good: it was followed to the end, or skipped. */
  function endCoach(done: boolean) {
    if (!coach) return;
    coach = 0;
    ui.hideCoach();
    if (done) {
      prefs = { ...prefs, guide: false };
      storage.set('prefs', JSON.stringify(prefs));
    }
  }
  function coachCheck() {
    if (coach === 1 && userBodies(store.doc).length > coachStart) showCoach(2);
    else if (coach === 2 && sim.playing) showCoach(3);
  }

  /** Automation rules can be written on the free pages, not in puzzles or challenges. */
  const rulesEditable = () => (session ? !!session.level.rules.auto : prefs.complexity !== 'little');

  /** What the trail and the graph are about: the player's choice, or failing that the first moving thing they could have made. */
  function following(): BodyDef | null {
    const moving = store.doc.bodies.filter((b) => b.kind === 'dynamic');
    return moving.find((b) => b.id === followId) ?? moving.find((b) => !b.locked) ?? moving[0] ?? null;
  }

  function showHint() {
    if (!session) return;
    const step = session.hintStep;
    const said = <T extends { text: string }>(h: T): T => (narrator.say(h.text), h);
    ui.showHint(said(
      step <= 1
        ? { text: session.level.hint, more: 'Show me a sketch' }
        : step === 2
          ? { text: session.ghost.length ? `${session.level.hint} The dashed blue lines show one way to do it. There are others!` : `${session.level.hint} One way needs nothing drawn at all, only rules. There are others!`, more: 'Build it for me' }
          : { text: (store.doc.automation ?? []).some((r) => !r.locked) ? 'One way to do it is set up: its rules are under Rules in the panel. Press Play to watch it work. Undo brings your own work back.' : 'One way to do it is on the page. Press Play to watch it work. Undo brings your own drawings back.', more: null },
    ));
  }

  function celebrate() {
    if (!session || session.celebrated) return;
    session.celebrated = true;
    const level = session.level;
    const pieces = userBodies(store.doc).length + userJoints(store.doc).length;
    const time = judge.finishedAt ?? sim.time;
    const set = session.set;
    endCoach(true);
    narrator.say(`Solved! ${level.title}.`);
    if (session.custom) {
      sound.win();
      ui.showWin({ ...(turns ? { together: turnTally(turns) } : {}), title: level.title, pieces, time, fresh: [], next: null, home: { href: '#/creator', label: 'Back to the editor' } });
      return;
    }
    if (set) progress = progress.inventions.includes(level.id) ? progress : { ...progress, inventions: [...progress.inventions, level.id] };
    else progress = recordSolve(progress, level.id, { pieces, time, hinted: session.hintStep > 0 });
    const fresh = grant();
    saveProgress();
    sound.win();
    ui.hideHint();
    if (set) {
      const next = set.levels[set.levels.indexOf(level) + 1];
      ui.showWin({ ...(turns ? { together: turnTally(turns) } : {}), title: level.title, pieces, time, fresh, next: next ? { href: `#/${set.id}/${next.id}`, label: `Next ${set.noun.toLowerCase()}` } : null, home: { href: `#/${set.id}`, label: backLabel(set) } });
    } else {
      const next = LEVELS[LEVELS.indexOf(level) + 1];
      ui.showWin({ ...(turns ? { together: turnTally(turns) } : {}), title: level.title, pieces, time, fresh, next: next ? { href: `#/level/${next.id}`, label: 'Next puzzle' } : null, home: { href: '#/map', label: 'Map' } });
    }
  }

  /** The moving things the player made, for goals about "anything you built". Fixed while a run lasts. */
  let mine: string[] = [];
  const findMine = () => (mine = store.doc.bodies.filter((b) => !b.locked && b.kind === 'dynamic').map((b) => b.id));

  const tellFail = (text: string) => {
    narrator.say(text);
    ui.showFail(text);
  };

  function tellFailure() {
    const f = judge.failed;
    if (!f) return;
    const body = store.doc.bodies.find((b) => b.id === f.body);
    const who = body?.look === 'eggs' ? 'The eggs' : body?.look ? `The ${body.look}` : 'It';
    if (f.why === 'burned') {
      sound.oops();
      tellFail(`${who} touched fire. Press Reset and keep it away from the flames.`);
      return refresh();
    }
    if (f.why === 'hurt') {
      sound.oops();
      tellFail(`${who} touched a hazard. Press Reset and try another way.`);
      return refresh();
    }
    sound.oops();
    tellFail(f.why === 'broke' ? `${who} broke. Press Reset and try another way.` : `${who} took too hard a bump. Press Reset and try something gentler.`);
    refresh();
  }

  sim.onBreak = (id) => {
    const body = store.doc.bodies.find((b) => b.id === id);
    sound.crack(body?.material === 'glass');
    if (chain.note('break')) refresh();
  };
  sim.onStep = () => {
    watchMoments();
    // A lesson has been watched once it has run its course: say what happened, and remember it.
    if (inTour() && !tourRan && sim.time >= lesson(tourId)!.after) {
      tourRan = true;
      if (!progress.inventions.includes(tourRecord(tourId))) {
        progress = { ...progress, inventions: [...progress.inventions, tourRecord(tourId)] };
        saveProgress();
      }
      narrator.say(lesson(tourId)!.text[prefs.grade].why);
      refresh();
    }
    rec.record(sim);
    const wasFailed = judge.failed;
    const fresh = chain.step(sim.events, (id) => sim.state(id));
    for (const e of sim.events) {
      if (e.kind === 'launch' || e.kind === 'bounce') sound.boing();
      else if (e.kind === 'switch' || e.kind === 'sensor' || e.kind === 'timer') sound.click();
      else if (e.kind === 'splash' || e.kind === 'melt' || e.kind === 'douse') sound.splash();
      if (e.kind === 'splash' && e.other) splashAt(e.body, e.other);
      else if (e.kind === 'burn') sound.crackle();
    }
    if (fresh.length) refresh();
    judge.step((id) => sim.state(id), STEP, sim.time, mine, { happened: chain.kinds.length, hazards: sim.events.filter((e) => e.kind === 'hazard' && e.other).map((e) => e.other!), fires: sim.events.filter((e) => e.kind === 'fire' && e.other).map((e) => e.other!) });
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
    if (coach === 3) endCoach(true);
    rec.clear();
    viewAt = null;
    run.reset();
    runCheered = false;
    judge.reset();
    chain.reset();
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
    html.dataset.dark = getTheme(prefs.theme).dark ? 'on' : 'off';
    html.dataset.text = prefs.bigText ? 'large' : 'normal';
    music.enabled = prefs.music;
    if (narrator.enabled && !prefs.narration) narrator.stop();
    narrator.enabled = prefs.narration;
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
      // Taking turns: that was this player's piece; now it is the next one's go.
      if (turns) {
        turns = nextTurn(turns, true);
        ui.toast(`${turns.players[turns.at]!.name}’s turn`);
        refresh();
      }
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
    // Everything on the page: the objects, and the stars and places to reach.
    const goals = store.doc.goals.filter((g) => g.type !== 'events').map((g) => (g.zone.shape === 'circle' ? { minX: g.zone.x - g.zone.r, minY: g.zone.y - g.zone.r, maxX: g.zone.x + g.zone.r, maxY: g.zone.y + g.zone.r } : g.zone));
    const box = unionBounds([...store.doc.bodies.map((b) => bodyBounds(b, b.pose)), ...goals]);
    if (!box) return;
    // On the ground, leave room above to build in. In space there is no above: leave room all round.
    const space = store.doc.world.gravity[0] === 0 && store.doc.world.gravity[1] === 0;
    const sky = space ? 0 : 5;
    const margin = space ? 6 : 0;
    const w = Math.max(box.maxX - box.minX + margin, 8);
    const h = Math.max(box.maxY - box.minY + sky + margin, 8);
    camera.zoom = Math.max(10, Math.min(60, (camera.width - 200) / w, (camera.height - 60) / h));
    camera.x = (box.minX + box.maxX) / 2;
    camera.y = (box.minY + box.maxY + sky) / 2;
  }

  function refresh() {
    coachCheck();
    const part = store.doc.joints.find((j) => j.id === store.joint);
    const sel = store.doc.bodies.filter((b) => store.selection.has(b.id));
    const same = <T,>(pick: (b: (typeof sel)[number]) => T): T | null => (sel.every((b) => pick(b) === pick(sel[0]!)) ? pick(sel[0]!) : null);
    ui.refresh({
      settings,
      shown: sel.length
        ? {
            kind: same((b) => b.kind),
            material: same((b) => b.material),
            color: same((b) => b.color ?? null),
            role: same((b) => b.props?.role ?? null),
            signal: same((b) => b.props?.signal ?? 0) ?? 0,
            dir: same((b) => b.props?.dir ?? 0) ?? 0,
            seconds: same((b) => b.props?.seconds ?? 2) ?? 2,
            power: same((b) => (b.props?.role && roleInfo(b.props.role).power ? (b.props.signal ?? null) : null)),
            kick: same((b) => b.props?.kick ?? HARD_KICK) ?? HARD_KICK,
            whole: sel.every(isObject),
          }
        : { kind: settings.kind, material: settings.material, color: settings.color, role: settings.role, signal: settings.signal, dir: settings.dir, seconds: settings.seconds, power: settings.power, kick: settings.kick, whole: false },
      roles: allowedRoles(),
      canUndo: store.canUndo,
      canRedo: store.canRedo,
      playing: sim.playing,
      live: sim.live,
      selectionCount: sel.length,
      userBodies: userBodies(store.doc).length + userJoints(store.doc).length,
      storageAvailable: storage.available,
      page: inTour() ? tourPage() : session
        ? {
            title: session.custom ? `Playing: ${session.level.title}` : session.set ? `${session.set.noun} ${session.level.number}: ${session.level.title}` : `${session.level.number}. ${session.level.title}`,
            back: session.custom ? { href: '#/creator', label: 'Editor' } : session.set ? { href: `#/${session.set.id}`, label: backLabel(session.set) } : { href: '#/map', label: 'Map' },
            goal: session.level.goal,
            pieces: session.level.rules.maxPieces ? { used: pieceCount(store.doc), max: session.level.rules.maxPieces } : null,
            chain: chainView(),
            kinds: !!session.level.rules.fixed,
            puzzle: true,
            scenes: false,
            machines: !!session.set?.machines,
            marbles: null,
            hints: session.level.solutions.length > 0,
            creator: null,
            lab: null,
            world: false,
            auto: !!session.level.rules.auto,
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
              chain: chainView(),
              kinds: true,
              marbles: { count: run.count, gap: run.gap, missing: !store.doc.bodies.some((b) => b.id === DISPENSER) || !store.doc.bodies.some((b) => b.id === CUP) },
              hints: false,
              creator: null,
              lab: null,
              world: true, auto: prefs.complexity !== 'little',
            }
          : page === 'creator'
            ? { title: 'Level Creator', back: { href: '#/', label: 'Menu' }, goal: describeGoals(store.doc), pieces: null, chain: chainView(), kinds: true, puzzle: false, scenes: true, machines: true, marbles: null, hints: false, creator: creatorView(), lab: null, world: true, auto: prefs.complexity !== 'little' }
            : page === 'lab'
              ? { title: 'Science Lab', back: { href: '#/', label: 'Menu' }, goal: experiment(labId)!.question, pieces: null, chain: chainView(), kinds: true, puzzle: false, scenes: true, machines: true, marbles: null, hints: false, creator: null, lab: experiment(labId)!, world: true, auto: prefs.complexity !== 'little' }
          : { title: 'Sandbox', back: { href: '#/', label: 'Menu' }, goal: null, pieces: null, chain: chainView(), kinds: true, puzzle: false, scenes: true, machines: true, marbles: null, hints: false, creator: null, lab: null, world: true, auto: prefs.complexity !== 'little' },
      rules: store.doc.automation ?? [],
      measure,
      explain: { on: explaining, level: explainLevel ?? prefs.complexity },
      // A lesson is watched, not built, so nobody takes turns in one.
      turn: turns && !inTour() ? turns.players[turns.at]! : null,
      following: describe(following()),
      world: { gravity: Math.abs(store.doc.world.gravity[1]), wind: store.doc.world.wind ?? 0, temperature: store.doc.world.temperature ?? ROOM },
      rewind: sim.live && !sim.playing && rec.length > 1 ? { frames: rec.length, at: viewAt ?? rec.length - 1, time: rec.time(viewAt ?? rec.length - 1), back: viewAt !== null } : null,
      tools: allowedTools(),
      materials: allowedMaterials(),
      complexity: prefs.complexity,
      steps: sim.steps,
      part: part
        ? {
            type: part.type === 'revolute' ? (part.params?.motor ? 'motor' : 'pin') : part.type,
            slide: part.type === 'slider' && part.params?.motor ? (part.params.piston ? 'piston' : 'push') : 'off',
            slideSpeed: Math.abs(part.params?.motorSpeed ?? SLIDER_SPEEDS[0]),
            cw: (part.params?.motorSpeed ?? -1) < 0,
            speed: Math.abs(part.params?.motorSpeed ?? MOTOR_SPEEDS[1]),
            stiffness: part.params?.stiffness ?? 3,
            wait: part.params?.waitFor ?? null,
          }
        : null,
    });
  }

  const describe = (b: BodyDef | null) => (b ? `the ${b.look ?? `${getMaterial(b.material).label.toLowerCase()} ${b.shapes.every((sh) => sh.type === 'circle') ? 'ball' : 'object'}`}` : null);

  /** The chain-reaction count: always when a goal asks for one, otherwise once something has happened. */
  function chainView() {
    const need = store.doc.goals.find((g) => g.type === 'events')?.count ?? 0;
    if (!need && chain.kinds.length === 0) return null;
    return { kinds: chain.kinds.map((k) => HAPPENINGS[k]), need };
  }

  function creatorView() {
    const doc = store.doc;
    const setup = readSetup(doc);
    const body = setup.target ? doc.bodies.find((b) => b.id === setup.target) : null;
    return {
      setup,
      goals: doc.goals.filter((g) => g.type !== 'events').map((g, i) => `${i + 1}. ${g.type === 'reach' ? 'A star to touch' : 'A place to rest in'}`),
      chain: doc.goals.find((g) => g.type === 'events')?.count ?? 0,
      target: body ? `The goals are about the ${body.material} object you chose (it shows a ring on the page).` : 'The goals are about whatever the player builds.',
    };
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (session?.custom) return;
    if (session) storage.set(`level:${session.level.id}`, JSON.stringify({ bodies: userBodies(store.doc), joints: userJoints(store.doc), rules: (store.doc.automation ?? []).filter((r) => !r.locked) }));
    else if (page === 'creator') storage.set('creator', JSON.stringify(store.doc));
    else if (page === 'lab') storage.set('lab', JSON.stringify({ doc: store.doc, id: labId }));
    // A lesson is a demonstration: nothing done to it is kept.
    else if (page === 'tour') return;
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

  /** The Science Lab as it was left, or the first experiment. */
  function savedLab(): SceneDoc {
    try {
      const raw = JSON.parse(storage.get('lab') ?? 'null') as { doc?: unknown; id?: string } | null;
      if (raw?.doc && raw.id && experiment(raw.id)) {
        const doc = validateScene(raw.doc as SceneDoc);
        labId = raw.id;
        return doc;
      }
    } catch {
      /* unreadable: start again */
    }
    return experiment(labId)!.build();
  }

  /** What the player had built in a puzzle last time, if it still fits the puzzle. */
  function savedPieces(level: LevelDef, base: SceneDoc): Build {
    try {
      const raw = JSON.parse(storage.get(`level:${level.id}`) ?? '{}') as Partial<Build> | BodyDef[];
      const saved: Partial<Build> = Array.isArray(raw) ? { bodies: raw } : raw;
      const taken = new Set(base.bodies.map((b) => b.id));
      const roles = rolesOf(level);
      const bodies = (saved.bodies ?? []).filter((b) => b && !b.locked && !taken.has(b.id) && (b.kind === 'dynamic' || level.rules.fixed) && (level.rules.materials.includes(b.material) || isObject(b)) && (!b.props?.role || roles.includes(b.props.role)));
      const known = new Set([...taken, ...bodies.map((b) => b.id)]);
      const fixed = new Set(base.joints.map((j) => j.id));
      const joints = (saved.joints ?? []).filter((j) => j && !j.locked && !fixed.has(j.id) && known.has(j.a) && (j.b === null || known.has(j.b)));
      const own = new Set((base.automation ?? []).map((r) => r.id));
      const rules = level.rules.auto ? (saved.rules ?? []).filter((r) => r && !r.locked && !own.has(r.id)) : [];
      validateScene({ ...base, bodies: [...base.bodies, ...bodies], joints: [...base.joints, ...joints], ...(rules.length || base.automation ? { automation: [...(base.automation ?? []), ...rules] } : {}) });
      return { bodies, joints, rules };
    } catch {
      return { bodies: [], joints: [] };
    }
  }

  function leavePage() {
    // A new page is a new round: the first player starts.
    if (turns) turns = freshTurns(turns);
    // An experiment's measurements belong to the experiment.
    if (!session && (page === 'lab' || page === 'tour')) {
      measure = noMeasure();
      followId = null;
    }
    // A lesson opens the explanation; leaving the lesson puts it away.
    if (inTour()) {
      explaining = false;
      explainLevel = null;
    }
    endCoach(false);
    narrator.stop();
    tools[settings.tool].cancel();
    sim.playing = false;
    saveNow();
    ui.hideHint();
    ui.hideWin();
    ui.hideFail();
    ui.closeDialogs();
  }

  function fitTools() {
    if (prefs.complexity === 'little') {
      settings.tidy = true;
      settings.snap = false;
    }
    if (!allowedTools().includes(settings.tool)) actions.setTool('crayon');
    if (!allowedMaterials().includes(settings.material)) settings.material = allowedMaterials()[0]!;
    if (settings.role && !allowedRoles().includes(settings.role)) settings.role = null;
  }

  /** Remember what the sandbox was set to draw before another page borrows the settings. */
  function stashPick() {
    if (!session && page === 'sandbox') sandboxPick = { kind: settings.kind, material: settings.material };
  }

  /** The level being made in the Level Creator, as it was left, or an empty page with a ground to start from. */
  function savedCreator(): SceneDoc {
    try {
      const raw = JSON.parse(storage.get('creator') ?? 'null') as SceneDoc | null;
      if (raw) return validateScene(raw);
    } catch {
      /* unreadable: start again */
    }
    const doc = emptyScene();
    doc.bodies = [{ id: 'b1', kind: 'fixed', material: 'earth', shapes: [{ type: 'box', hw: 12, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } }];
    return writeSetup(doc, {});
  }

  function enterLevel(level: LevelDef, set: ChallengeSet | null, custom = false) {
    leavePage();
    stashPick();
    const base = level.scene();
    session = { level, set, custom, hintStep: 0, celebrated: false, ghost: [] };
    sim.reset();
    const mine = custom ? { bodies: [], joints: [] } : savedPieces(level, base);
    const rules = [...(base.automation ?? []), ...(mine.rules ?? [])];
    store.load({ ...base, bodies: [...base.bodies, ...mine.bodies], joints: [...base.joints, ...mine.joints], ...(rules.length ? { automation: rules } : {}) });
    settings.kind = 'dynamic';
    fitTools();
    fit();
    refresh();
    narrator.say(`${level.title}. ${level.goal}`);
    if (!set && !custom && level.id === LEVELS[0]!.id) startCoach();
  }

  /** Open a lesson of the Physics Tour: its demonstration, with the explanation, and the graph where it has one. */
  function enterTour(id: string) {
    const l = lesson(id)!;
    leavePage();
    stashPick();
    session = null;
    page = 'tour';
    tourId = id;
    tourRan = false;
    sim.reset();
    store.load(l.build());
    const grade = GRADES.find((g) => g.id === prefs.grade)!;
    // The youngest get the demonstration and the words; the graph and arrows come with the older ranges.
    measure = { ...noMeasure(), ...(prefs.grade === 'k3' ? {} : l.measure) };
    followId = l.follow;
    explaining = true;
    explainLevel = grade.level;
    actions.setTool('select');
    fit();
    refresh();
    narrator.say(`${l.title}. ${l.text[prefs.grade].idea} ${l.text[prefs.grade].watch}`);
  }

  function tourPage(): UiState['page'] {
    const l = lesson(tourId)!;
    const i = LESSONS.indexOf(l);
    return {
      title: 'Physics Tour',
      back: { href: '#/tour', label: 'Lessons' },
      goal: null,
      pieces: null,
      chain: null,
      kinds: false,
      puzzle: false,
      scenes: false,
      machines: false,
      marbles: null,
      hints: false,
      creator: null,
      lab: null,
      world: false,
      auto: false,
      tour: { index: i, count: LESSONS.length, lesson: l, grade: prefs.grade, ran: tourRan, prev: LESSONS[i - 1]?.id ?? null, next: LESSONS[i + 1]?.id ?? null },
    };
  }

  function enterPage(which: 'sandbox' | 'marbles' | 'creator' | 'lab') {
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
      } else if (which === 'lab') {
        store.load(savedLab());
        const ex = experiment(labId)!;
        measure = { ...noMeasure(), ...ex.measure };
        followId = ex.follow ?? null;
        settings.kind = 'dynamic';
        settings.material = 'wood';
      } else if (which === 'creator') {
        store.load(savedCreator());
        // A level starts with its landscape.
        settings.kind = 'fixed';
        settings.material = 'earth';
      } else {
        store.load(storage.loadAuto() ?? EXAMPLES[0]!.build());
        settings.kind = sandboxPick.kind;
        settings.material = sandboxPick.material;
      }
    }
    fitTools();
    fit();
    refresh();
    if (which === 'lab') narrator.say(experiment(labId)!.question);
    if (which === 'sandbox' && !coach) startCoach();
  }

  const screens = buildScreens(
    ui.screen,
    () => ({ progress, prefs, levels: LEVELS, storageAvailable: storage.available, systemReducedMotion, canSpeak: narrator.supported, players: listPlayers(storage), player: currentPlayer(storage), turns }),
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
      addPlayer: (name) => addPlayer(storage, name) !== null,
      renamePlayer: (id, name) => renamePlayer(storage, id, name),
      removePlayer: (id) => removePlayer(storage, id),
      switchPlayer(id) {
        if (!listPlayers(storage).some((p) => p.id === id) || !storage.choosePlayer(id)) return;
        // Everything on the page belongs to the player who is leaving: save it, then start again as the other.
        saveNow();
        location.hash = '#/';
        location.reload();
      },
      setTurns(ids) {
        if (ids === null) {
          turns = null;
          refresh();
          return true;
        }
        const all = listPlayers(storage);
        const next = startTurns(ids.map((id) => all.find((p) => p.id === id)).filter((p): p is Player => !!p).map((p) => ({ name: p.name, colour: p.colour })));
        if (!next) return false;
        turns = next;
        refresh();
        return true;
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
    } else if (r.name === 'lesson') {
      if (!lesson(r.id)) return location.replace('#/tour');
      screens.hide();
      setBehind(false);
      enterTour(r.id);
      ui.canvas.focus({ preventScroll: true });
    } else if (r.name === 'creator-test') {
      // Play the level as it stands in the editor (or as it was last left there).
      const doc = inCreator() ? store.doc : savedCreator();
      if (inCreator()) saveNow();
      if (doc.goals.length === 0) {
        location.replace('#/creator');
        return ui.toast('Add a goal first: a star, a place to rest in, or a number of things that must happen.');
      }
      screens.hide();
      setBehind(false);
      enterLevel(levelFromDoc(doc), null, true);
      ui.canvas.focus({ preventScroll: true });
    } else if (r.name === 'sandbox' || r.name === 'marbles' || r.name === 'creator' || r.name === 'lab') {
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
  const unlock = () => {
    sound.unlock();
    music.unlock();
  };
  document.addEventListener('visibilitychange', () => music.setHidden(document.visibilityState === 'hidden'));
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  // A challenge's own rules (how many pieces, where to build) are checked on every edit.
  store.mend = mendGoals;
  store.guard = (next, prev) => {
    const why = session ? breach(session.level.rules, next, prev) : null;
    if (why) {
      ui.toast(why);
      sound.erase();
    }
    return !why;
  };

  let judgedGoals = store.doc.goals;
  let bodyCount = store.doc.bodies.length + store.doc.joints.length;
  findMine();
  store.subscribe((doc, reason) => {
    if (reason !== 'preview') {
      findMine();
      chain.setScene(doc);
    }
    if (reason === 'load' || doc.goals !== judgedGoals) judge = new Evaluator(doc.goals, doc);
    judgedGoals = doc.goals;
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
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || ui.anyDialogOpen() || screens.open) return;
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
    if (e.code !== 'Space' || ui.anyDialogOpen() || screens.open) return;
    const t = e.target;
    if (t instanceof HTMLButtonElement || t instanceof HTMLInputElement || t instanceof HTMLSelectElement) return;
    if (!input.spacePanned) actions.playPause();
  });

  new ResizeObserver(() => renderer.resize()).observe(ui.canvas);
  renderer.resize();
  route();
  ui.canvas.style.cursor = tools[settings.tool].cursor;

  /** What is on the page right now: the construction, minus anything that has broken, plus loose pieces and marbles. */
  let shownFor: { doc: SceneDoc; broken: number; marbles: number; melt: number; out: SceneDoc } | null = null;
  function shownDoc(): SceneDoc {
    const doc = store.doc;
    if (sim.broken.size === 0 && run.released.length === 0 && sim.melted.size === 0) return doc;
    if (shownFor && shownFor.doc === doc && shownFor.broken === sim.broken.size && shownFor.marbles === run.released.length && shownFor.melt === sim.meltCount) return shownFor.out;
    const gone = sim.broken;
    const ice = sim.melted;
    // Ice is shown as small as it has melted to, and not at all once it has melted away.
    const away = (id: string | null) => id !== null && (gone.has(id) || ice.get(id) === null);
    const out = {
      ...doc,
      bodies: [...doc.bodies.filter((b) => !away(b.id)).map((b) => ice.get(b.id) ?? b), ...[...gone.values()].flat(), ...run.released],
      joints: doc.joints.filter((j) => !away(j.a) && !away(j.b)),
    };
    shownFor = { doc, broken: gone.size, marbles: run.released.length, melt: sim.meltCount, out };
    return out;
  }

  /** The page as it was at a remembered step: only what was there then. */
  function rewoundDoc(at: number): SceneDoc {
    const doc = store.doc;
    const then = (id: string) => rec.has(at, id) || !rec.seen.has(id);
    return {
      ...doc,
      bodies: [...doc.bodies, ...[...sim.broken.values()].flat(), ...run.released].filter((b) => then(b.id)),
      joints: doc.joints.filter((j) => then(j.a) && (j.b === null || then(j.b))),
    };
  }

  let last = performance.now();
  let wasLive = false;
  let frames = 0;
  function frame(now: number) {
    sim.advance((now - last) / 1000);
    last = now;
    poofs = poofs.filter((p) => now - p.born < 450);
    sprays = sim.live ? sprays.filter((p) => sim.time - p.born < 0.9 && sim.time >= p.born) : [];
    ripples = sim.live ? ripples.filter((p) => sim.time - p.born < 3 && sim.time >= p.born) : [];
    const back = viewAt !== null && viewAt < rec.length ? viewAt : null;
    const followed = measure.trace || measure.graph ? following() : null;
    // Explaining: the forces on one object, as words in the card and arrows on the page.
    // The followed object is watched whether or not Explain is open, so that Explain can be opened part-way through and still look back.
    const subject = following();
    if ((subject?.id ?? null) !== watchedId || explaining !== watchedAwake) {
      const changed = (subject?.id ?? null) !== watchedId;
      watchedId = subject?.id ?? null;
      watchedAwake = explaining;
      sim.watch(watchedId, explaining);
      if (changed) forgetMoments();
    }
    if (!sim.live && (moments.length || explainStart || explainPast.length)) forgetMoments();
    // Now, or the moment being looked back at: the remembered step nearest to it.
    let then: (typeof explainPast)[number] | undefined;
    if (subject && sim.live) {
      if (back === null) {
        const state = sim.state(subject.id);
        if (state) then = { time: sim.time, state, forces: sim.forces(), warmth: sim.warmth(state.cx, state.cy), burning: sim.burning().includes(subject.id) };
      } else {
        const t = rec.time(back);
        for (let k = explainPast.length - 1; k >= 0 && !then; k--) if (explainPast[k]!.time <= t + 1e-6) then = explainPast[k];
      }
    }
    const subjectState = then?.state;
    const subjectForces = then?.forces ?? [];
    if (explaining && frames % 10 === 0) {
      const doc = store.doc;
      const level = explainLevel ?? prefs.complexity;
      // Now, everything is as the simulation has it. Looking back, where a thing was and how it moved come from the recording; its mass does not change.
      const stateOf = (id: string): BodyState | undefined => {
        const now = sim.state(id);
        if (back === null || !now) return now;
        const was = rec.at(back, id);
        return was ? { ...now, x: was.pose.x, y: was.pose.y, angle: was.pose.angle, cx: was.cx, cy: was.cy, vx: was.vx, vy: was.vy, omega: was.omega } : undefined;
      };
      ui.showExplanation(
        !subject
          ? 'There is nothing here that moves yet. Draw something, then press Play.'
          : !sim.live
            ? `Press Play, and this will say what is happening to ${nameOf(subject)}. Pause at any moment to read it.`
            : !then
              ? back !== null
                ? 'This moment is from before this object was chosen. Press Now to come back to the present.'
                : `${nameOf(subject).replace(/^./, (c) => c.toUpperCase())} is gone.`
              : explain({ body: subject, state: then.state, forces: then.forces, gravity: [doc.world.gravity[0], doc.world.gravity[1]], other: (id) => doc.bodies.find((b) => b.id === id), scene: doc, stateOf, ...(explainStart ? { start: explainStart } : {}), warmth: then.warmth, burning: then.burning }, level),
        sim.live ? moments.filter((mo) => !then || mo.time <= then.time + 1e-6).map((mo) => tell(mo, level)) : [],
        summarize({ bodies: doc.bodies, stateOf, gravity: [doc.world.gravity[0], doc.world.gravity[1]], wind: (doc.world.wind ?? 0) * WIND_SPEED, temperature: doc.world.temperature ?? ROOM, live: sim.live }, level),
      );
    }
    const measuring = (inTour() || prefs.complexity !== 'little') && (measure.velocity || measure.centre || followed);
    renderer.draw({
      // Marbles in flight are part of the run, not of the construction.
      doc: back !== null ? rewoundDoc(back) : shownDoc(),
      // While building, draw straight from the document so drags are instant.
      poseOf: (id) => (back !== null ? rec.at(back, id)?.pose : sim.live ? sim.renderPose(id) : undefined),
      ropeOf: (id) => (sim.live && back === null ? sim.ropePath(id) : undefined),
      measure: measuring
        ? {
            velocity: measure.velocity,
            centre: measure.centre,
            stateOf: (id) => (back !== null ? rec.at(back, id) : sim.state(id)),
            trail: measure.trace && followed && sim.live ? rec.path(followed.id, back ?? undefined) : null,
            followed: followed?.id ?? null,
          }
        : null,
      overlays: tools[settings.tool].overlay(),
      selection: store.selection,
      previewColor: previewColorFor(settings.material, settings.color),
      showGrid: settings.snap,
      showHandles: settings.tool === 'select' && !sim.live,
      poofs,
      sprays: sim.live && back === null ? sprays : [],
      ripples: sim.live && back === null ? ripples : [],
      wet: back === null && sim.live ? new Map(sim.wetness().map((w) => [w.id, w])) : undefined,
      now,
      goals: store.doc.goals.map((goal) => ({ goal, done: judge.progress.get(goal.id)?.done ?? false, fraction: judge.progress.get(goal.id)?.fraction ?? 0 })),
      ghost: session?.ghost ?? [],
      signals: sim.live ? sim.signals() : null,
      time: sim.live ? (back !== null ? rec.time(back) : sim.time) : null,
      drops: back === null ? sim.drops() : null,
      melting: sim.live && back === null ? sim.melted : null,
      forces: explaining && subjectState ? { at: [subjectState.cx, subjectState.cy], weight: subjectState.mass * Math.hypot(store.doc.world.gravity[0], store.doc.world.gravity[1]), list: subjectForces } : null,
      burning: back === null ? sim.burning() : [],
      doused: back === null ? sim.doused() : [],
      scorches: back === null ? sim.scorches() : [],
      area: sim.live ? null : (session?.level.rules.area ?? (inCreator() ? readSetup(store.doc).area : null)),
      marked: inCreator() ? readSetup(store.doc).target : null,
      joint: store.joint,
      still: reducedMotion,
    });
    if (measure.graph && (inTour() || prefs.complexity !== 'little') && (sim.playing || frames % 6 === 0)) {
      const data = followed && sim.live ? rec.series(followed.id) : { t: [], speed: [], height: [] };
      drawGraph(ui.graph, { ...data, cursor: back !== null ? rec.time(back) : null, dark: false });
      if (frames % 6 === 0) {
        const m = followed ? (back !== null ? rec.at(back, followed.id) : sim.state(followed.id)) : undefined;
        ui.graphSpeed.textContent = (m ? Math.hypot(m.vx, m.vy) : 0).toFixed(1);
        ui.graphHeight.textContent = (m ? m.cy : 0).toFixed(1);
      }
    }
    frames++;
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
  return { waterStats: (budget?: number) => {
    if (budget !== undefined) renderer.waterBudget = budget;
    return renderer.waterStats(performance.now());
  }, camera, sim, store, settings, actions, sound, music, narrator, coach: () => coach, judge: () => judge, progress: () => progress, prefs: () => prefs, marbles: () => ({ count: run.count, gap: run.gap, released: run.released.length, home: run.home.size }), lab: () => ({ id: labId, measure, following: following()?.id ?? null, viewAt, remembered: rec.length }), recorder: rec };
}
