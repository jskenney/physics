import { CHAINS } from './chains';
import type { LevelDef } from './kit';
import { ENGINEERING, RESCUE } from './missions';
import { PROMPTS } from './prompts';

/** A list of stand-alone challenges with its own page on the menu. All of them are open from the start. */
export interface ChallengeSet {
  /** Also the first part of the address: #/<id> and #/<id>/<challenge>. */
  id: 'inventor' | 'engineering' | 'rescue' | 'chain';
  name: string;
  /** What one of them is called: "Challenge 2", "Mission 2". */
  noun: string;
  about: string;
  /** Whether the ready-made machines are offered. */
  machines: boolean;
  levels: LevelDef[];
}

export const SETS: ChallengeSet[] = [
  {
    id: 'inventor',
    name: 'Inventor Workshop',
    noun: 'Challenge',
    about: 'Every tool, every material and the ready-made machines. There is no single right answer to any of these.',
    machines: true,
    levels: PROMPTS,
  },
  {
    id: 'engineering',
    name: 'Engineering Challenges',
    noun: 'Challenge',
    about: 'Build to a specification with only a few pieces. A drawing counts as one piece, and so does each pin, spring or other part.',
    machines: false,
    levels: ENGINEERING,
  },
  {
    id: 'rescue',
    name: 'Rescue Missions',
    noun: 'Mission',
    about: 'An animal needs to get somewhere safe. Bring it there gently: a hard bump means starting again.',
    machines: false,
    levels: RESCUE,
  },
  {
    id: 'chain',
    name: 'Chain Reaction Workshop',
    noun: 'Challenge',
    about: 'Set one thing off and let it set off the next. Switches, sensors, timers, trapdoors, launchers, conveyors, trampolines, one-way gates, fans, thrusters, magnets and water are in the Special list, and here you may draw fixed pieces too.',
    machines: true,
    levels: CHAINS,
  },
];

export const setOf = (id: string): ChallengeSet | undefined => SETS.find((s) => s.id === id);
/** How many of a set's challenges are in a list of finished ones. */
export const doneIn = (set: ChallengeSet, finished: string[]): number => set.levels.filter((l) => finished.includes(l.id)).length;
