import type { BodyKind, BodyProps, Role } from '../scene/schema';

export type ToolId = 'crayon' | 'line' | 'rect' | 'circle' | 'polygon' | 'select' | 'eraser' | 'wheel' | 'pin' | 'weld' | 'motor' | 'spring' | 'rope' | 'gear' | 'pulley' | 'slider' | 'star' | 'zone' | 'area' | ObjectId;

/** Ready-made objects, each with its own tool: choose one and click the page to put it there. */
export type ObjectId = 'fan' | 'thruster' | 'launcher' | 'tap' | 'oneway' | 'trampoline' | 'conveyor' | 'trapdoor' | 'hazard' | 'sensor' | 'switch' | 'timer' | 'magnet' | 'electromagnet' | 'heater' | 'planet';
export const OBJECT_TOOLS: ObjectId[] = ['fan', 'thruster', 'launcher', 'tap', 'oneway', 'trampoline', 'conveyor', 'trapdoor', 'hazard', 'sensor', 'switch', 'timer', 'magnet', 'electromagnet', 'heater', 'planet'];
export const isObjectTool = (t: string): t is ObjectId => (OBJECT_TOOLS as string[]).includes(t);

export const DRAW_TOOLS: ToolId[] = ['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser'];
export const PART_TOOLS: ToolId[] = ['wheel', 'pin', 'weld', 'motor', 'spring', 'rope', 'gear', 'pulley', 'slider'];
/** Tools for the author of a level: a star to touch, a place to rest in, and the space the player may build in. */
export const LEVEL_TOOLS: ToolId[] = ['star', 'zone', 'area'];

/** What the next drawn object will be, and which drawing aids are on. */
export interface Settings {
  tool: ToolId;
  kind: BodyKind;
  material: string;
  /** Colour override, or null to use the material's own colour. */
  color: string | null;
  thickness: number;
  tidy: boolean;
  snap: boolean;
  /** A special behaviour for the next drawing, and its options. */
  role: Role | null;
  signal: number;
  dir: number;
  seconds: number;
  /** For a fan, thruster or magnet: the signal it works on, or null to work all the time. */
  power: number | null;
  /** For a launcher: how fast it sends things off (m/s). */
  kick: number;
}

export interface RoleInfo {
  id: Role;
  label: string;
  about: string;
  /** Which options it has: an arrow (4 ways or 2), a signal, a time. */
  arrow?: 4 | 2;
  signal?: boolean;
  seconds?: boolean;
  /** It can be told to work only while a signal is on. */
  power?: boolean;
  /** It has a strength to choose. */
  kick?: boolean;
}

