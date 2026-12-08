import { describe, expect, it } from 'vitest';
import { sketchOf, WORLD1 } from '../src/levels/world1';
import { WORLD2 } from '../src/levels/world2';
import { WORLD3 } from '../src/levels/world3';
import { SETS } from '../src/levels/sets';
import { ACHIEVEMENTS, award, defaultPrefs, emptyProgress, isUnlocked, nextUp, parsePrefs, parseProgress, recordSolve } from '../src/save/progress';
import { THEMES } from '../src/render/theme';
import { parseRoute } from '../src/ui/screens';

const order = ['a', 'b', 'c', 'd', 'e'];
const solve = (p = emptyProgress(), id = 'a', over = {}) => recordSolve(p, id, { pieces: 2, time: 5, hinted: false, ...over });

describe('unlocking', () => {
  it('opens only the first level to begin with', () => {
    expect(order.map((id) => isUnlocked(order, emptyProgress(), id))).toEqual([true, false, false, false, false]);
    expect(nextUp(order, emptyProgress())).toBe('a');
  });
  it('finishing a level opens the next two, so one can be skipped', () => {
    const p = solve();
    expect(order.map((id) => isUnlocked(order, p, id))).toEqual([true, true, true, false, false]);
    const q = solve(p, 'c');
    expect(order.map((id) => isUnlocked(order, q, id))).toEqual([true, true, true, true, true]);
    expect(nextUp(order, q)).toBe('b');
  });
  it('has nothing next when everything is solved, and unknown levels are never open', () => {
    const all = order.reduce((p, id) => solve(p, id), emptyProgress());
    expect(nextUp(order, all)).toBeNull();
    expect(isUnlocked(order, all, 'zzz')).toBe(false);
  });
});

describe('records', () => {
  it('keeps the best of each measure and counts solves', () => {
    let p = solve(emptyProgress(), 'a', { pieces: 3, time: 8 });
    p = solve(p, 'a', { pieces: 1, time: 9 });
    p = solve(p, 'a', { pieces: 4, time: 2 });
    expect(p.levels.a).toEqual({ solved: 3, bestPieces: 1, bestTime: 2 });
  });
  it('notes a level as unaided only when solved without a hint, and never un-notes it', () => {
    let p = solve(emptyProgress(), 'a', { hinted: true });
    expect(p.unaided).toEqual([]);
    p = solve(p, 'a');
    p = solve(p, 'a', { hinted: true });
    expect(p.unaided).toEqual(['a']);
  });
  it('does not change the progress it was given', () => {
    const p = emptyProgress();
    solve(p);
    expect(p).toEqual(emptyProgress());
  });
});

describe('saved data', () => {
  it('round-trips', () => {
    const p = award(solve(), order, 123).progress;
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
  });
  it('survives junk', () => {
    for (const junk of [null, '', 'not json', '42', '[]', '{"levels":7}', '{"levels":{"a":null,"b":{"solved":"x"}},"unaided":["q",3],"drawn":-4}']) {
      expect(parseProgress(junk)).toEqual(emptyProgress());
    }
    expect(parsePrefs('{"sound":"loud","complexity":"wizard"}')).toEqual(defaultPrefs());
    expect(parsePrefs('{"sound":false,"complexity":"little"}')).toEqual({ ...defaultPrefs(), sound: false, complexity: 'little' });
    expect(parsePrefs('{"theme":"chalk","contrast":true,"bigButtons":true,"reduceMotion":false}')).toEqual({ ...defaultPrefs(), theme: 'chalk', contrast: true, bigButtons: true, reduceMotion: false });
    // Anything unrecognised falls back to the default rather than breaking the page.
    expect(parsePrefs('{"theme":"neon","contrast":"yes","reduceMotion":"sometimes"}')).toEqual(defaultPrefs());
    expect(defaultPrefs().reduceMotion).toBeNull();
    // Later settings: music, reading aloud, bigger writing, the first-steps guide, and the newer page styles.
    expect(defaultPrefs()).toMatchObject({ music: false, narration: false, bigText: false, guide: true });
    expect(parsePrefs('{"music":true,"narration":true,"bigText":true,"guide":false,"theme":"blueprint"}')).toEqual({ ...defaultPrefs(), music: true, narration: true, bigText: true, guide: false, theme: 'blueprint' });
    expect(parsePrefs('{"music":"loud","guide":0}')).toEqual(defaultPrefs());
    for (const t of THEMES) expect(parsePrefs(JSON.stringify({ theme: t.id })).theme).toBe(t.id);
    expect(THEMES.map((t) => t.id)).toEqual(['sketchbook', 'graph', 'chalk', 'blueprint', 'whiteboard', 'watercolour', 'lab']);
    expect(THEMES.filter((t) => t.dark).map((t) => t.id)).toEqual(['chalk', 'blueprint', 'lab']);
  });
});

