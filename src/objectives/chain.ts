import type { BodyState, PartEvent } from '../physics/adapter';
import type { BodyDef, SceneDoc } from '../scene/schema';

/** The kinds of thing a chain reaction is made of. Each is measured from the physics, never declared. */
export const HAPPENINGS = {
  topple: 'something toppled over',
  switch: 'a switch was pressed',
  sensor: 'a sensor was tripped',
  timer: 'a timer went off',
  trapdoor: 'a trapdoor opened',
  launch: 'a launcher fired',
  bounce: 'something bounced on a trampoline',
  conveyor: 'something rode a conveyor',
  gate: 'something went through a one-way gate',
  break: 'something broke',
  splash: 'something splashed into water',
  rule: 'an automation rule acted',
  melt: 'some ice melted away',
  burn: 'something caught fire',
  pour: 'water poured',
  douse: 'a fire was put out',
} as const;
export type Happening = keyof typeof HAPPENINGS;

/** How far something must turn from where it stood to count as toppled (radians). */
const TOPPLED = 1;

/** Keeps track of which kinds of thing have happened in a run, in the order they first did. */
export class ChainLog {
  readonly kinds: Happening[] = [];
  /** Things that can topple: loose, not round, not a special part, and not held by any joint. */
  private standing: BodyDef[] = [];

  constructor(doc: SceneDoc) {
    this.setScene(doc);
  }

  setScene(doc: SceneDoc): void {
    const joined = new Set(doc.joints.flatMap((j) => [j.a, j.b]));
    this.standing = doc.bodies.filter((b) => b.kind === 'dynamic' && !b.props?.role && !joined.has(b.id) && b.shapes.some((s) => s.type !== 'circle'));
  }

  reset(): void {
    this.kinds.length = 0;
  }

  /** Returns true if this kind had not happened before in this run. */
  note(kind: Happening): boolean {
    if (this.kinds.includes(kind)) return false;
    this.kinds.push(kind);
    return true;
  }

  /** Call after every simulation step. Returns the kinds that happened for the first time. */
  step(events: PartEvent[], get: (id: string) => BodyState | undefined): Happening[] {
    const fresh: Happening[] = [];
    for (const e of events) if (e.kind !== 'hazard' && e.kind !== 'fire' && this.note(e.kind)) fresh.push(e.kind);
    if (!this.kinds.includes('topple')) {
      for (const b of this.standing) {
        const s = get(b.id);
        if (s && Math.abs(s.angle - b.pose.angle) > TOPPLED) {
          this.note('topple');
          fresh.push('topple');
          break;
        }
      }
    }
    return fresh;
  }
}
