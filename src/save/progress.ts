import { THEMES, type ThemeId } from '../render/theme';

export type Complexity = 'little' | 'explorer' | 'master';

export interface LevelRecord {
  /** How many times it has been solved. */
  solved: number;
  /** Fewest drawings used in a solve. */
  bestPieces: number;
  /** Shortest simulated time from Play to the goal, in seconds. */
  bestTime: number;
}

export interface Progress {
  levels: Record<string, LevelRecord>;
  /** Levels solved at least once without opening a hint. */
  unaided: string[];
  /** Achievement id -> when it was earned (ms since epoch). */
  achievements: Record<string, number>;
  /** Total objects ever drawn. */
  drawn: number;
  /** Total parts (wheels, pins, glue, motors, springs, ropes) ever attached. */
  parts: number;
  /** Inventor Workshop challenges finished. */
  inventions: string[];
  /** Most marbles ever brought home in one Marble Run. */
  marbles: number;
}

export interface Prefs {
  sound: boolean;
  complexity: Complexity;
  theme: ThemeId;
  /** Stronger outlines and darker text. */
  contrast: boolean;
  /** Larger buttons everywhere. */
  bigButtons: boolean;
  /** Still pictures instead of small animations; null follows the device's own setting. */
  reduceMotion: boolean | null;
  /** Quiet background music. */
  music: boolean;
  /** Read goals, hints and explanations aloud, where the browser can. */
  narration: boolean;
  /** Larger writing everywhere. */
  bigText: boolean;
  /** Show the first-steps guide. It turns itself off when it has been followed to the end. */
  guide: boolean;
  /** Which range of school grades the Physics Tour is written for. */
  grade: 'k3' | 'g48' | 'g912';
}

export const emptyProgress = (): Progress => ({ levels: {}, unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: [], marbles: 0 });
export const defaultPrefs = (): Prefs => ({ sound: true, complexity: 'explorer', theme: 'sketchbook', contrast: false, bigButtons: false, reduceMotion: null, music: false, narration: false, bigText: false, guide: true, grade: 'g48' });

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

/** Read saved progress, keeping whatever is sound and dropping whatever is not. */
export function parseProgress(json: string | null): Progress {
  const p = emptyProgress();
  if (!json) return p;
  try {
    const raw = JSON.parse(json) as Partial<Progress> | null;
    if (!raw || typeof raw !== 'object') return p;
    for (const [id, r] of Object.entries(raw.levels ?? {})) {
      if (r && typeof r === 'object' && num(r.solved, 0) >= 1) p.levels[id] = { solved: Math.floor(num(r.solved, 1)), bestPieces: Math.floor(num(r.bestPieces, 99)), bestTime: num(r.bestTime, 999) };
    }
    if (Array.isArray(raw.unaided)) p.unaided = [...new Set(raw.unaided.filter((x): x is string => typeof x === 'string' && x in p.levels))];
    for (const [id, t] of Object.entries(raw.achievements ?? {})) if (typeof t === 'number') p.achievements[id] = t;
    p.drawn = Math.floor(num(raw.drawn, 0));
    p.parts = Math.floor(num(raw.parts, 0));
    if (Array.isArray(raw.inventions)) p.inventions = [...new Set(raw.inventions.filter((x): x is string => typeof x === 'string'))];
    p.marbles = Math.floor(num(raw.marbles, 0));
  } catch {
    /* unreadable: start fresh */
  }
  return p;
}

export function parsePrefs(json: string | null): Prefs {
  const p = defaultPrefs();
  try {
    const raw = JSON.parse(json ?? 'null') as Partial<Prefs> | null;
    if (raw && typeof raw === 'object') {
      if (typeof raw.sound === 'boolean') p.sound = raw.sound;
      if (raw.complexity === 'little' || raw.complexity === 'explorer' || raw.complexity === 'master') p.complexity = raw.complexity;
      if (THEMES.some((t) => t.id === raw.theme)) p.theme = raw.theme!;
      if (typeof raw.contrast === 'boolean') p.contrast = raw.contrast;
      if (typeof raw.bigButtons === 'boolean') p.bigButtons = raw.bigButtons;
      if (typeof raw.reduceMotion === 'boolean') p.reduceMotion = raw.reduceMotion;
      for (const key of ['music', 'narration', 'bigText', 'guide'] as const) if (typeof raw[key] === 'boolean') p[key] = raw[key];
      if (raw.grade === 'k3' || raw.grade === 'g48' || raw.grade === 'g912') p.grade = raw.grade;
    }
  } catch {
    /* defaults */
  }
  return p;
}

export interface Solve {
  pieces: number;
  time: number;
  /** True if a hint was opened during this visit to the level. */
  hinted: boolean;
}

/** Record a solve. Returns new progress; the old one is not changed. */
export function recordSolve(p: Progress, levelId: string, s: Solve): Progress {
  const old = p.levels[levelId];
  const rec: LevelRecord = { solved: (old?.solved ?? 0) + 1, bestPieces: Math.min(old?.bestPieces ?? Infinity, s.pieces), bestTime: Math.min(old?.bestTime ?? Infinity, s.time) };
  return { ...p, levels: { ...p.levels, [levelId]: rec }, unaided: s.hinted || p.unaided.includes(levelId) ? p.unaided : [...p.unaided, levelId] };
}

/** The first level is always open; finishing a level opens the next two. */
export function isUnlocked(order: string[], p: Progress, levelId: string): boolean {
  const i = order.indexOf(levelId);
  if (i < 0) return false;
  return i === 0 || !!p.levels[levelId] || !!p.levels[order[i - 1]!] || (i >= 2 && !!p.levels[order[i - 2]!]);
}