describe('achievements', () => {
  const ids = (p: ReturnType<typeof emptyProgress>) => award(p, order, 1).fresh.map((a) => a.id);
  it('gives nothing for nothing', () => {
    expect(ids(emptyProgress())).toEqual([]);
  });
  it('are each earned by the thing they describe', () => {
    expect(ids(solve())).toEqual(['first-mark']);
    expect(ids(solve(emptyProgress(), 'a', { pieces: 1 }))).toContain('less-is-more');
    expect(ids(solve(emptyProgress(), 'a', { time: 2.9 }))).toContain('quick-thinker');
    expect(ids(solve(emptyProgress(), 'a', { time: 3 }))).not.toContain('quick-thinker');
    expect(ids({ ...emptyProgress(), drawn: 49 })).toEqual([]);
    expect(ids({ ...emptyProgress(), drawn: 50 })).toEqual(['tinkerer']);
    const three = ['a', 'b', 'c'].reduce((p, id) => solve(p, id), emptyProgress());
    expect(ids(three)).toContain('my-own-way');
    const hinted = ['a', 'b', 'c'].reduce((p, id) => solve(p, id, { hinted: true }), emptyProgress());
    expect(ids(hinted)).not.toContain('my-own-way');
    const all = order.reduce((p, id) => solve(p, id), emptyProgress());
    expect(ids(all)).toContain('halfway');
    // World achievements go by which world a puzzle belongs to.
    const worlds = ['w1-01', 'w1-02', 'w2-01'];
    const one = award(['w1-01', 'w1-02'].reduce((p, id) => solve(p, id), emptyProgress()), worlds, 1).fresh.map((a) => a.id);
    expect(one).toContain('meadow-master');
    expect(one).not.toContain('town-tinkerer');
    expect(award(solve(emptyProgress(), 'w2-01'), worlds, 1).fresh.map((a) => a.id)).toContain('town-tinkerer');
    expect(ids({ ...emptyProgress(), parts: 24 })).toEqual([]);
    expect(ids({ ...emptyProgress(), parts: 25 })).toEqual(['engineer']);
    expect(award(solve(emptyProgress(), 'w3-01'), ['w1-01', 'w3-01'], 1).fresh.map((a) => a.id)).toContain('valley-builder');
    expect(ids({ ...emptyProgress(), inventions: ['inv-01', 'inv-02'] })).toEqual([]);
    expect(ids({ ...emptyProgress(), inventions: ['inv-01', 'inv-02', 'inv-03'] })).toEqual(['inventor']);
    // Each set of challenges has its own achievement; finishing one set never earns another's.
    expect(ids({ ...emptyProgress(), inventions: ['eng-01', 'eng-02', 'eng-03', 'res-01', 'res-02'] })).toEqual([]);
    expect(ids({ ...emptyProgress(), inventions: ['eng-01', 'eng-02', 'eng-03', 'eng-04'] })).toEqual(['chief-engineer']);
    expect(ids({ ...emptyProgress(), inventions: ['res-01', 'res-02', 'res-03'] })).toEqual(['animal-rescuer']);
    expect(ids({ ...emptyProgress(), inventions: ['chain-01', 'chain-02', 'chain-03'] })).toEqual(['chain-master']);
    expect(ids({ ...emptyProgress(), marbles: 3 })).toEqual([]);
    expect(ids({ ...emptyProgress(), marbles: 5 })).toEqual(['marble-maestro']);
  });
  it('are granted once', () => {
    const first = award(solve(), order, 1);
    expect(award(first.progress, order, 2).fresh).toEqual([]);
    expect(first.progress.achievements['first-mark']).toBe(1);
  });
  it('have unique ids and say how to earn them', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(a.how.length).toBeGreaterThan(10);
  });
});

describe('routes and hints', () => {
  it('reads the address', () => {
    expect(parseRoute('')).toEqual({ name: 'menu' });
    expect(parseRoute('#/')).toEqual({ name: 'menu' });
    expect(parseRoute('#/map')).toEqual({ name: 'map' });
    expect(parseRoute('#/level/w1-03')).toEqual({ name: 'level', id: 'w1-03' });
    expect(parseRoute('#/level')).toEqual({ name: 'menu' });
    expect(parseRoute('#/marbles')).toEqual({ name: 'marbles' });
    expect(parseRoute('#/inventor')).toEqual({ name: 'set', set: 'inventor' });
    expect(parseRoute('#/inventor/inv-02')).toEqual({ name: 'prompt', set: 'inventor', id: 'inv-02' });
    expect(parseRoute('#/engineering')).toEqual({ name: 'set', set: 'engineering' });
    expect(parseRoute('#/chain/chain-02')).toEqual({ name: 'prompt', set: 'chain', id: 'chain-02' });
    expect(parseRoute('#/creator')).toEqual({ name: 'creator' });
    expect(parseRoute('#/creator/test')).toEqual({ name: 'creator-test' });
    expect(parseRoute('#/rescue/res-01')).toEqual({ name: 'prompt', set: 'rescue', id: 'res-01' });
    expect(parseRoute('#/whatever')).toEqual({ name: 'menu' });
  });
  it('every level has a hint in words and a sketch of every piece of its worked example', () => {
    for (const level of [...WORLD1, ...WORLD2, ...WORLD3, ...SETS.flatMap((s) => s.levels)]) {
      expect(level.hint.length).toBeGreaterThan(20);
      const build = level.solutions[0]!.build();
      const sketch = sketchOf(build);
      expect(sketch.length).toBeGreaterThanOrEqual(build.bodies.length + build.joints.length);
      expect(sketch.length).toBeGreaterThan(0);
      for (const s of sketch) expect(s.points.length).toBeGreaterThanOrEqual(2);
    }
  });
});
