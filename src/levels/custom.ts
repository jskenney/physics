import { DRAW_TOOLS, PART_TOOLS, ROLE_INFO, type ToolId } from '../core/settings';
import { allMaterials } from '../materials/registry';
import { MINE, type GoalDef, type SceneDoc } from '../scene/schema';
import type { LevelDef } from './kit';

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** What the author of a level decides besides what is on the page. Kept in the scene's own rules, so a level is one file. */
export interface LevelSetup {
  title: string;
  /** The object that must reach the goals, or null for "anything the player builds". */
  target: string | null;
  /** Part tools the player may use. Drawing tools are always there. */
  parts: ToolId[];
  materials: string[];
  /** The player may use the Special behaviours. */
  special: boolean;
  /** The player may draw fixed pieces. */
  fixed: boolean;
  maxPieces: number | null;
  area: { minX: number; minY: number; maxX: number; maxY: number } | null;
  difficulty: Difficulty;
}

export const defaultSetup = (): LevelSetup => ({ title: 'My level', target: null, parts: [...PART_TOOLS], materials: ['wood', 'stone', 'rubber'], special: false, fixed: false, maxPieces: null, area: null, difficulty: 'Medium' });

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Read a level's setup from its scene, tolerating anything missing or wrong (a hand-edited file, say). */
export function readSetup(doc: SceneDoc): LevelSetup {
  const d = defaultSetup();
  const r = doc.rules as Partial<Record<keyof LevelSetup, unknown>>;
  const known = new Set(allMaterials().map((m) => m.id));
  const a = r.area as LevelSetup['area'];
  const materials = Array.isArray(r.materials) ? r.materials.filter((m): m is string => typeof m === 'string' && known.has(m)) : d.materials;
  return {
    title: typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 40) : d.title,
    target: typeof r.target === 'string' && doc.bodies.some((b) => b.id === r.target) ? r.target : null,
    parts: Array.isArray(r.parts) ? PART_TOOLS.filter((t) => (r.parts as unknown[]).includes(t)) : d.parts,
    materials: materials.length ? materials : ['wood'],
    special: r.special === true,
    fixed: r.fixed === true,
    maxPieces: isNum(r.maxPieces) && r.maxPieces >= 1 ? Math.min(99, Math.round(r.maxPieces)) : null,
    area: a && isNum(a.minX) && isNum(a.minY) && isNum(a.maxX) && isNum(a.maxY) && a.maxX > a.minX && a.maxY > a.minY ? { minX: a.minX, minY: a.minY, maxX: a.maxX, maxY: a.maxY } : null,
    difficulty: DIFFICULTIES.includes(r.difficulty as Difficulty) ? (r.difficulty as Difficulty) : d.difficulty,
  };
}

export function writeSetup(doc: SceneDoc, change: Partial<LevelSetup>): SceneDoc {
  const next = { ...readSetup(doc), ...change };
  // Every goal about a place follows the chosen object.
  const goals = doc.goals.map((g) => (g.type === 'events' ? g : { ...g, body: next.target ?? MINE }));
  return { ...doc, goals, rules: { ...next } };
}

/**
 * Keep a scene's goals pointing at things that exist: if the object a goal is
 * about has been erased, the goal becomes about anything the player builds.
 * Returns the same document when nothing needs mending.
 */
export function mendGoals(doc: SceneDoc): SceneDoc {
  if (doc.goals.length === 0) return doc;
  const ids = new Set(doc.bodies.map((b) => b.id));
  if (doc.goals.every((g) => g.body === MINE || ids.has(g.body))) return doc;
  const rules = { ...doc.rules };
  if (typeof rules.target === 'string' && !ids.has(rules.target)) delete rules.target;
  return { ...doc, rules, goals: doc.goals.map((g) => (g.body === MINE || ids.has(g.body) ? g : { ...g, body: MINE })) };
}

const nextGoalId = (doc: SceneDoc): string => {
  let n = doc.goals.length + 1;
  while (doc.goals.some((g) => g.id === `goal${n}`)) n++;
  return `goal${n}`;
};

/** A place the chosen object must come to rest in. */
export function addZone(doc: SceneDoc, a: [number, number], b: [number, number]): SceneDoc {
  const goal: GoalDef = { id: nextGoalId(doc), type: 'stay', body: readSetup(doc).target ?? MINE, zone: { shape: 'box', minX: Math.min(a[0], b[0]), minY: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxY: Math.max(a[1], b[1]) }, seconds: 1.5, maxSpeed: 0.4 };
  return { ...doc, goals: [...doc.goals, goal] };
}

/** A star the chosen object must touch. */
export function addStar(doc: SceneDoc, at: [number, number]): SceneDoc {
  return { ...doc, goals: [...doc.goals, { id: nextGoalId(doc), type: 'reach', body: readSetup(doc).target ?? MINE, zone: { shape: 'circle', x: at[0], y: at[1], r: 0.45 } }] };
}

/** How many different kinds of thing must happen, or 0 for none. */
export function setChain(doc: SceneDoc, count: number): SceneDoc {
  const rest = doc.goals.filter((g) => g.type !== 'events');
  return { ...doc, goals: count > 0 ? [...rest, { id: 'chain', type: 'events', body: MINE, count, zone: { shape: 'circle', x: 0, y: 0, r: 0 } }] : rest };
}

export function describeGoals(doc: SceneDoc): string {
  const setup = readSetup(doc);
  const stars = doc.goals.filter((g) => g.type === 'reach').length;
  const zones = doc.goals.filter((g) => g.type === 'stay').length;
  const chain = doc.goals.find((g) => g.type === 'events')?.count ?? 0;
  const who = setup.target ? 'the marked object' : 'something you build';
  const where = [stars ? (stars === 1 ? 'touch the star' : `touch all ${stars} stars`) : '', zones ? (zones === 1 ? 'come to rest in the marked place' : `come to rest in each of the ${zones} marked places`) : ''].filter(Boolean).join(' and ');
  const parts = [where ? `Make ${who} ${where}` : '', chain ? `${where ? 'with' : 'Make'} at least ${chain} different kind${chain === 1 ? '' : 's'} of thing ${where ? 'happening' : 'happen'}` : ''].filter(Boolean);
  return parts.length ? `${parts.join(', ')}.` : 'This level has no goal yet.';
}

/** The authored page as a level to play: everything on it becomes scenery. */
export function levelFromDoc(doc: SceneDoc): LevelDef {
  const setup = readSetup(doc);
  return {
    id: 'custom',
    world: 0,
    number: 0,
    title: setup.title,
    goal: describeGoals(doc),
    scene: () => ({ ...doc, rules: {}, bodies: doc.bodies.map((b) => ({ ...b, locked: true })), joints: doc.joints.map((j) => ({ ...j, locked: true })) }),
    rules: {
      tools: [...DRAW_TOOLS, ...setup.parts],
      materials: setup.materials,
      ...(setup.maxPieces ? { maxPieces: setup.maxPieces } : {}),
      ...(setup.area ? { area: setup.area } : {}),
      ...(setup.special ? { roles: ROLE_INFO.map((r) => r.id).filter((r) => r !== 'hazard') } : {}),
      ...(setup.fixed ? { fixed: true } : {}),
    },
    hint: '',
    solutions: [],
  };
}