/** The first open level not yet solved, or null when everything is done. */
export function nextUp(order: string[], p: Progress): string | null {
  return order.find((id) => !p.levels[id] && isUnlocked(order, p, id)) ?? null;
}

export interface Achievement {
  id: string;
  title: string;
  /** How to earn it, in plain words. Every one is something the game can measure. */
  how: string;
  earned(p: Progress, order: string[]): boolean;
}

/** Every level of one world (by id prefix) is solved. */
const allOf = (p: Progress, order: string[], world: string) => {
  const ids = order.filter((id) => id.startsWith(world));
  return ids.length > 0 && ids.every((id) => p.levels[id]);
};
const solvedCount = (p: Progress, order: string[]) => order.filter((id) => p.levels[id]).length;

/** How many challenges each stand-alone set has, by the first part of their ids. */
export const CHALLENGES = { 'inv-': 3, 'eng-': 4, 'res-': 3, 'chain-': 3, 'lab-': 14 } as const;
/** How many Inventor Workshop challenges there are. */
export const INVENTIONS = CHALLENGES['inv-'];
const finished = (p: Progress, prefix: keyof typeof CHALLENGES) => p.inventions.filter((id) => id.startsWith(prefix)).length >= CHALLENGES[prefix];

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-mark', title: 'First Mark', how: 'Solve your first puzzle.', earned: (p, o) => solvedCount(p, o) >= 1 },
  { id: 'halfway', title: 'Getting the Hang of It', how: 'Solve five puzzles.', earned: (p, o) => solvedCount(p, o) >= 5 },
  { id: 'meadow-master', title: 'Meadow Master', how: 'Solve every puzzle in Doodle Meadows.', earned: (p, o) => allOf(p, o, 'w1-') },
  { id: 'town-tinkerer', title: 'Town Tinkerer', how: 'Solve every puzzle in Tinker Town.', earned: (p, o) => allOf(p, o, 'w2-') },
  { id: 'valley-builder', title: 'Valley Builder', how: 'Solve every puzzle in Bridgewood Valley.', earned: (p, o) => allOf(p, o, 'w3-') },
  { id: 'factory-foreman', title: 'Factory Foreman', how: 'Solve every puzzle in the Contraption Factory.', earned: (p, o) => allOf(p, o, 'w4-') },
  { id: 'island-hopper', title: 'Island Hopper', how: 'Solve every puzzle in the Splashwater Islands.', earned: (p, o) => allOf(p, o, 'w5-') },
  { id: 'sky-captain', title: 'Sky Captain', how: 'Solve every puzzle in the Skybound Kingdom.', earned: (p, o) => allOf(p, o, 'w6-') },
  { id: 'star-sailor', title: 'Star Sailor', how: 'Solve every puzzle in the Cosmic Sketchbook.', earned: (p, o) => allOf(p, o, 'w7-') },
  { id: 'grand-inventor', title: 'Grand Inventor', how: 'Solve every puzzle in the Grand Inventor’s Laboratory.', earned: (p, o) => allOf(p, o, 'w8-') },
  { id: 'inventor', title: 'Inventor', how: 'Finish every Inventor Workshop challenge.', earned: (p) => finished(p, 'inv-') },
  { id: 'chief-engineer', title: 'Chief Engineer', how: 'Finish every Engineering Challenge.', earned: (p) => finished(p, 'eng-') },
  { id: 'animal-rescuer', title: 'Animal Rescuer', how: 'Finish every Rescue Mission.', earned: (p) => finished(p, 'res-') },
  { id: 'chain-master', title: 'One Thing Leads to Another', how: 'Finish every Chain Reaction Workshop challenge.', earned: (p) => finished(p, 'chain-') },
  { id: 'curious-mind', title: 'Curious Mind', how: 'Run every Science Lab experiment.', earned: (p) => finished(p, 'lab-') },
  { id: 'marble-maestro', title: 'Marble Maestro', how: 'Bring five marbles home in one Marble Run.', earned: (p) => p.marbles >= 5 },
  { id: 'engineer', title: 'Engineer', how: 'Attach twenty-five parts.', earned: (p) => p.parts >= 25 },
  { id: 'less-is-more', title: 'Less Is More', how: 'Solve a puzzle with a single drawing.', earned: (p) => Object.values(p.levels).some((r) => r.bestPieces === 1) },
  { id: 'my-own-way', title: 'My Own Way', how: 'Solve three puzzles without opening a hint.', earned: (p) => p.unaided.length >= 3 },
  { id: 'quick-thinker', title: 'Quick Thinker', how: 'Reach a goal less than three seconds after pressing Play.', earned: (p) => Object.values(p.levels).some((r) => r.bestTime < 3) },
  { id: 'tinkerer', title: 'Tinkerer', how: 'Draw fifty things.', earned: (p) => p.drawn >= 50 },
];

/** Grant anything newly earned. Returns the new progress and the newly earned achievements. */
export function award(p: Progress, order: string[], now: number): { progress: Progress; fresh: Achievement[] } {
  const fresh = ACHIEVEMENTS.filter((a) => !(a.id in p.achievements) && a.earned(p, order));
  if (fresh.length === 0) return { progress: p, fresh };
  const achievements = { ...p.achievements };
  for (const a of fresh) achievements[a.id] = now;
  return { progress: { ...p, achievements }, fresh };
}
