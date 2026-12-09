import { describe, expect, it } from 'vitest';
import { addPlayer, currentPlayer, freshTurns, listPlayers, MAX_PLAYERS, nextTurn, removePlayer, renamePlayer, startTurns, tidyName, turnTally } from '../src/save/players';
import { FIRST_PLAYER, Storage } from '../src/save/storage';

/** A stand-in for the browser's storage. */
function memory(): globalThis.Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('players', () => {
  it('there is always a first player, whose things are where they always were', () => {
    const back = memory();
    back.setItem('physics-workshop:v1:progress', 'old');
    const s = new Storage(back);
    expect(s.player).toBe(FIRST_PLAYER);
    expect(listPlayers(s).map((p) => [p.id, p.name])).toEqual([[FIRST_PLAYER, 'Player 1']]);
    expect(currentPlayer(s).name).toBe('Player 1');
    // What was saved before there were players is the first player's.
    expect(s.get('progress')).toBe('old');
  });

  it('players are added with tidy names and colours of their own, up to a limit, and never two of the same name', () => {
    const s = new Storage(memory());
    const ada = addPlayer(s, '  Ada   Lovelace ')!;
    expect(ada.name).toBe('Ada Lovelace');
    expect(ada.id).toMatch(/^p\d+$/);
    expect(ada.colour).not.toBe(listPlayers(s)[0]!.colour);
    expect(addPlayer(s, 'ada lovelace')).toBeNull();
    expect(addPlayer(s, '   ')).toBeNull();
    expect(tidyName('x'.repeat(50))).toHaveLength(20);
    for (let i = 0; i < 20; i++) addPlayer(s, `Player ${i + 5}`);
    expect(listPlayers(s)).toHaveLength(MAX_PLAYERS);
    expect(new Set(listPlayers(s).map((p) => p.id)).size).toBe(MAX_PLAYERS);
  });

  it('each player has their own things: what one saves the other does not see', () => {
    const back = memory();
    const first = new Storage(back);
    first.set('progress', 'first');
    first.set('prefs', '{"grade":"k3"}');
    const ben = addPlayer(first, 'Ben')!;
    expect(first.choosePlayer(ben.id)).toBe(true);
    // The choice takes effect when the page starts again.
    expect(first.player).toBe(FIRST_PLAYER);
    const second = new Storage(back);
    expect(second.player).toBe(ben.id);
    expect(currentPlayer(second).name).toBe('Ben');
    expect(second.get('progress')).toBeNull();
    expect(second.list()).toEqual([]);
    expect(second.loadAuto()).toBeNull();
    second.set('progress', 'bens');
    // Back to the first player: untouched.
    second.choosePlayer(FIRST_PLAYER);
    const again = new Storage(back);
    expect(again.get('progress')).toBe('first');
    expect(again.get('prefs')).toBe('{"grade":"k3"}');
    // Both are on the list whoever is playing.
    expect(listPlayers(again).map((p) => p.name)).toEqual(['Player 1', 'Ben']);
  });

  it('a player can be renamed; removing one removes all they saved, but never the first player or whoever is playing', () => {
    const back = memory();
    const s = new Storage(back);
    const ben = addPlayer(s, 'Ben')!;
    const cy = addPlayer(s, 'Cy')!;
    expect(renamePlayer(s, ben.id, 'Benjamin')).toBe(true);
    expect(renamePlayer(s, ben.id, 'cy')).toBe(false);
    expect(renamePlayer(s, FIRST_PLAYER, 'Ada')).toBe(true);
    expect(listPlayers(s).map((p) => p.name)).toEqual(['Ada', 'Benjamin', 'Cy']);
    // Cy plays and saves something.
    s.choosePlayer(cy.id);
    const asCy = new Storage(back);
    asCy.set('progress', 'cys');
    expect(removePlayer(asCy, cy.id)).toBe(false);
    expect(removePlayer(asCy, FIRST_PLAYER)).toBe(false);
    asCy.choosePlayer(FIRST_PLAYER);
    const asAda = new Storage(back);
    expect(removePlayer(asAda, cy.id)).toBe(true);
    expect(listPlayers(asAda).map((p) => p.name)).toEqual(['Ada', 'Benjamin']);
    expect([...Array(back.length).keys()].map((i) => back.key(i)).filter((k) => k!.includes(`:p:${cy.id}:`))).toEqual([]);
    // Someone new who is given the same place does not inherit anything.
    const dee = addPlayer(asAda, 'Dee')!;
    asAda.choosePlayer(dee.id);
    expect(new Storage(back).get('progress')).toBeNull();
    // If the chosen player has gone, the first player plays.
    back.setItem('physics-workshop:v1:player', 'p99');
    expect(currentPlayer(new Storage(back)).name).toBe('Ada');
    // A list that cannot be read starts again.
    back.setItem('physics-workshop:v1:players', 'not json');
    expect(listPlayers(new Storage(back)).map((p) => p.name)).toEqual(['Player 1']);
  });
});

describe('taking turns', () => {
  const two = [{ name: 'Ada', colour: '#111' }, { name: 'Ben', colour: '#222' }];
  it('needs two to four players', () => {
    expect(startTurns([two[0]!])).toBeNull();
    expect(startTurns([...two, ...two, two[0]!])).toBeNull();
    expect(startTurns(two)).toEqual({ players: two, at: 0, placed: [0, 0] });
  });
  it('passes on after each piece, counts who placed what, goes round again, and starts afresh on a new page', () => {
    let t = startTurns([...two, { name: 'Cy', colour: '#333' }])!;
    t = nextTurn(t, true);
    expect(t.at).toBe(1);
    t = nextTurn(t, false);
    expect(t.at).toBe(2);
    t = nextTurn(t, true);
    expect(t.at).toBe(0);
    t = nextTurn(t, true);
    expect(t.placed).toEqual([2, 0, 1]);
    expect(turnTally(t)).toBe('Ada 2, Ben 0, Cy 1');
    expect(freshTurns(t)).toEqual({ players: t.players, at: 0, placed: [0, 0, 0] });
  });
});
