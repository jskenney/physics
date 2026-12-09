import { FIRST_PLAYER, type Storage } from './storage';

/**
 * Players who share this browser. Each has their own progress, achievements, saved scenes,
 * machines, levels in the making and settings; nothing is shared but the list itself. There are
 * no accounts and no passwords: it is a way of not treading on each other's work, not a lock.
 */
export interface Player {
  id: string;
  name: string;
  colour: string;
}

export const MAX_PLAYERS = 8;
export const PLAYER_COLOURS = ['#d2553f', '#3f7fc0', '#4f9a4a', '#b58a12', '#8b68b8', '#e0662c', '#2a8f8f', '#6b6b6b'] as const;
const NAME_LENGTH = 20;

export const tidyName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH);

/** Everyone on the list. There is always at least the first player. */
export function listPlayers(storage: Storage): Player[] {
  let saved: Player[] = [];
  try {
    const raw = JSON.parse(storage.getPlayers() ?? '[]') as unknown;
    if (Array.isArray(raw)) {
      saved = raw
        .filter((p): p is Player => !!p && typeof p.id === 'string' && /^[a-z0-9]{1,12}$/.test(p.id) && typeof p.name === 'string' && typeof p.colour === 'string')
        .map((p) => ({ id: p.id, name: tidyName(p.name) || 'Player', colour: (PLAYER_COLOURS as readonly string[]).includes(p.colour) ? p.colour : PLAYER_COLOURS[0] }));
    }
  } catch {
    /* unreadable: start the list again */
  }
  const seen = new Set<string>();
  saved = saved.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, MAX_PLAYERS);
  if (!saved.some((p) => p.id === FIRST_PLAYER)) saved.unshift({ id: FIRST_PLAYER, name: 'Player 1', colour: PLAYER_COLOURS[0] });
  return saved;
}

/** Whoever is playing now. If the chosen player has been removed, it is the first player. */
export function currentPlayer(storage: Storage): Player {
  const all = listPlayers(storage);
  return all.find((p) => p.id === storage.player) ?? all[0]!;
}

const keep = (storage: Storage, players: Player[]): boolean => storage.setPlayers(JSON.stringify(players));

/** Add a player. Returns them, or null if the name is empty or taken, or the list is full. */
export function addPlayer(storage: Storage, name: string): Player | null {
  const all = listPlayers(storage);
  const clean = tidyName(name);
  if (!clean || all.length >= MAX_PLAYERS || all.some((p) => p.name.toLowerCase() === clean.toLowerCase())) return null;
  let n = all.length;
  let id = `p${n}`;
  while (all.some((p) => p.id === id)) id = `p${++n}`;
  // A name of their own for their things, and the first colour nobody has.
  const colour = PLAYER_COLOURS.find((c) => !all.some((p) => p.colour === c)) ?? PLAYER_COLOURS[all.length % PLAYER_COLOURS.length]!;
  const player = { id, name: clean, colour };
  // Anything left under that name by a player removed earlier is not theirs.
  storage.forgetPlayer(id);
  return keep(storage, [...all, player]) ? player : null;
}

export function renamePlayer(storage: Storage, id: string, name: string): boolean {
  const all = listPlayers(storage);
  const clean = tidyName(name);
  if (!clean || all.some((p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase())) return false;
  return keep(storage, all.map((p) => (p.id === id ? { ...p, name: clean } : p)));
}

/** Remove a player and everything they saved. Not the first player, and not whoever is playing now. */
export function removePlayer(storage: Storage, id: string): boolean {
  if (id === FIRST_PLAYER || id === storage.player) return false;
  const all = listPlayers(storage);
  if (!all.some((p) => p.id === id)) return false;
  storage.forgetPlayer(id);
  return keep(storage, all.filter((p) => p.id !== id));
}

/**
 * Taking turns at one screen. The players named take it in turn to add one piece each; whose
 * turn it is passes on when a piece is placed, or when Pass is pressed. This is about who has
 * the mouse, not about whose progress is saved: that is still the player chosen on this browser.
 */
export interface Turns {
  players: { name: string; colour: string }[];
  at: number;
  /** How many pieces each has placed on the page in hand. */
  placed: number[];
}

export const MIN_TURN_PLAYERS = 2;
export const MAX_TURN_PLAYERS = 4;

export function startTurns(players: { name: string; colour: string }[]): Turns | null {
  if (players.length < MIN_TURN_PLAYERS || players.length > MAX_TURN_PLAYERS) return null;
  return { players, at: 0, placed: players.map(() => 0) };
}

/** After a piece has been placed (or a turn passed): the next player's turn. */
export function nextTurn(t: Turns, placedOne: boolean): Turns {
  return { players: t.players, at: (t.at + 1) % t.players.length, placed: placedOne ? t.placed.map((n, i) => (i === t.at ? n + 1 : n)) : t.placed };
}

/** A fresh page: the same players, nobody has placed anything, and it is the first one's turn again. */
export const freshTurns = (t: Turns): Turns => ({ players: t.players, at: 0, placed: t.players.map(() => 0) });

/** "Ada 2, Ben 1": who placed how many, for the end of a puzzle. */
export const turnTally = (t: Turns): string => t.players.map((p, i) => `${p.name} ${t.placed[i]}`).join(', ');
