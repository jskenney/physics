import { DIFFICULTIES, type LevelSetup } from '../levels/custom';
import { CRAYON_COLORS, isObjectTool, KICKS, OBJECT_TOOLS, PART_TOOLS, ROLE_INFO, roleInfo, SIGNAL_COLORS, SIGNAL_NAMES, SLIDER_SPEEDS, THICKNESSES, TIMER_SECONDS, type ObjectId, type Settings, type ToolId } from '../core/settings';
import { BLUEPRINTS } from '../levels/blueprints';
import { EXAMPLES } from '../levels/examples';
import { EXPERIMENTS, GRAVITIES, TEMPERATURES, WINDS, type Experiment, type Measure } from '../levels/lab';
import { MARBLE_COUNTS, MARBLE_GAPS } from '../levels/marbles';
import { allMaterials, getMaterial } from '../materials/registry';
import type { Complexity } from '../save/progress';
import type { SavedMachine } from '../save/machines';
import type { SavedScene } from '../save/storage';
import { drawThumb } from '../render/thumb';
import { makeObject, OBJECTS } from '../scene/objects';
import { drawObject } from '../render/parts';
import { GRADES, type Grade, type Lesson } from '../levels/tour';
import { mathml, plain } from '../explain/math';
import { FORCE_COLOUR, LEVELS, type Explanation, type Level, type Line } from '../explain/explain';
import { AUTO_TIMES, AUTO_WAITS, MAX_RULES, type AutoRule, type AutoTrigger, type BodyKind, type Role } from '../scene/schema';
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
  /** Change the selected part. */
  setPart(change: { motor?: 'off' | 'cw' | 'ccw'; speed?: number; stiffness?: number; wait?: number | null; slide?: 'off' | 'push' | 'piston'; slideSpeed?: number }): void;
  /** Change the special behaviour of the selection, or of the next drawing. */
  setRole(change: { role?: Role | null; signal?: number; dir?: number; seconds?: number; power?: number | null; kick?: number }): void;
  /** Automation rules. */
  addRule(): void;
  setRule(index: number, rule: AutoRule): void;
  removeRule(index: number): void;
  deletePart(): void;
  addBlueprint(id: string): void;
  setMarbles(change: { count?: number; gap?: number }): void;
  /** The player's own saved machines. */
  machines(): SavedMachine[];
  saveMachine(): void;
  renameMachine(index: number, name: string): void;
  removeMachine(index: number): void;
  /** Level Creator. */
  setLevel(change: Partial<LevelSetup>): void;
  /** Make the goals about the selected object, or (false) about anything the player builds. */
  levelTarget(selected: boolean): void;
  removeGoal(index: number): void;
  setChainGoal(count: number): void;
  /** Put the dispenser and the cup back if they have been erased. */
  marbleRestore(): void;
  marbleFresh(): void;
  hint(): void;
  hintMore(): void;
  replay(): void;
  /** Science Lab: put an experiment on the page as it was first set up. */
  setExperiment(id: string): void;
  toggleMeasure(which: keyof Measure): void;
  /** Explanations of what is happening to one object. */
  toggleExplain(): void;
  /** Taking turns: let the next player go. */
  passTurn(): void;
  /** Physics Tour: who the lessons are written for. */
  setGrade(grade: Grade): void;
  setExplainLevel(level: Level): void;
  /** Make the trail and the graph about the selected object. */
  follow(): void;
  setWorld(change: { gravity?: number; wind?: number; temperature?: number }): void;
  /** Look back at a remembered step of the run, or (null) return to where it has got to. */
  scrub(index: number | null): void;
  /** Put the first-steps guide away for good. */
  coachSkip(): void;
}

export interface UiState {
  settings: Settings;
  /** What the object panel shows: the selection's properties, or the next drawing's. */
  shown: { kind: BodyKind | null; material: string | null; color: string | null; role: Role | null; signal: number; dir: number; seconds: number; power: number | null; kick: number; /** Every selected thing is a ready-made object. */ whole: boolean };
  /** Special behaviours on offer; none hides that part of the panel. */
  roles: Role[];
  canUndo: boolean;
  canRedo: boolean;
  playing: boolean;
  live: boolean;
  selectionCount: number;
  userBodies: number;
  storageAvailable: boolean;
  /** What kind of page this is and how its header reads. */
  page: {
    title: string;
    back: { href: string; label: string };
    /** Shown beside the title: a puzzle's goal, or the marble count. */
    goal: string | null;
    /** A limit on how many pieces may be used, and how many are. */
    pieces: { used: number; max: number } | null;
    /** How a chain reaction is going: the kinds of thing that have happened, and how many are asked for (0 if none are). */
    chain: { kinds: string[]; need: number } | null;
    /** Fixed and decoration drawings are allowed (always so outside puzzles). */
    kinds: boolean;
    /** A puzzle or challenge: fixed scenery, a goal, hints, and only moving drawings. */
    puzzle: boolean;
    /** Opening, saving and example scenes are on offer. */
    scenes: boolean;
    /** Ready-made machines are on offer. */
    machines: boolean;
    marbles: { count: number; gap: number; missing: boolean } | null;
    /** Hints are on offer (puzzles with a recorded solution). */
    hints: boolean;
    /** Level Creator: the level's setup, its goals in words, and what its goals are about. */
    creator: { setup: LevelSetup; goals: string[]; chain: number; target: string } | null;
    /** Science Lab: the experiment on the page. */
    lab: Experiment | null;
    /** Physics Tour: the lesson on the page, who it is written for, and whether it has run. */
    tour?: { index: number; count: number; lesson: Lesson; grade: Grade; ran: boolean; prev: string | null; next: string | null } | null;
    /** Gravity and wind can be changed here. */
    world: boolean;
    /** Automation rules can be written here. */
    auto: boolean;
  };
  rules: AutoRule[];
  measure: Measure;
  explain: { on: boolean; level: Level };
  /** Taking turns: whose turn it is. */
  turn: { name: string; colour: string } | null;
  /** What the trail and graph are about, in words; null when there is nothing to follow. */
  following: string | null;
  world: { gravity: number; wind: number; temperature: number };
  /** Looking back over a paused run: how many steps are remembered, which is shown, and its time. Null when there is nothing to look back over. */
  rewind: { frames: number; at: number; time: number; back: boolean } | null;
  /** Tools and materials on offer right now. */
  tools: ToolId[];
  materials: string[];
  complexity: Complexity;
  steps: number;
  /** The selected part, if any. */
  part: { type: 'pin' | 'motor' | 'weld' | 'spring' | 'rope' | 'pulley' | 'slider'; cw: boolean; speed: number; stiffness: number; wait: number | null; slide: 'off' | 'push' | 'piston'; slideSpeed: number } | null;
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
  /** Where the "next" button goes and what it says, or null after the last one. */
  next: { href: string; label: string } | null;
  home: { href: string; label: string };
  /** Taking turns: who placed how many pieces. */
  together?: string;
}

const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'crayon', label: 'Draw', key: 'D' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'rect', label: 'Box', key: 'B' },
  { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'polygon', label: 'Shape', key: 'P' },
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'eraser', label: 'Erase', key: 'E' },
  { id: 'wheel', label: 'Wheel', key: 'W' },
  { id: 'pin', label: 'Pin', key: 'N' },
  { id: 'weld', label: 'Glue', key: 'U' },
  { id: 'motor', label: 'Motor', key: 'M' },
  { id: 'spring', label: 'Spring', key: 'S' },
  { id: 'rope', label: 'Rope', key: 'O' },
  { id: 'gear', label: 'Gear', key: 'T' },
  { id: 'pulley', label: 'Pulley', key: 'Y' },
  { id: 'slider', label: 'Slider', key: 'I' },
  { id: 'star', label: 'Star', key: '' },
  { id: 'zone', label: 'Goal', key: '' },
  { id: 'area', label: 'Build box', key: '' },
];

const TOOL_TIPS: Partial<Record<ToolId, string>> = {
  wheel: 'Wheel: drag a circle on top of something and it is pinned there',
  pin: 'Pin: click where two things overlap and they turn about that point',
  weld: 'Glue: click where two things overlap and they hold fast',
  motor: 'Motor: click a pin (or where one should go) to make it turn by itself',
  spring: 'Spring: drag from one thing to another, or to the empty page',
  rope: 'Rope: drag from one thing to another, or to the empty page',
  gear: 'Gear: drag a circle; it pins itself in place, and turns any gear whose teeth it meets',
  pulley: 'Pulley: drag from one thing up to where the wheel should be, then click the thing for the other end',
  slider: 'Slider: drag from a thing along the line it should move on',
  star: 'Star: click to place a star the chosen object must touch',
  zone: 'Goal: drag out a place the chosen object must come to rest in',
  area: 'Build box: drag out the only space the player may build in',
};
const PART_NAMES = { pin: 'Pin', motor: 'Motor', weld: 'Glue', spring: 'Spring', rope: 'Rope', pulley: 'Pulley', slider: 'Slider' };