export const ROLE_INFO: RoleInfo[] = [
  { id: 'trampoline', label: 'Trampoline', about: 'Very bouncy.' },
  { id: 'conveyor', label: 'Conveyor belt', about: 'Its surface carries things along the arrow.', arrow: 2 },
  { id: 'oneway', label: 'One-way gate', about: 'Things moving along the arrow pass through. Anything else is stopped.', arrow: 4 },
  { id: 'launcher', label: 'Launcher', about: 'Kicks whatever touches it along the arrow.', arrow: 4, kick: true },
  { id: 'switch', label: 'Switch', about: 'Turns its signal on when a moving thing touches it.', signal: true },
  { id: 'sensor', label: 'Sensor', about: 'Not solid. Turns its signal on when a moving thing passes through.', signal: true },
  { id: 'timer', label: 'Timer', about: 'Turns its signal on a set time after Play.', signal: true, seconds: true },
  { id: 'trapdoor', label: 'Trapdoor', about: 'Held still until its signal comes on, then let go.', signal: true },
  { id: 'fan', label: 'Fan', about: 'Blows whatever is in front of it along the arrow. Light things go furthest. It blows through walls.', arrow: 4, power: true },
  { id: 'thruster', label: 'Thruster', about: 'Pushes itself along the arrow, and whatever it is joined to. Make it a moving object.', arrow: 4, power: true },
  { id: 'magnet', label: 'Magnet', about: 'Pulls steel towards it. Nothing else feels it.', power: true },
  { id: 'electromagnet', label: 'Electromagnet', about: 'A magnet with a switch: it pulls steel only while its signal is on, and lets go when the signal goes off.', signal: true },
  { id: 'gear', label: 'Gear', about: 'A round wheel with teeth. Gears that touch, each on its own pin, turn each other. The Gear tool makes one.' },
  { id: 'water', label: 'Still water', about: 'A calm pool: it fills the box around the drawing and stays there. Light materials float in it, heavy ones sink. Loose water that reaches it joins it.' },
  { id: 'liquid', label: 'Loose water', about: 'When you press Play the drawing turns into drops of water that pour, slosh and find their own level. Things float in it or sink.' },
  { id: 'fire', label: 'Fire', about: 'Flames that fill the drawing and never burn down. Not solid. They set light to what burns nearby, further downwind, and melt ice. Water puts them out for good.' },
  { id: 'smoke', label: 'Smoke', about: 'A cloud the shape of the drawing. Not solid: things pass straight through, but it is hard to see what is inside. Wind and fans blow it along.' },
  { id: 'fog', label: 'Fog', about: 'A thick white mist the shape of the drawing. Not solid: things pass straight through, hidden while they are inside. Wind and fans blow it along.' },
  { id: 'tap', label: 'Tap', about: 'Pours loose water along its arrow.', arrow: 4, power: true },
  { id: 'planet', label: 'Planet', about: 'Pulls everything towards its middle, harder the closer it is. A bigger one pulls further. Best on a page with gravity set to None.' },
  { id: 'heater', label: 'Heater', about: 'Warms what is near it. Ice close by melts much faster, even on a freezing page.', power: true },
  { id: 'hazard', label: 'Hazard', about: 'The attempt fails if the thing that must reach the goal touches it.' },
];
export const roleInfo = (id: Role): RoleInfo => ROLE_INFO.find((r) => r.id === id)!;
export const SIGNAL_NAMES = ['A', 'B', 'C', 'D'] as const;
export const SIGNAL_COLORS = ['#d2553f', '#3f7fc0', '#4f9a4a', '#b58a12'] as const;
export const TIMER_SECONDS = [1, 2, 3, 5] as const;
/** How hard a launcher can be set to kick (m/s). The last is what a launcher does unless told otherwise. */
export const KICKS = [3, 6, 11] as const;
export const HARD_KICK = 11;

/** The special-behaviour properties a body gets for a role and its options; only the options that role uses. */
export function roleProps(role: Role | null, o: { signal: number; dir: number; seconds: number; power?: number | null; kick?: number }): Pick<BodyProps, 'role' | 'signal' | 'dir' | 'seconds' | 'kick'> {
  if (!role) return {};
  const info = roleInfo(role);
  return {
    role,
    ...(info.signal ? { signal: o.signal } : info.power && o.power != null ? { signal: o.power } : {}),
    ...(info.arrow ? { dir: info.arrow === 2 ? (o.dir === 2 ? 2 : 0) : o.dir } : {}),
    ...(info.seconds ? { seconds: o.seconds } : {}),
    ...(info.kick && o.kick !== undefined && o.kick !== HARD_KICK ? { kick: o.kick } : {}),
  };
}

/** A body's properties with its special behaviour replaced (or removed). */
export function withRole(props: BodyProps | undefined, role: Role | null, o: { signal: number; dir: number; seconds: number; power?: number | null; kick?: number }): BodyProps | undefined {
  const { role: _r, signal: _s, dir: _d, seconds: _t, kick: _k, ...rest } = props ?? {};
  const next = { ...rest, ...roleProps(role, o) };
  return Object.keys(next).length ? next : undefined;
}

export const THICKNESSES = [0.1, 0.16, 0.26] as const;
export const GRID = 0.25;

export const CRAYON_COLORS = ['#d2553f', '#e79a3c', '#e3c43d', '#5fa55a', '#4a8fc7', '#8b68b8', '#4b4540'] as const;

export function defaultSettings(): Settings {
  return { tool: 'crayon', kind: 'dynamic', material: 'wood', color: null, thickness: THICKNESSES[1], tidy: true, snap: false, role: null, signal: 0, dir: 0, seconds: 2, power: null, kick: HARD_KICK };
}

/** How fast a driven slider moves (m/s). */
export const SLIDER_SPEEDS = [1, 2, 4] as const;