const KINDS: { id: BodyKind; label: string; icon: string; tip: string }[] = [
  { id: 'dynamic', label: 'Moving', icon: 'moving', tip: 'Falls and can be pushed' },
  { id: 'fixed', label: 'Fixed', icon: 'fixed', tip: 'Pinned in place' },
  { id: 'decor', label: 'Decoration', icon: 'decor', tip: 'Just a drawing; nothing touches it' },
];

/** Short names that fit under a toolbar button. */
const OBJECT_LABELS: Record<ObjectId, string> = { fan: 'Fan', thruster: 'Thruster', launcher: 'Launcher', tap: 'Tap', oneway: 'Gate', trampoline: 'Trampoline', conveyor: 'Belt', trapdoor: 'Trapdoor', hazard: 'Spikes', sensor: 'Sensor', switch: 'Switch', timer: 'Timer', magnet: 'Magnet', electromagnet: 'E-magnet', heater: 'Heater', planet: 'Planet' };
const HOW: Record<string, string> = {
  aim: 'Click to put one down, or press and drag to point it the way you drag.',
  long: 'Click to put one down, or press and drag to stretch it from end to end.',
  grow: 'Click to put one down, or press and drag outwards for a bigger one.',
  put: 'Click to put one down.',
};
/** Behaviours that are still given to a drawing: water, fire, smoke and fog take whatever shape you draw. */
const DRAWN_ROLES: Role[] = ['water', 'liquid', 'fire', 'smoke', 'fog'];

export function buildUi(root: HTMLElement, act: UiActions) {
  root.innerHTML = `
    <header class="bar top">
      <a class="btn" id="back" href="#/" title="Leave this page (your work is kept)">‹ <span id="back-label">Menu</span></a>
      <h1 id="title">Sandbox</h1>
      <button type="button" class="btn" data-act="scenes" title="Open, save and example scenes">${icon('scenes', 20)}<span>Scenes</span></button>
      <button type="button" class="btn" data-act="machines" title="Add a ready-made machine to take apart" hidden>${icon('scenes', 20)}<span>Machines</span></button>
      <span class="chip" id="mode" role="status">Building</span>
      <span class="chip turn" id="turn" role="status" hidden><i class="swatch" id="turn-colour"></i><span id="turn-name"></span><button type="button" class="btn small" data-act="passTurn" title="Let the next player go without adding anything">Pass</button></span>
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
          <div class="tool-tabs" id="tool-tabs" role="tablist" aria-label="Tools or objects">
            <button type="button" class="tool-tab" role="tab" data-tool-tab="draw" aria-selected="true" title="Tools for drawing and joining">Tools</button>
            <button type="button" class="tool-tab" role="tab" data-tool-tab="objects" aria-selected="false" title="Ready-made objects to put on the page">Objects</button>
          </div>
          <div class="tool-grid" id="tools-draw">
          ${TOOLS.map((t, i) => `<button type="button" class="tool" data-tool="${t.id}" title="${TOOL_TIPS[t.id] ?? t.label}${t.key ? ` (${t.key}${i < 7 ? ` or ${i + 1}` : ''})` : ''}" aria-pressed="false">${icon(t.id, 26)}<span>${t.label}</span></button>`).join('')}
          </div>
          <div class="tool-grid objects" id="tools-objects" hidden>
          ${OBJECT_TOOLS.map((o) => `<button type="button" class="tool" data-tool="${o}" title="${roleInfo(o).label}: ${roleInfo(o).about}" aria-pressed="false"><canvas class="object-icon" data-object-icon="${o}" width="88" height="64" aria-hidden="true"></canvas><span>${OBJECT_LABELS[o]}</span></button>`).join('')}
          </div>
        </div>
        <button type="button" class="rail-tab" data-collapse="left" title="Hide or show tools" aria-label="Hide or show tools">${icon('chevron', 16)}</button>
      </nav>
      <aside class="rail right" aria-label="Object properties">
        <button type="button" class="rail-tab" data-collapse="right" title="Hide or show properties" aria-label="Hide or show properties">${icon('chevron', 16)}</button>
        <div class="rail-body">
          <div id="lab-only" hidden>
            <h2>Experiment</h2>
            <select id="lab-pick" aria-label="Experiment" title="Choose an experiment">
              ${EXPERIMENTS.map((e, i) => `<option value="${e.id}">${i + 1}. ${e.name}</option>`).join('')}
            </select>
            <p id="lab-question"></p>
            <h3>Things to try</h3>
            <ul id="lab-tries"></ul>
            <details id="lab-why"><summary>What is going on?</summary><p></p></details>
            <div class="group"><button type="button" class="opt wide" data-act="labAgain" title="Put this experiment back the way it started">${icon('reset', 20)}<span>Set it up again</span></button></div>
            <hr />
          </div>
          <div id="marble-only" hidden>
            <h2>Marble run</h2>
            <h3>Marbles each run</h3>
            <div class="group grid2" role="group" aria-label="Marbles each run">
              ${MARBLE_COUNTS.map((n) => `<button type="button" class="opt" data-marbles="${n}" aria-pressed="false">${n}</button>`).join('')}
            </div>
            <h3>Time between marbles</h3>
            <div class="group" role="group" aria-label="Time between marbles">
              ${MARBLE_GAPS.map((g) => `<button type="button" class="opt" data-gap="${g.seconds}" title="${g.seconds} seconds apart" aria-pressed="false">${g.label}</button>`).join('')}
            </div>
            <div class="group">
              <button type="button" class="opt wide" data-act="marbleRestore" id="marble-restore" title="Put the dispenser and the cup back on the page" hidden>${icon('undo', 20)}<span>Put back dispenser and cup</span></button>
              <button type="button" class="opt wide" data-act="marbleFresh" title="Swap the page for the starting marble run (Undo brings yours back)">${icon('reset', 20)}<span>Starting run</span></button>
            </div>
            <hr />
          </div>
          <div id="creator-only" hidden>
            <h2>Level</h2>
            <label class="field">Name<input id="level-title" type="text" maxlength="40" /></label>
            <h3>Goals</h3>
            <p class="note" id="level-target"></p>
            <div class="group">
              <button type="button" class="opt wide" data-act="levelTargetSelected" id="level-target-selected" title="Select one object first: the goals will be about it">Goals are about the selected object</button>
              <button type="button" class="opt wide" data-act="levelTargetMine" title="The goals will be about whatever the player builds">Goals are about what the player builds</button>
            </div>
            <ul id="goal-list"></ul>
            <label class="field">Different kinds of thing that must happen
              <select id="level-chain">${[0, 1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n === 0 ? 'None' : n}</option>`).join('')}</select>
            </label>
            <h3>The player gets</h3>
            <div class="checks" id="level-parts">
              ${PART_TOOLS.map((t) => `<label><input type="checkbox" data-level-part="${t}" />${TOOLS.find((x) => x.id === t)!.label}</label>`).join('')}
            </div>
            <div class="checks" id="level-materials">
              ${allMaterials().map((m) => `<label><input type="checkbox" data-level-material="${m.id}" />${m.label}</label>`).join('')}
            </div>
            <div class="checks">
              <label><input type="checkbox" id="level-special" />Special parts</label>
              <label><input type="checkbox" id="level-fixed" />Fixed pieces</label>
            </div>
            <label class="field">Most pieces (empty for no limit)<input id="level-max" type="number" min="1" max="99" inputmode="numeric" /></label>
            <div class="group"><button type="button" class="opt wide" data-act="levelNoArea" id="level-no-area" hidden>Remove the build box</button></div>
            <label class="field">Difficulty
              <select id="level-difficulty">${DIFFICULTIES.map((d) => `<option>${d}</option>`).join('')}</select>
            </label>
            <div class="group"><a class="btn primary" id="level-test" href="#/creator/test" title="Play the level as a player would">Play this level</a></div>
            <hr />
          </div>
          <h2 id="panel-title">Next drawing</h2>
          <div id="look">
          <div class="group" role="group" aria-label="Kind">
            ${KINDS.map((k) => `<button type="button" class="opt wide" data-kind="${k.id}" title="${k.tip}" aria-pressed="false">${icon(k.icon, 20)}<span>${k.label}</span></button>`).join('')}
          </div>
          <p class="note" id="object-how" hidden></p>
          <div id="skin">
          <h3>Material</h3>
          <div class="group grid2" role="group" aria-label="Material">
            ${allMaterials().map((m) => `<button type="button" class="opt" data-material="${m.id}" aria-pressed="false"><i class="swatch" style="background:${m.fill};border-color:${m.ink}"></i><span>${m.label}</span></button>`).join('')}
          </div>
          <p class="note" id="values" hidden></p>
          <p class="note" id="fire-note" hidden></p>
          <p class="note" id="ice-note" hidden>Ice melts once you press Play: a thin line in a few seconds, a thick block in a minute or so. It goes faster in water, near a heater and on a warmer page, and turns into real water that runs away. Reset brings it back.</p>
          <h3>Colour</h3>
          <div class="group colors" role="group" aria-label="Colour">
            <button type="button" class="dot auto" data-color="" title="Use the material's colour" aria-pressed="false">A</button>
            ${CRAYON_COLORS.map((c) => `<button type="button" class="dot" data-color="${c}" style="--c:${c}" title="Crayon colour" aria-label="Colour ${c}" aria-pressed="false"></button>`).join('')}
          </div>
          </div>
          <div id="special">
            <h3 id="special-title">Special</h3>
            <select id="role" aria-label="Special behaviour" title="Give this drawing a special behaviour">
              <option value="">Ordinary object</option>
              ${ROLE_INFO.filter((r) => DRAWN_ROLES.includes(r.id)).map((r) => `<option value="${r.id}">${r.label}</option>`).join('')}
            </select>
            <p class="note" id="role-about" hidden></p>
            <div class="group" role="group" aria-label="Arrow direction" id="role-dir" hidden>
              ${['→', '↑', '←', '↓'].map((a, i) => `<button type="button" class="opt" data-dir="${i}" aria-label="Arrow ${['right', 'up', 'left', 'down'][i]}" title="Arrow points ${['right', 'up', 'left', 'down'][i]} (turns with the drawing)" aria-pressed="false">${a}</button>`).join('')}
            </div>
            <div class="group" role="group" aria-label="Signal" id="role-signal" hidden>
              ${SIGNAL_NAMES.map((n, i) => `<button type="button" class="opt" data-signal="${i}" title="Signal ${n}" aria-label="Signal ${n}" aria-pressed="false"><i class="swatch" style="background:${SIGNAL_COLORS[i]};border-color:${SIGNAL_COLORS[i]}"></i><span>${n}</span></button>`).join('')}
            </div>
            <div class="group" role="group" aria-label="Launcher strength" id="role-kick" hidden>
              ${KICKS.map((k, i) => `<button type="button" class="opt" data-kick="${k}" title="Sends things off at ${k} metres a second" aria-pressed="false">${['Gentle', 'Medium', 'Hard'][i]}</button>`).join('')}
            </div>
            <div id="role-power" hidden>
              <h3>Works</h3>
              <div class="group" role="group" aria-label="Works">
                <button type="button" class="opt" data-power="" title="Works from the moment you press Play" aria-pressed="false">Always</button>
                ${SIGNAL_NAMES.map((n, i) => `<button type="button" class="opt" data-power="${i}" title="Works only while signal ${n} is on" aria-label="While signal ${n} is on" aria-pressed="false"><i class="swatch" style="background:${SIGNAL_COLORS[i]};border-color:${SIGNAL_COLORS[i]}"></i><span>${n}</span></button>`).join('')}
              </div>
            </div>
            <div class="group" role="group" aria-label="Timer seconds" id="role-seconds" hidden>
              ${TIMER_SECONDS.map((t) => `<button type="button" class="opt" data-seconds="${t}" title="${t} second${t === 1 ? '' : 's'} after Play" aria-pressed="false">${t} s</button>`).join('')}
            </div>
          </div>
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
          <div id="part-only" hidden>
            <div id="part-motor">
              <h3>Turning</h3>
              <div class="group" role="group" aria-label="Motor">
                <button type="button" class="opt" data-motor="off" aria-pressed="false">Free</button>
                <button type="button" class="opt" data-motor="cw" aria-pressed="false" title="Motor, clockwise">⟳ Motor</button>
                <button type="button" class="opt" data-motor="ccw" aria-pressed="false" title="Motor, anticlockwise">⟲ Motor</button>
              </div>
              <div id="part-speed">
                <h3>Speed</h3>
                <div class="group" role="group" aria-label="Motor speed">
                  <button type="button" class="opt" data-speed="2.5" aria-pressed="false">Slow</button>
                  <button type="button" class="opt" data-speed="5" aria-pressed="false">Medium</button>
                  <button type="button" class="opt" data-speed="10" aria-pressed="false">Fast</button>
                </div>
              </div>
            </div>
            <div id="part-slide">
              <h3>Moving</h3>
              <div class="group" role="group" aria-label="Slider drive">
                <button type="button" class="opt" data-slide="off" title="Slides freely along its track" aria-pressed="false">Free</button>
                <button type="button" class="opt" data-slide="push" title="Pushes to the far end of the track and holds there" aria-pressed="false">Push</button>
                <button type="button" class="opt" data-slide="piston" title="A piston: goes to the end and comes back, over and over" aria-pressed="false">Back and forth</button>
              </div>
              <div id="part-slide-speed">
                <h3>Speed</h3>
                <div class="group" role="group" aria-label="Slider speed">
                  ${SLIDER_SPEEDS.map((v, i) => `<button type="button" class="opt" data-slidespeed="${v}" title="${v} metre${v === 1 ? '' : 's'} a second" aria-pressed="false">${['Slow', 'Medium', 'Fast'][i]}</button>`).join('')}
                </div>
              </div>
            </div>
            <div id="part-pulley"><p class="note">The rope runs over a wheel fixed to the page. When one end goes up, the other comes down. To move the wheel, remove the pulley and make it again.</p></div>
            <div id="part-wait">
              <h3>Works</h3>
              <div class="group" role="group" aria-label="Works">
                <button type="button" class="opt" data-wait="" title="Runs from the moment you press Play" aria-pressed="false">Always</button>
                ${SIGNAL_NAMES.map((n, i) => `<button type="button" class="opt" data-wait="${i}" title="Works only while signal ${n} is on" aria-label="While signal ${n} is on" aria-pressed="false"><i class="swatch" style="background:${SIGNAL_COLORS[i]};border-color:${SIGNAL_COLORS[i]}"></i><span>${n}</span></button>`).join('')}
              </div>
            </div>
            <div id="part-spring">
              <h3>Stiffness</h3>
              <div class="group" role="group" aria-label="Spring stiffness">
                <button type="button" class="opt" data-stiff="1.5" aria-pressed="false">Soft</button>
                <button type="button" class="opt" data-stiff="3" aria-pressed="false">Medium</button>
                <button type="button" class="opt" data-stiff="7" aria-pressed="false">Stiff</button>
              </div>
            </div>
            <h3>Part</h3>
            <div class="group"><button type="button" class="opt wide" data-act="deletePart" title="Remove this part (Del)">${icon('trash', 20)}<span>Remove</span></button></div>
          </div>
          <div id="selection-only" hidden>
            <h3>Selection</h3>
            <div class="group">
              <button type="button" class="opt wide" data-act="saveMachine" id="save-machine" title="Keep the selected things, and whatever they are joined to, as a machine to use again">${icon('scenes', 20)}<span>Save as a machine</span></button>
              <button type="button" class="opt wide" data-act="duplicate" title="Duplicate (Ctrl+D)">${icon('duplicate', 20)}<span>Duplicate</span></button>
              <button type="button" class="opt wide" data-act="delete" title="Delete (Del)">${icon('trash', 20)}<span>Delete</span></button>
            </div>
          </div>
          <div id="auto-only">
            <hr />
            <h2>Automation</h2>
            <div class="group"><button type="button" class="opt wide" data-act="rules" id="rules-button" title="Rules that turn signals on and off: WHEN this THEN that">${icon('motor', 20)}<span id="rules-count">Rules</span></button></div>
          </div>
          <div id="science">
            <hr />
            <h2>Measure</h2>
            <div class="group" role="group" aria-label="Measure">
              <button type="button" class="opt wide" data-measure="velocity" title="An arrow on every moving thing: which way it is going and how fast" aria-pressed="false"><span>Speed arrows</span></button>
              <button type="button" class="opt wide" data-measure="centre" title="A mark at every moving thing's centre of mass, the point it balances on" aria-pressed="false"><span>Balance points</span></button>
              <button type="button" class="opt wide" data-measure="trace" title="Draw the path the followed object takes" aria-pressed="false"><span>Trail</span></button>
              <button type="button" class="opt wide" data-measure="graph" title="Plot the followed object's speed and height against time" aria-pressed="false"><span>Graph</span></button>
            </div>
            <p class="note" id="follow-note"></p>
            <div class="group"><button type="button" class="opt wide" data-act="follow" id="follow" title="Select one moving object first: the trail and the graph will be about it">Follow the selected object</button></div>
            <div id="world-only">
              <h3>Gravity</h3>
              <div class="group grid2" role="group" aria-label="Gravity">
                ${GRAVITIES.map((g) => `<button type="button" class="opt" data-gravity="${g.g}" title="${g.g} m/s² downwards" aria-pressed="false">${g.label}</button>`).join('')}
              </div>
              <h3>Temperature</h3>
              <div class="group" role="group" aria-label="Temperature">
                ${TEMPERATURES.map((t) => `<button type="button" class="opt" data-temp="${t.t}" title="${t.name}: ${t.t} °F (${Math.round(((t.t - 32) * 5) / 9)} °C)${t.t <= 32 ? '. Ice does not melt' : ''}" aria-label="${t.name}, ${t.t} degrees Fahrenheit" aria-pressed="false">${t.t}°</button>`).join('')}
              </div>
              <h3>Wind</h3>
              <div class="group" role="group" aria-label="Wind">
                ${WINDS.map((w) => `<button type="button" class="opt" data-wind="${w.wind}" title="${w.name}" aria-label="${w.name}" aria-pressed="false">${w.label}</button>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </aside>
      <section class="lesson-card" id="tour" aria-label="Lesson" hidden>
        <p class="note" id="tour-count"></p>
        <h2 id="tour-title"></h2>
        <div class="group" role="group" aria-label="Grade range">
          ${GRADES.map((g) => `<button type="button" class="opt" data-tour-grade="${g.id}" title="${g.label}: ${g.about}" aria-pressed="false">${g.label.replace('Grades ', '')}</button>`).join('')}
        </div>
        <h3>The idea</h3>
        <p id="tour-idea"></p>
        <div class="formula" id="tour-formulas" role="math" hidden></div>
        <h3>Watch for</h3>
        <p id="tour-watch"></p>
        <p class="note" id="tour-go">Press Play to run it.</p>
        <div id="tour-after" hidden>
          <h3>What happened</h3>
          <p id="tour-why"></p>
          <h3>Try next</h3>
          <p id="tour-try"></p>
        </div>
        <div class="row tour-nav">
          <a class="btn" id="tour-back">‹ Back</a>
          <a class="btn primary" id="tour-next">Next ›</a>
        </div>
      </section>
      <section class="explain" id="explain" aria-label="Explanation" aria-live="off" hidden>
        <div class="explain-head">
          <h2 id="explain-name">Explain</h2>
          <button type="button" class="btn small" data-act="explain" title="Close the explanation" aria-label="Close the explanation">×</button>
        </div>
        <div class="group" role="group" aria-label="How much to explain">
          ${LEVELS.map((l) => `<button type="button" class="opt" data-explain-level="${l.id}" title="${l.about}" aria-pressed="false">${l.label}</button>`).join('')}
        </div>
        <p id="explain-headline"></p>
        <ul id="explain-lines"></ul>
        <h3 id="explain-moments-title" hidden>Just happened</h3>
        <ul id="explain-moments"></ul>
        <h3 id="explain-scene-title" hidden>The whole page</h3>
        <ul id="explain-scene"></ul>
        <p class="note" id="explain-note"></p>
        <div class="group"><button type="button" class="opt wide" data-act="follow" title="Select one moving object first, then press this">Explain the selected object instead</button></div>
      </section>
      <section class="graph" id="graph" aria-label="Graph of the followed object" hidden>
        <canvas width="300" height="130" role="img" aria-label="Speed and height against time"></canvas>
        <p><span class="key speed">▬ Speed <b id="graph-speed">0.0</b> m/s</span><span class="key height">▬ Height <b id="graph-height">0.0</b> m</span></p>
      </section>
      <section class="coach" id="coach" aria-label="First steps" aria-live="polite" hidden>
        <p id="coach-text"></p>
        <div class="row"><span class="steps" id="coach-steps"></span><button type="button" class="btn" data-act="coachSkip">Skip the guide</button></div>
      </section>
      <div class="rewind" id="rewind" hidden>
        <label for="rewind-slider">Look back</label>
        <input type="range" id="rewind-slider" min="0" max="1" step="1" value="1" title="Drag to look back over the last 30 seconds of the run" />
        <span id="rewind-time" class="note">0.0 s</span>
        <button type="button" class="btn" data-act="rewindNow" id="rewind-now" title="Return to where the run has got to">Now</button>
      </div>
      <section class="card" id="hint" aria-label="Hint" hidden>
        <p id="hint-text"></p>
        <div class="row"><button type="button" class="btn" data-act="hintMore" id="hint-more">More help</button><button type="button" class="btn" data-act="hintClose">Close</button></div>
      </section>
      <section class="card" id="fail" role="alert" hidden>
        <p id="fail-text"></p>
        <div class="row"><button type="button" class="btn primary" data-act="failReset">Reset</button><button type="button" class="btn" data-act="failClose">Keep watching</button></div>
      </section>
      <section class="card" id="win" aria-label="Puzzle solved" hidden>
        <h2 tabindex="-1">★ Solved!</h2>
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
      <button type="button" class="btn" data-act="explain" id="explain-button" title="Explain what is pushing and pulling one object, and why it moves as it does" aria-pressed="false">? <span>Explain</span></button>
      <span class="spacer"></span>
      <span id="chain" class="chip" role="status" hidden></span>
      <span id="pieces" class="chip" role="status" title="A drawing counts as one piece, and so does each part" hidden></span>
      <span id="clock" class="note">0.0 s</span>
      <button type="button" class="btn sq" data-act="zoomOut" title="Zoom out" aria-label="Zoom out">${icon('zoomOut')}</button>
      <button type="button" class="btn sq" data-act="zoomIn" title="Zoom in" aria-label="Zoom in">${icon('zoomIn')}</button>
      <button type="button" class="btn sq" data-act="fit" title="Show everything" aria-label="Show everything">${icon('fit')}</button>
      <span class="sep"></span>
      <button type="button" class="btn" data-act="clear" title="Remove everything you added">${icon('trash', 20)}<span>Clear</span></button>
    </footer>
    <div id="screen" class="screen" hidden></div>
    <dialog id="rules" aria-labelledby="rules-title">
      <div class="dialog-head"><h2 id="rules-title">Automation rules</h2><button type="button" class="btn sq" data-act="closeRules" aria-label="Close">${icon('close')}</button></div>
      <p class="note">Switches, sensors and timers turn a signal on. A rule can turn signals on and off as well. Trapdoors open when their signal comes on; motors, sliders, fans, thrusters and magnets can be told to work only while a signal is on.</p>
      <ol id="rule-list"></ol>
      <div class="row"><button type="button" class="btn primary" data-act="addRule" id="rule-add">Add a rule</button></div>
    </dialog>
    <dialog id="scenes" aria-labelledby="scenes-title">
      <div class="dialog-head"><h2 id="scenes-title">Scenes</h2><button type="button" class="btn sq" data-act="closeScenes" aria-label="Close">${icon('close')}</button></div>
      <div class="scenes-only">
      <h3>Examples to take apart</h3>
      <div class="row">${EXAMPLES.map((e) => `<button type="button" class="btn" data-example="${e.id}">${e.name}</button>`).join('')}</div>
      </div>
      <h3>Ready-made machines to add</h3>
      <div class="cards" id="bp-ready">${BLUEPRINTS.map((b) => `<button type="button" class="bp" data-blueprint="${b.id}"><canvas width="132" height="84" aria-hidden="true"></canvas><span>${b.name}</span></button>`).join('')}</div>
      <h3>Your machines</h3>
      <p class="note">Select something you have built and press “Save as a machine” to keep it here.</p>
      <div class="cards" id="bp-mine"></div>
      <div class="scenes-only">
      <h3>Saved in this browser</h3>
      <p class="note" id="storage-note"></p>
      <form class="row" id="save-form"><input id="save-name" type="text" maxlength="40" placeholder="Name this scene" aria-label="Scene name" required /><button type="submit" class="btn primary">Save</button></form>
      <ul id="saved-list"></ul>
      <h3>As a file</h3>
      <div class="row">
        <button type="button" class="btn" data-act="export">Save to a file</button>
        <button type="button" class="btn" data-act="import">Open a file</button>
        <input id="import-file" type="file" accept=".json,application/json" aria-label="Scene file to open" hidden />
      </div>
      </div>
    </dialog>`;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const canvas = $<HTMLCanvasElement>('#world');
  const dialog = $<HTMLDialogElement>('#scenes');
  const rulesDialog = $<HTMLDialogElement>('#rules');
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
    $('#win-stats').textContent = `${w.title}: ${w.pieces} piece${w.pieces === 1 ? '' : 's'}, ${w.time.toFixed(1)} seconds.${w.together ? ` Built together: ${w.together}.` : ''}`;
    const fresh = $('#win-fresh');
    fresh.hidden = w.fresh.length === 0;
    fresh.textContent = w.fresh.length ? `New in your notebook: ${w.fresh.join(', ')}` : '';
    const next = $<HTMLAnchorElement>('#win-next');
    next.hidden = w.next === null;
    if (w.next) {
      next.href = w.next.href;
      next.textContent = w.next.label;
    }
    const home = $<HTMLAnchorElement>('#win-map');
    home.href = w.home.href;
    home.textContent = w.home.label;
    home.classList.toggle('primary', w.next === null);
    $('#win').hidden = false;
    // Announce the win and put the keyboard on it.
    $('#win h2').focus({ preventScroll: true });
  }
  function hideWin() {
    $('#win').hidden = true;
  }
  function showFail(text: string) {
    $('#fail-text').textContent = text;
    $('#fail').hidden = false;
  }
  function hideFail() {
    $('#fail').hidden = true;
  }

  const triggerValue = (t: AutoTrigger) => ('on' in t ? `on:${t.on}` : 'off' in t ? `off:${t.off}` : `count:${t.count}:${t.times}`);
  function triggerOf(value: string): AutoTrigger {
    const [kind, a, b] = value.split(':');
    return kind === 'on' ? { on: Number(a) } : kind === 'off' ? { off: Number(a) } : { count: Number(a), times: Number(b) };
  }
  const triggerOptions =
    SIGNAL_NAMES.map((n, i) => `<option value="on:${i}">${n} is on</option>`).join('') +
    SIGNAL_NAMES.map((n, i) => `<option value="off:${i}">${n} is off</option>`).join('') +
    SIGNAL_NAMES.map((n, i) => AUTO_TIMES.map((t) => `<option value="count:${i}:${t}">${n} has been set off ${t} times</option>`).join('')).join('');
  const signalOptions = SIGNAL_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  let shownRules: AutoRule[] = [];
  /** In a puzzle or a played level the rules can be read but not changed. */
  let rulesFrozen = false;

  /** The rules as sentences made of drop-down lists: WHEN … THEN wait … THEN …. */
  function renderRules(rules: AutoRule[]) {
    shownRules = rules;
    const list = $('#rule-list');
    // Put the keyboard back where it was after the list is redrawn.
    const active = document.activeElement instanceof HTMLElement && list.contains(document.activeElement) ? document.activeElement : null;
    const where = active ? `[data-rule="${active.closest<HTMLElement>('[data-rule]')?.dataset.rule}"] [data-field="${active.dataset.field}"]` : null;
    list.innerHTML = rules.length
      ? rules
          .map(
            (r, i) => `<li data-rule="${i}">
              <b>When</b> <select data-field="when" aria-label="Rule ${i + 1}: when">${triggerOptions}</select>
              <select data-field="join" aria-label="Rule ${i + 1}: and or or"><option value="">and nothing else</option><option value="and">and</option><option value="or">or</option></select>
              <select data-field="also" aria-label="Rule ${i + 1}: second condition" ${r.join ? '' : 'hidden'}>${triggerOptions}</select>
              <b>then wait</b> <select data-field="wait" aria-label="Rule ${i + 1}: wait">${AUTO_WAITS.map((w) => `<option value="${w}">${w === 0 ? 'no time' : `${w} second${w === 1 ? '' : 's'}`}</option>`).join('')}</select>
              <b>then</b> <select data-field="then" aria-label="Rule ${i + 1}: action"><option value="on">turn on</option><option value="off">turn off</option><option value="toggle">flip</option><option value="reverse">turn round the motors on</option></select>
              <select data-field="signal" aria-label="Rule ${i + 1}: signal">${signalOptions}</select>
              <button type="button" class="btn sq small" data-rule-remove="${i}" aria-label="Remove rule ${i + 1}" title="Remove this rule">${icon('trash', 16)}</button>
            </li>`,
          )
          .join('')
      : '<li class="note">No rules yet. A rule reads like: When A is on, then wait 2 seconds, then turn on B.</li>';
    rules.forEach((r, i) => {
      const row = list.querySelector<HTMLElement>(`[data-rule="${i}"]`)!;
      const set = (field: string, value: string) => (row.querySelector<HTMLSelectElement>(`[data-field="${field}"]`)!.value = value);
      set('when', triggerValue(r.when));
      set('join', r.join ?? '');
      set('also', triggerValue(r.also ?? { on: 0 }));
      set('wait', String(r.wait));
      set('then', r.then);
      set('signal', String(r.signal));
      // A level's own rules are shown but cannot be changed.
      if (r.locked || rulesFrozen) row.querySelectorAll<HTMLSelectElement | HTMLButtonElement>('select, button').forEach((el) => (el.disabled = true));
    });
    $<HTMLButtonElement>('#rule-add').disabled = rules.length >= MAX_RULES;
    if (where) list.querySelector<HTMLElement>(where)?.focus();
  }

  /** The player's own machines: a picture to add each by, a name that can be changed, and a way to delete it. */
  function renderMachines() {
    const all = act.machines();
    const list = $('#bp-mine');
    list.innerHTML = all.length
      ? all
          .map((_m, i) => `<div class="bp mine"><button type="button" class="bp-add" data-blueprint="my:${i}" title="Add this machine to the page"><canvas width="132" height="84" aria-hidden="true"></canvas></button><input type="text" maxlength="30" data-machine-name="${i}" aria-label="Machine name" /><button type="button" class="btn sq small" data-machine-remove="${i}" aria-label="Delete this machine" title="Delete this machine">${icon('trash', 16)}</button></div>`)
          .join('')
      : '<p class="note">None yet.</p>';
    all.forEach((m, i) => {
      list.querySelector<HTMLInputElement>(`[data-machine-name="${i}"]`)!.value = m.name;
      list.querySelector<HTMLElement>(`[data-blueprint="my:${i}"]`)!.setAttribute('aria-label', `Add ${m.name}`);
      drawThumb(list.querySelectorAll('canvas')[i]!, m.build);
    });
    $('#bp-ready').querySelectorAll('canvas').forEach((c, i) => drawThumb(c, BLUEPRINTS[i]!.build()));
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
    deletePart: act.deletePart,
    saveMachine: act.saveMachine,
    scenes: () => {
      renderSaved();
      renderMachines();
      dialog.dataset.only = '';
      $('#scenes-title').textContent = 'Scenes';
      dialog.showModal();
    },
    machines: () => {
      renderMachines();
      dialog.dataset.only = 'machines';
      $('#scenes-title').textContent = 'Machines';
      dialog.showModal();
    },
    marbleRestore: act.marbleRestore,
    marbleFresh: act.marbleFresh,
    levelTargetSelected: () => act.levelTarget(true),
    levelTargetMine: () => act.levelTarget(false),
    levelNoArea: () => act.setLevel({ area: null }),
    closeScenes: () => closeDialog(),
    export: act.exportScene,
    import: () => fileInput.click(),
    hint: act.hint,
    hintMore: act.hintMore,
    hintClose: () => hideHint(),
    replay: act.replay,
    winClose: () => hideWin(),
    failClose: () => hideFail(),
    failReset: act.reset,
    explain: act.toggleExplain,
    passTurn: act.passTurn,
    rules: () => {
      renderRules(shownRules);
      rulesDialog.showModal();
    },
    closeRules: () => {
      rulesDialog.close();
      canvas.focus({ preventScroll: true });
    },
    addRule: act.addRule,
    labAgain: () => act.setExperiment($<HTMLSelectElement>('#lab-pick').value),
    follow: act.follow,
    rewindNow: () => act.scrub(null),
    coachSkip: act.coachSkip,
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
    else if (d.motor) act.setPart({ motor: d.motor as 'off' | 'cw' | 'ccw' });
    else if (d.speed) act.setPart({ speed: Number(d.speed) });
    else if (d.stiff) act.setPart({ stiffness: Number(d.stiff) });
    else if (d.wait !== undefined) act.setPart({ wait: d.wait === '' ? null : Number(d.wait) });
    else if (d.slide) act.setPart({ slide: d.slide as 'off' | 'push' | 'piston' });
    else if (d.slidespeed) act.setPart({ slideSpeed: Number(d.slidespeed) });
    else if (d.kick) act.setRole({ kick: Number(d.kick) });
    else if (d.power !== undefined) act.setRole({ power: d.power === '' ? null : Number(d.power) });
    else if (d.ruleRemove !== undefined) act.removeRule(Number(d.ruleRemove));
    else if (d.dir) act.setRole({ dir: Number(d.dir) });
    else if (d.signal) act.setRole({ signal: Number(d.signal) });
    else if (d.seconds) act.setRole({ seconds: Number(d.seconds) });
    else if (d.goalRemove !== undefined) act.removeGoal(Number(d.goalRemove));
    else if (d.measure) act.toggleMeasure(d.measure as keyof Measure);
    else if (d.explainLevel) act.setExplainLevel(d.explainLevel as Level);
    else if (d.tourGrade) act.setGrade(d.tourGrade as Grade);
    else if (d.gravity) act.setWorld({ gravity: Number(d.gravity) });
    else if (d.wind) act.setWorld({ wind: Number(d.wind) });
    else if (d.temp) act.setWorld({ temperature: Number(d.temp) });
    else if (d.marbles) act.setMarbles({ count: Number(d.marbles) });
    else if (d.gap) act.setMarbles({ gap: Number(d.gap) });
    else if (d.machineRemove !== undefined) {
      act.removeMachine(Number(d.machineRemove));
      renderMachines();
    } else if (d.blueprint) {
      act.addBlueprint(d.blueprint);
      closeDialog();
    } else if (d.collapse) b.closest('.rail')!.classList.toggle('collapsed');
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
    if (!dialog.open && !rulesDialog.open && b.closest('.rail, .bar')) b.blur();
  });

  $('#rule-list').addEventListener('change', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-rule]');
    const old = row ? shownRules[Number(row.dataset.rule)] : undefined;
    if (!row || !old) return;
    const get = (field: string) => row.querySelector<HTMLSelectElement>(`[data-field="${field}"]`)!.value;
    const join = get('join') as '' | 'and' | 'or';
    act.setRule(Number(row.dataset.rule), {
      id: old.id,
      when: triggerOf(get('when')),
      ...(join ? { join, also: triggerOf(get('also')) } : {}),
      wait: Number(get('wait')),
      then: get('then') as AutoRule['then'],
      signal: Number(get('signal')),
    });
  });
  rulesDialog.addEventListener('close', () => canvas.focus({ preventScroll: true }));
  rulesDialog.addEventListener('click', (e) => {
    if (e.target === rulesDialog) rulesDialog.close();
  });
  $('#bp-mine').addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.machineName !== undefined) act.renameMachine(Number(t.dataset.machineName), t.value);
  });
  // Level Creator fields.
  const levelTitle = $<HTMLInputElement>('#level-title');
  const levelMax = $<HTMLInputElement>('#level-max');
  levelTitle.addEventListener('change', () => act.setLevel({ title: levelTitle.value }));
  levelMax.addEventListener('change', () => act.setLevel({ maxPieces: levelMax.value === '' ? null : Number(levelMax.value) }));
  $<HTMLSelectElement>('#level-chain').addEventListener('change', (e) => act.setChainGoal(Number((e.target as HTMLSelectElement).value)));
  $<HTMLSelectElement>('#level-difficulty').addEventListener('change', (e) => act.setLevel({ difficulty: (e.target as HTMLSelectElement).value as LevelSetup['difficulty'] }));
  $('#creator-only').addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    const checked = (sel: string, key: string) => [...root.querySelectorAll<HTMLInputElement>(sel)].filter((x) => x.checked).map((x) => x.dataset[key]!);
    if (t.dataset.levelPart) act.setLevel({ parts: checked('[data-level-part]', 'levelPart') as ToolId[] });
    else if (t.dataset.levelMaterial) act.setLevel({ materials: checked('[data-level-material]', 'levelMaterial') });
    else if (t.id === 'level-special') act.setLevel({ special: t.checked });
    else if (t.id === 'level-fixed') act.setLevel({ fixed: t.checked });
  });
  $<HTMLSelectElement>('#lab-pick').addEventListener('change', (e) => {
    act.setExperiment((e.target as HTMLSelectElement).value);
    (e.target as HTMLElement).blur();
  });
  const slider = $<HTMLInputElement>('#rewind-slider');
  slider.addEventListener('input', () => act.scrub(Number(slider.value)));
  $<HTMLSelectElement>('#role').addEventListener('change', (e) => {
    act.setRole({ role: ((e.target as HTMLSelectElement).value || null) as Role | null });
    (e.target as HTMLElement).blur();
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

  let tab: 'draw' | 'objects' = 'draw';
  let tabFor: ToolId = 'crayon';
  let lastState: UiState | null = null;
  root.querySelectorAll<HTMLElement>('[data-tool-tab]').forEach((el) =>
    el.addEventListener('click', () => {
      tab = el.dataset.toolTab as 'draw' | 'objects';
      if (lastState) refresh(lastState);
    }),
  );
  // Each object's button shows the object itself, drawn by the same code that draws it on the page.
  root.querySelectorAll<HTMLCanvasElement>('[data-object-icon]').forEach((c) => {
    const what = c.dataset.objectIcon as ObjectId;
    const body = makeObject('icon', what, [0, 0]);
    const g = c.getContext('2d');
    if (!g) return;
    const sh = body.shapes[0]!;
    const hw = sh.type === 'box' ? sh.hw : sh.type === 'circle' ? sh.r : 1;
    const hh = sh.type === 'box' ? sh.hh : hw;
    const reach = Math.hypot(hw, hh);
    const scale = Math.min(c.width / (2 * (body.pose.angle ? reach : hw) + 0.3), c.height / (2 * (body.pose.angle ? reach : hh) + 0.3));
    g.translate(c.width / 2, c.height / 2);
    g.scale(scale, -scale);
    g.rotate(body.pose.angle);
    drawObject(g, body, { now: 0, time: null, on: false, still: true, px: 1.5 / scale });
  });

  const press = (sel: string, on: (el: HTMLElement) => boolean) =>
    root.querySelectorAll<HTMLElement>(sel).forEach((el) => el.setAttribute('aria-pressed', String(on(el))));

  function refresh(s: UiState) {
    root.dataset.complexity = s.complexity;
    root.querySelectorAll<HTMLElement>('[data-tool]').forEach((el) => (el.hidden = !s.tools.includes(el.dataset.tool as ToolId)));
    root.querySelectorAll<HTMLElement>('[data-material]').forEach((el) => (el.hidden = !s.materials.includes(el.dataset.material!)));
    const page = s.page;
    root.querySelectorAll<HTMLElement>('[data-kind]').forEach((el) => (el.hidden = !page.kinds || (s.complexity === 'little' && el.dataset.kind === 'decor')));
    $('#title').textContent = page.title;
    $('#back-label').textContent = page.back.label;
    $<HTMLAnchorElement>('#back').href = page.back.href;
    $('[data-act="scenes"]').hidden = !page.scenes;
    $('[data-act="machines"]').hidden = !page.machines || page.scenes;
    $('#hint-button').hidden = !page.hints;
    $('#creator-only').hidden = page.creator === null;
    if (page.creator) {
      const c = page.creator;
      if (document.activeElement !== levelTitle) levelTitle.value = c.setup.title;
      if (document.activeElement !== levelMax) levelMax.value = c.setup.maxPieces === null ? '' : String(c.setup.maxPieces);
      $('#level-target').textContent = c.target;
      $<HTMLButtonElement>('#level-target-selected').disabled = s.selectionCount !== 1;
      const list = c.goals.map((g, i) => `<li><span>${g}</span><button type="button" class="btn sq small" data-goal-remove="${i}" aria-label="Remove: ${g}" title="Remove this goal">${icon('close', 16)}</button></li>`).join('');
      const ul = $('#goal-list');
      if (ul.dataset.shown !== list) {
        ul.innerHTML = list || '<li class="note">No goals yet. Use the Star and Goal tools on the left.</li>';
        ul.dataset.shown = list;
      }
      $<HTMLSelectElement>('#level-chain').value = String(c.chain);
      $<HTMLSelectElement>('#level-difficulty').value = c.setup.difficulty;
      root.querySelectorAll<HTMLInputElement>('[data-level-part]').forEach((x) => (x.checked = c.setup.parts.includes(x.dataset.levelPart as ToolId)));
      root.querySelectorAll<HTMLInputElement>('[data-level-material]').forEach((x) => (x.checked = c.setup.materials.includes(x.dataset.levelMaterial!)));
      $<HTMLInputElement>('#level-special').checked = c.setup.special;
      $<HTMLInputElement>('#level-fixed').checked = c.setup.fixed;
      $('#level-no-area').hidden = c.setup.area === null;
    }
    const goal = $('#goal');
    goal.hidden = page.goal === null;
    if (goal.textContent !== (page.goal ?? '')) goal.textContent = page.goal ?? '';
    // On a narrow screen the goal is cut short; the full sentence is still there to read.
    goal.title = page.goal ?? '';
    const pieces = $('#pieces');
    pieces.hidden = page.pieces === null;
    const count = page.pieces ? `Pieces: ${page.pieces.used} of ${page.pieces.max}` : '';
    if (pieces.textContent !== count) pieces.textContent = count;
    pieces.classList.toggle('full', !!page.pieces && page.pieces.used >= page.pieces.max);
    const chain = $('#chain');
    chain.hidden = page.chain === null;
    if (page.chain) {
      const c = page.chain;
      const text = c.need ? `Chain: ${Math.min(c.kinds.length, c.need)} of ${c.need}` : `Chain: ${c.kinds.length}`;
      if (chain.textContent !== text) chain.textContent = text;
      chain.title = c.kinds.length ? `So far: ${c.kinds.join('; ')}.` : 'Different kinds of thing that have happened in this run. Nothing yet.';
      chain.classList.toggle('full', c.need > 0 && c.kinds.length >= c.need);
    }
    $('#title').title = page.title;
    const values = $('#values');
    const m = s.shown.material ? getMaterial(s.shown.material) : null;
    values.hidden = s.complexity !== 'master' || !m;
    const fire = $('#fire-note');
    fire.hidden = !m?.ignites;
    if (m?.ignites) fire.textContent = `${m.label} burns. It catches if it gets hotter than ${m.ignites} °F, which only a heater or another fire can do, and water puts it out.`;
    $('#ice-note').hidden = s.shown.material !== 'ice' || !s.materials.includes('ice');
    if (m) values.textContent = `Weight ${m.density} · Grip ${m.friction} · Bounce ${m.restitution}`;
    press('[data-tool]', (el) => el.dataset.tool === s.settings.tool);
    // The toolbar has two pages; whichever holds the tool in hand is the one shown.
    const objects = s.tools.some(isObjectTool);
    if (s.settings.tool !== tabFor) {
      tabFor = s.settings.tool;
      tab = isObjectTool(tabFor) ? 'objects' : 'draw';
    }
    if (!objects) tab = 'draw';
    $('#tool-tabs').hidden = !objects;
    $('#tools-draw').hidden = tab !== 'draw';
    $('#tools-objects').hidden = tab !== 'objects';
    root.querySelectorAll<HTMLElement>('[data-tool-tab]').forEach((el) => el.setAttribute('aria-selected', String(el.dataset.toolTab === tab)));
    lastState = s;
    press('[data-kind]', (el) => el.dataset.kind === s.shown.kind);
    press('[data-material]', (el) => el.dataset.material === s.shown.material);
    press('[data-color]', (el) => (el.dataset.color || null) === s.shown.color);
    const placing = isObjectTool(s.settings.tool) && s.selectionCount === 0 && s.part === null;
    const fixedRole = !!s.shown.role && !DRAWN_ROLES.includes(s.shown.role);
    $('#special').hidden = !fixedRole && !s.roles.some((r) => DRAWN_ROLES.includes(r));
    $('#special-title').textContent = fixedRole ? roleInfo(s.shown.role!).label : 'Special';
    $('#skin').hidden = placing;
    $('#object-how').hidden = !placing;
    if (placing) $('#object-how').textContent = HOW[OBJECTS[s.settings.tool as ObjectId].how]!;
    const roleSelect = $<HTMLSelectElement>('#role');
    for (const o of roleSelect.options) o.hidden = o.disabled = o.value !== '' && !s.roles.includes(o.value as Role);
    roleSelect.hidden = fixedRole;
    roleSelect.value = fixedRole ? '' : (s.shown.role ?? '');
    const info = s.shown.role ? roleInfo(s.shown.role) : null;
    $('#role-about').hidden = !info;
    $('#role-about').textContent = info?.about ?? '';
    // A ready-made object is aimed by dragging or turning it; only a drawing has an arrow to set.
    $('#role-dir').hidden = !info?.arrow || placing || s.shown.whole;
    root.querySelectorAll<HTMLElement>('[data-dir]').forEach((el) => (el.hidden = info?.arrow === 2 && Number(el.dataset.dir) % 2 === 1));
    $('#role-signal').hidden = !info?.signal;
    $('#role-seconds').hidden = !info?.seconds;
    $('#role-power').hidden = !info?.power;
    $('#role-kick').hidden = !info?.kick;
    press('[data-kick]', (el) => Number(el.dataset.kick) === s.shown.kick);
    press('[data-power]', (el) => (el.dataset.power === '' ? null : Number(el.dataset.power)) === s.shown.power);
    press('[data-dir]', (el) => Number(el.dataset.dir) === s.shown.dir);
    press('[data-signal]', (el) => Number(el.dataset.signal) === s.shown.signal);
    press('[data-seconds]', (el) => Number(el.dataset.seconds) === s.shown.seconds);
    press('[data-thick]', (el) => Number(el.dataset.thick) === s.settings.thickness);
    press('[data-toggle]', (el) => s.settings[el.dataset.toggle as 'tidy' | 'snap']);
    $<HTMLButtonElement>('[data-act="undo"]').disabled = !s.canUndo;
    $<HTMLButtonElement>('[data-act="redo"]').disabled = !s.canRedo;
    $<HTMLButtonElement>('[data-act="clear"]').disabled = s.userBodies === 0 && !(page.auto && s.rules.some((r) => !r.locked));
    $<HTMLButtonElement>('[data-act="reset"]').disabled = !s.live;
    $('#play').innerHTML = `${icon(s.playing ? 'pause' : 'play', 22)}<span>${s.playing ? 'Pause' : 'Play'}</span>`;
    const mode = $('#mode');
    mode.textContent = s.playing ? 'Running' : s.live ? 'Paused' : 'Building';
    mode.dataset.mode = s.playing ? 'run' : s.live ? 'pause' : 'build';
    $('#tip').hidden = page.goal !== null;
    $('#tip').textContent = s.live ? 'You can keep drawing while it runs' : 'Scroll to zoom · right-drag or hold Space to move the page';
    const selecting = s.selectionCount > 0;
    const part = s.part;
    $('#panel-title').textContent = part ? `Selected: ${PART_NAMES[part.type]}` : selecting ? `Selected (${s.selectionCount})` : isObjectTool(s.settings.tool) ? roleInfo(s.settings.tool).label : 'Next drawing';
    $('#selection-only').hidden = !selecting;
    $('#save-machine').hidden = !page.machines;
    $('#draw-only').hidden = selecting || part !== null || isObjectTool(s.settings.tool);
    $('#marble-only').hidden = page.marbles === null;
    if (page.marbles) {
      const m = page.marbles;
      press('[data-marbles]', (el) => Number(el.dataset.marbles) === m.count);
      press('[data-gap]', (el) => Number(el.dataset.gap) === m.gap);
      $('#marble-restore').hidden = !m.missing;
    }
    // A lesson: its words and formulas for the chosen grades, on the left where the tools usually are.
    const tour = page.tour ?? null;
    $('#tour').hidden = !tour;
    // A lesson is not for wiping clean.
    $('[data-act="clear"]').hidden = !!tour;
    root.querySelector('.stage')!.classList.toggle('touring', !!tour);
    if (tour) {
      const t = tour.lesson.text[tour.grade];
      const key = `${tour.lesson.id}|${tour.grade}`;
      const card = $('#tour');
      if (card.dataset.shown !== key) {
        card.dataset.shown = key;
        card.scrollTop = 0;
        $('#tour-count').textContent = `Lesson ${tour.index + 1} of ${tour.count} · ${tour.lesson.topic}`;
        $('#tour-title').textContent = tour.lesson.title;
        $('#tour-idea').textContent = t.idea;
        $('#tour-watch').textContent = t.watch;
        $('#tour-why').textContent = t.why;
        $('#tour-try').textContent = tour.lesson.try;
        const f = $('#tour-formulas');
        f.hidden = !t.formulas?.length;
        f.setAttribute('aria-label', (t.formulas ?? []).map(plain).join('; '));
        // Written by this program, not typed in by anyone: safe to set as markup.
        f.innerHTML = (t.formulas ?? []).map((m) => `<div><math displaystyle="true">${mathml(m)}</math></div>`).join('');
        const back = $<HTMLAnchorElement>('#tour-back');
        back.href = tour.prev ? `#/tour/${tour.prev}` : '#/tour';
        back.textContent = tour.prev ? '‹ Back' : '‹ Lessons';
        const next = $<HTMLAnchorElement>('#tour-next');
        next.href = tour.next ? `#/tour/${tour.next}` : '#/tour';
        next.textContent = tour.next ? 'Next ›' : 'Finish ✓';
      }
      press('[data-tour-grade]', (el) => el.dataset.tourGrade === tour.grade);
      $('#tour-after').hidden = !tour.ran;
      $('#tour-go').hidden = tour.ran || s.playing;
    }
    $('#lab-only').hidden = page.lab === null;
    if (page.lab) {
      const lab = page.lab;
      $<HTMLSelectElement>('#lab-pick').value = lab.id;
      const tries = $('#lab-tries');
      if (tries.dataset.shown !== lab.id) {
        tries.dataset.shown = lab.id;
        $('#lab-question').textContent = lab.question;
        tries.innerHTML = lab.tries.map(() => '<li></li>').join('');
        tries.querySelectorAll('li').forEach((li, i) => (li.textContent = lab.tries[i]!));
        $<HTMLDetailsElement>('#lab-why').open = false;
        $('#lab-why p').textContent = lab.why;
      }
    }
    $('#science').hidden = s.complexity === 'little';
    $('#auto-only').hidden = !page.auto && s.rules.length === 0;
    $('#rules-count').textContent = s.rules.length ? `Rules (${s.rules.length})` : 'Rules';
    $('#rule-add').hidden = !page.auto;
    if (JSON.stringify(s.rules) !== JSON.stringify(shownRules) || rulesFrozen !== !page.auto) {
      shownRules = s.rules;
      rulesFrozen = !page.auto;
      if (rulesDialog.open) renderRules(s.rules);
    }
    $('#world-only').hidden = !page.world;
    press('[data-measure]', (el) => s.measure[el.dataset.measure as keyof Measure]);
    $('#turn').hidden = !s.turn;
    if (s.turn) {
      $('#turn-name').textContent = `${s.turn.name}’s turn`;
      $('#turn-colour').style.background = $('#turn-colour').style.borderColor = s.turn.colour;
    }
    $('#explain').hidden = !s.explain.on;
    root.querySelector('.stage')!.classList.toggle('explaining', s.explain.on);
    $('#explain-button').setAttribute('aria-pressed', String(s.explain.on));
    press('[data-explain-level]', (el) => el.dataset.explainLevel === s.explain.level);
    press('[data-gravity]', (el) => Number(el.dataset.gravity) === s.world.gravity);
    press('[data-wind]', (el) => Number(el.dataset.wind) === s.world.wind);
    press('[data-temp]', (el) => Number(el.dataset.temp) === s.world.temperature);
    const tracking = s.measure.trace || s.measure.graph;
    $('#follow-note').hidden = !tracking;
    $('#follow-note').textContent = s.following ? `Following ${s.following} (it has a dashed ring).` : 'Nothing to follow yet: draw something that moves.';
    $('#follow').hidden = !tracking;
    $<HTMLButtonElement>('#follow').disabled = s.selectionCount !== 1;
    $('#graph').hidden = !s.measure.graph || (s.complexity === 'little' && !page.tour);
    const rewind = $('#rewind');
    rewind.hidden = s.rewind === null;
    if (s.rewind) {
      slider.max = String(s.rewind.frames - 1);
      if (document.activeElement !== slider || Number(slider.value) !== s.rewind.at) slider.value = String(s.rewind.at);
      $('#rewind-time').textContent = `${s.rewind.time.toFixed(1)} s`;
      $<HTMLButtonElement>('#rewind-now').disabled = !s.rewind.back;
    }
    $('#part-only').hidden = part === null;
    $('#look').hidden = part !== null;
    if (part) {
      const turning = part.type === 'pin' || part.type === 'motor';
      $('#part-motor').hidden = !turning;
      $('#part-speed').hidden = part.type !== 'motor';
      $('#part-spring').hidden = part.type !== 'spring';
      $('#part-slide').hidden = part.type !== 'slider';
      $('#part-slide-speed').hidden = part.slide === 'off';
      $('#part-pulley').hidden = part.type !== 'pulley';
      $('#part-wait').hidden = !(part.type === 'motor' || (part.type === 'slider' && part.slide !== 'off')) || s.roles.length === 0;
      press('[data-slide]', (el) => el.dataset.slide === part.slide);
      press('[data-slidespeed]', (el) => Number(el.dataset.slidespeed) === part.slideSpeed);
      press('[data-wait]', (el) => (el.dataset.wait === '' ? null : Number(el.dataset.wait)) === part.wait);
      press('[data-motor]', (el) => el.dataset.motor === (part.type !== 'motor' ? 'off' : part.cw ? 'cw' : 'ccw'));
      press('[data-speed]', (el) => Number(el.dataset.speed) === part.speed);
      press('[data-stiff]', (el) => Number(el.dataset.stiff) === part.stiffness);
    }
    $('#empty').hidden = s.userBodies > 0 || s.live || page.puzzle || page.marbles !== null;
    $('#storage-note').textContent = s.storageAvailable
      ? 'Your page is kept automatically in this browser. Clearing browser data removes it, so save important scenes to a file too.'
      : 'This browser is blocking storage, so nothing can be kept here. Use “Save to a file” instead.';
    $<HTMLButtonElement>('#save-form button').disabled = !s.storageAvailable;
  }

  /** The first-steps guide: what to try next, and a ring round the control it is about. */
  function showCoach(c: { text: string; step: number; of: number; target: string | null }) {
    root.querySelectorAll('.coached').forEach((el) => el.classList.remove('coached'));
    $('#coach-text').textContent = c.text;
    $('#coach-steps').textContent = `Step ${c.step} of ${c.of}`;
    $('#coach').hidden = false;
    if (c.target) root.querySelector(c.target)?.classList.add('coached');
  }
  function hideCoach() {
    root.querySelectorAll('.coached').forEach((el) => el.classList.remove('coached'));
    $('#coach').hidden = true;
  }

  const anyDialogOpen = () => dialog.open || rulesDialog.open;
  const closeDialogs = () => {
    if (dialog.open) dialog.close();
    if (rulesDialog.open) rulesDialog.close();
  };
  /** One line of an explanation: a coloured dot, the words, and any formulas set as mathematics. */
  function explainLine(l: Line): HTMLLIElement {
    const li = document.createElement('li');
    const colour = l.kind && l.kind in FORCE_COLOUR ? FORCE_COLOUR[l.kind as keyof typeof FORCE_COLOUR] : null;
    const dot = document.createElement('i');
    dot.className = 'swatch';
    if (colour) dot.style.background = dot.style.borderColor = colour;
    else dot.style.visibility = 'hidden';
    li.append(dot);
    const words = document.createElement('span');
    words.textContent = l.text;
    li.append(words);
    if (l.math?.length) {
      // The formulas are made by this program from numbers, never from anything typed in, so they are safe to set as markup.
      const box = document.createElement('div');
      box.className = 'formula';
      box.setAttribute('role', 'math');
      box.setAttribute('aria-label', l.formula ?? '');
      box.innerHTML = l.math.map((m) => `<div><math displaystyle="true">${m}</math></div>`).join('');
      li.append(box);
    }
    return li;
  }

  /** Fill the explanation card: an explanation and what has just happened, or a sentence saying why there is none yet. */
  let explained = '';
  function showExplanation(e: Explanation | string, moments: Line[] = [], scene: Line[] = []) {
    const key = JSON.stringify([e, moments, scene]);
    if (key === explained) return;
    explained = key;
    const lines = $('#explain-lines');
    $('#explain-moments-title').hidden = moments.length === 0;
    $('#explain-moments').replaceChildren(...moments.map(explainLine));
    $('#explain-scene-title').hidden = scene.length === 0;
    $('#explain-scene').replaceChildren(...scene.map(explainLine));
    if (typeof e === 'string') {
      $('#explain-name').textContent = 'Explain';
      $('#explain-headline').textContent = '';
      lines.replaceChildren();
      $('#explain-note').textContent = e;
      return;
    }
    $('#explain-name').textContent = e.name.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
    $('#explain-headline').textContent = e.headline;
    $('#explain-note').textContent = '';
    lines.replaceChildren(...e.lines.map(explainLine));
  }

  return { showExplanation, showCoach, hideCoach, anyDialogOpen, closeDialogs, canvas, refresh, toast, graph: $<HTMLCanvasElement>('#graph canvas'), graphSpeed: $('#graph-speed'), graphHeight: $('#graph-height'), clock: $('#clock'), dialog, screen: $('#screen'), showHint, hideHint, showWin, hideWin, showFail, hideFail };
}
