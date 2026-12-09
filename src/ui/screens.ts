import type { LevelDef } from '../levels/kit';
import { doneIn, SETS, setOf, type ChallengeSet } from '../levels/sets';
import { BLUEPRINTS } from '../levels/blueprints';
import { EXPERIMENTS } from '../levels/lab';
import { THEMES } from '../render/theme';
import { MAX_PLAYERS, type Player, type Turns } from '../save/players';
import { GRADES, LESSONS, tourRecord } from '../levels/tour';
import { ACHIEVEMENTS, isUnlocked, nextUp, type Complexity, type Prefs, type Progress } from '../save/progress';

export type Route =
  | { name: 'menu' | 'map' | 'sandbox' | 'marbles' | 'lab' | 'creator' | 'creator-test' | 'notebook' | 'settings' | 'tour' | 'players' }
  | { name: 'lesson'; id: string }
  | { name: 'set'; set: ChallengeSet['id'] }
  | { name: 'level'; id: string }
  | { name: 'prompt'; set: ChallengeSet['id']; id: string };
type ScreenName = 'menu' | 'map' | 'notebook' | 'settings' | 'tour' | 'players' | ChallengeSet['id'];

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'level' && parts[1]) return { name: 'level', id: parts[1] };
  const set = setOf(parts[0] ?? '');
  if (set) return parts[1] ? { name: 'prompt', set: set.id, id: parts[1] } : { name: 'set', set: set.id };
  if (parts[0] === 'players') return { name: 'players' };
  if (parts[0] === 'tour') return parts[1] ? { name: 'lesson', id: parts[1] } : { name: 'tour' };
  if (parts[0] === 'creator') return { name: parts[1] === 'test' ? 'creator-test' : 'creator' };
  if (parts[0] === 'map' || parts[0] === 'sandbox' || parts[0] === 'marbles' || parts[0] === 'lab' || parts[0] === 'notebook' || parts[0] === 'settings') return { name: parts[0] };
  return { name: 'menu' };
}

export interface ScreenData {
  progress: Progress;
  prefs: Prefs;
  levels: LevelDef[];
  storageAvailable: boolean;
  /** Whether the device itself asks for less motion. */
  systemReducedMotion: boolean;
  /** Whether this browser can read aloud. */
  canSpeak: boolean;
  /** Everyone who plays on this browser, who is playing now, and who is taking turns (if anyone). */
  players: Player[];
  player: Player;
  turns: Turns | null;
}

export interface ScreenActions {
  setSound(on: boolean): void;
  setComplexity(c: Complexity): void;
  setPrefs(change: Partial<Prefs>): void;
  /** Open the sandbox with a ready-made machine on the page. */
  openTemplate(id: string): void;
  eraseProgress(): void;
  /** Players. Each says whether it worked, so that the screen can say why not. */
  addPlayer(name: string): boolean;
  renamePlayer(id: string, name: string): boolean;
  removePlayer(id: string): boolean;
  /** Carry on as another player: the page starts again with their things. */
  switchPlayer(id: string): void;
  /** Start taking turns with these players (by id), or stop (null). */
  setTurns(ids: string[] | null): boolean;
}

const WORLDS = [
  { n: 1, name: 'Doodle Meadows', about: 'Drawing, gravity and ramps.' },
  { n: 2, name: 'Tinker Town', about: 'Wheels, pins, glue, motors and ropes.' },
  { n: 3, name: 'Bridgewood Valley', about: 'Bridges, hanging ropes and weights that lift.' },
  { n: 4, name: 'Contraption Factory', about: 'Conveyor belts, gears, lifts, and one thing setting off the next.' },
  { n: 5, name: 'Splashwater Islands', about: 'What floats, what sinks, and how to cross water.' },
  { n: 6, name: 'Skybound Kingdom', about: 'Islands in the sky: wind, thrust and keeping things steady.' },
  { n: 7, name: 'Cosmic Sketchbook', about: 'The Moon, a giant planet, and empty space where nothing falls.' },
  { n: 8, name: 'Grand Inventor’s Laboratory', about: 'The machines are built. You write the rules that say when each one goes.' },
];

const COMPLEXITY: { id: Complexity; label: string; about: string }[] = [
  { id: 'little', label: 'Little Inventor', about: 'Just the crayon, balls, wheels, pins, select and eraser, with bigger buttons. Shapes are always tidied.' },
  { id: 'explorer', label: 'Explorer', about: 'Every drawing tool, material and helper.' },
  { id: 'master', label: 'Master Inventor', about: 'Everything, plus the numbers behind each material and a step counter.' },
];

/** The full-page screens that sit in front of the workshop: menu, map, notebook and settings. */
export function buildScreens(el: HTMLElement, data: () => ScreenData, act: ScreenActions) {
  let current: ScreenName | null = null;
  /** Players screen: what the last action came to, and which player Remove has been pressed on once. */
  let notice = '';
  let removing: string | null = null;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let confirmErase = false;

  const head = (title: string, back = '#/', backLabel = 'Menu') => `<div class="screen-head"><a class="btn" href="${back}">‹ ${backLabel}</a><h2 tabindex="-1">${title}</h2></div>`;

  function menu(d: ScreenData): string {
    const order = d.levels.map((l) => l.id);
    const started = Object.keys(d.progress.levels).length > 0;
    const next = nextUp(order, d.progress);
    const nextLevel = d.levels.find((l) => l.id === next);
    const toured = d.progress.inventions.filter((id) => id.startsWith('tour-')).length;
    const resume = started && nextLevel ? `<a class="btn primary big" href="#/level/${nextLevel.id}" data-menu="continue">Continue<small>Puzzle ${nextLevel.number}: ${nextLevel.title}</small></a>` : '';
    return `
      <div class="menu">
        <h1 class="logo" tabindex="-1">Physics Workshop</h1>
        <p class="tagline">Draw it. Press Play. See what really happens.</p>
        <nav class="menu-list" aria-label="Main menu">
          ${resume}
          <a class="btn big ${resume ? '' : 'primary'}" href="#/map" data-menu="adventure">Adventure<small>${Object.keys(d.progress.levels).length} of ${d.levels.length} puzzles solved</small></a>
          <a class="btn big" href="#/sandbox" data-menu="sandbox">Sandbox<small>A blank page to build anything</small></a>
          <a class="btn big" href="#/marbles" data-menu="marbles">Marble Run Studio<small>Draw tracks and send marbles home</small></a>
          ${SETS.map((s) => `<a class="btn big" href="#/${s.id}" data-menu="${s.id}">${s.name}<small>${doneIn(s, d.progress.inventions)} of ${s.levels.length} ${s.noun.toLowerCase()}s done</small></a>`).join('')}
          <a class="btn big" href="#/lab" data-menu="lab">Science Lab<small>${d.progress.inventions.filter((id) => id.startsWith('lab-')).length} of ${EXPERIMENTS.length} experiments run</small></a>
          <a class="btn big" href="#/creator" data-menu="creator">Level Creator<small>Make a puzzle of your own and play it</small></a>
          <a class="btn big" href="#/notebook" data-menu="notebook">Inventor’s Notebook<small>${Object.keys(d.progress.achievements).length} of ${ACHIEVEMENTS.length} achievements</small></a>
          <a class="btn big" href="#/settings" data-menu="settings">Settings<small>Sound, looks and how much is on screen</small></a>
          <a class="btn big" href="#/players" data-menu="players">Players<small>Playing as ${esc(d.player.name)}${d.turns ? ` · taking turns with ${d.turns.players.length - 1} other${d.turns.players.length === 2 ? '' : 's'}` : ''}</small></a>
          <a class="btn big" href="#/tour" data-menu="tour">Physics Tour<small>${toured === 0 ? 'Guided lessons with demos, for your grade' : `${toured} of ${LESSONS.length} lessons watched`}</small></a>
        </nav>
        ${d.storageAvailable ? '' : '<p class="note">This browser is blocking storage, so progress will not be kept after you close the page.</p>'}
      </div>`;
  }

  function map(d: ScreenData): string {
    const order = d.levels.map((l) => l.id);
    const next = nextUp(order, d.progress);
    const nodes = (world: number) => d.levels
      .filter((l) => l.world === world)
      .map((l) => {
        const rec = d.progress.levels[l.id];
        const open = isUnlocked(order, d.progress, l.id);
        const inner = `<b>${l.number}</b><span class="node-title">${l.title}</span><span class="node-state">${rec ? '★ Solved' : open ? 'Open' : 'Locked'}</span>`;
        return open
          ? `<li><a class="node ${rec ? 'solved' : ''} ${l.id === next ? 'next' : ''}" href="#/level/${l.id}" data-level="${l.id}">${inner}</a></li>`
          : `<li><span class="node locked" data-level="${l.id}" aria-disabled="true" title="Solve an earlier puzzle to open this one">${inner}</span></li>`;
      })
      .join('');
    return `${head('Adventure')}
      <p class="note">Solving a puzzle opens the next two, so you can skip one that has you stuck.</p>
      ${WORLDS.map((w) => `<h3 class="world">World ${w.n}: ${w.name}</h3><p class="note">${w.about}</p><ol class="trail">${nodes(w.n)}</ol>`).join('')}`;
  }

  function challenges(d: ScreenData, set: ChallengeSet): string {
    const nodes = set.levels
      .map((p) => {
        const done = d.progress.inventions.includes(p.id);
        const limit = p.rules.maxPieces ? `<span class="node-state">Up to ${p.rules.maxPieces} pieces</span>` : '';
        return `<li><a class="node ${done ? 'solved' : ''}" href="#/${set.id}/${p.id}" data-prompt="${p.id}"><b>${p.number}</b><span class="node-title">${p.title}</span>${limit}<span class="node-state">${done ? '★ Done' : 'Open'}</span></a></li>`;
      })
      .join('');
    const machines = set.machines
      ? `<h3>Start from a ready-made machine</h3>
      <p class="note">Opens the Sandbox with the machine on the page, ready to take apart and change.</p>
      <div class="row">${BLUEPRINTS.map((b) => `<button type="button" class="btn" data-template="${b.id}">${b.name}</button>`).join('')}</div>`
      : '';
    return `${head(set.name)}
      <p class="note">${set.about}</p>
      <h3>${set.noun}s</h3>
      <ol class="trail flat">${nodes}</ol>
      ${machines}`;
  }

  function notebook(d: ScreenData): string {
    const order = d.levels.map((l) => l.id);
    const badges = ACHIEVEMENTS.map((a) => {
      const when = d.progress.achievements[a.id];
      return `<li class="badge ${when ? 'earned' : ''}" data-achievement="${a.id}"><b>${when ? '★' : '☆'} ${a.title}</b><span>${a.how}</span>${when ? `<small>Earned ${new Date(when).toLocaleDateString()}</small>` : ''}</li>`;
    }).join('');
    const rows = d.levels
      .filter((l) => d.progress.levels[l.id])
      .map((l) => {
        const r = d.progress.levels[l.id]!;
        return `<tr><td>${l.number}. ${l.title}</td><td>${r.bestPieces}</td><td>${r.bestTime.toFixed(1)} s</td><td>${d.progress.unaided.includes(l.id) ? 'yes' : ''}</td></tr>`;
      })
      .join('');
    return `${head('Inventor’s Notebook')}
      <h3>Achievements</h3>
      <ul class="badges">${badges}</ul>
      <h3>Puzzles solved (${order.filter((id) => d.progress.levels[id]).length} of ${order.length})</h3>
      ${rows ? `<table class="records"><thead><tr><th>Puzzle</th><th>Fewest drawings</th><th>Fastest</th><th>Without hints</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="note">Nothing yet. Your best solutions will be written down here.</p>'}
      <p class="note">Things drawn so far: ${d.progress.drawn}</p>`;
  }

  function settings(d: ScreenData): string {
    const still = d.prefs.reduceMotion ?? d.systemReducedMotion;
    const toggle = (key: string, on: boolean, label: string, about: string) =>
      `<button type="button" class="choice" role="switch" data-pref="${key}" aria-checked="${on}"><b>${label}: ${on ? 'on' : 'off'}</b><span>${about}</span></button>`;
    return `${head('Settings')}
      <h3>Sound</h3>
      <div class="row"><button type="button" class="btn" data-sound aria-pressed="${d.prefs.sound}">${d.prefs.sound ? 'Sound is on' : 'Sound is off'}</button></div>
      <div class="choices">
        ${toggle('music', d.prefs.music, 'Music', 'A slow, quiet tune in the background. It has its own switch, separate from the sound effects.')}
        ${d.canSpeak ? toggle('narration', d.prefs.narration, 'Read aloud', 'Goals, hints and explanations are spoken in this device’s own voice. Nothing is sent anywhere.') : '<p class="note">Reading aloud is not offered: this browser has no voice of its own.</p>'}
      </div>
      <h3>Page style</h3>
      <div class="choices" role="radiogroup" aria-label="Page style">
        ${THEMES.map((t) => `<button type="button" class="choice" role="radio" data-theme-choice="${t.id}" aria-checked="${d.prefs.theme === t.id}"><b><i class="paper-chip" style="background:${t.paper}"></i>${t.label}</b><span>${t.about}</span></button>`).join('')}
      </div>
      <h3>Easier to see and use</h3>
      <div class="choices">
        ${toggle('contrast', d.prefs.contrast, 'High contrast', 'Darker text and heavier outlines, on the page and around it.')}
        ${toggle('bigButtons', d.prefs.bigButtons, 'Bigger buttons', 'Larger buttons and tools, easier to press with a finger.')}
        ${toggle('bigText', d.prefs.bigText, 'Bigger writing', 'Larger words on buttons, panels and pages.')}
        ${toggle('reduceMotion', still, 'Less motion', 'No bobbing stars, dust puffs or sliding panels. The physics itself is never changed.')}
      </div>
      <h3>How much is on screen</h3>
      <div class="choices" role="radiogroup" aria-label="Complexity">
        ${COMPLEXITY.map((c) => `<button type="button" class="choice" role="radio" data-complexity="${c.id}" aria-checked="${d.prefs.complexity === c.id}"><b>${c.label}</b><span>${c.about}</span></button>`).join('')}
      </div>
      <p class="note">You can change this whenever you like. It never locks any puzzle.</p>
      <h3>First steps</h3>
      <div class="choices">
        ${toggle('guide', d.prefs.guide, 'First-steps guide', 'Three short tips shown in the first puzzle and in the Sandbox. It turns itself off once you have followed them; turn it on to see them again.')}
      </div>
      <h3>Progress</h3>
      <div class="row"><button type="button" class="btn" data-erase>${confirmErase ? 'Really erase? Click again to confirm' : 'Erase puzzle progress'}</button></div>
      <p class="note">Progress is kept in this browser only. Erasing removes solved puzzles, challenges and achievements, not your saved sandbox scenes.</p>`;
  }

  /** Who plays here, and whether they are taking turns. */
  function players(d: ScreenData): string {
    const turning = new Set((d.turns?.players ?? []).map((p) => p.name));
    return `
      ${head('Players')}
      <p>Each player has their own progress, achievements, saved scenes and settings on this computer. Nothing is shared, and there are no passwords.</p>
      ${notice ? `<p class="note" role="status" id="player-notice">${esc(notice)}</p>` : ''}
      <div class="player-list">
        ${d.players
          .map(
            (p) => `<div class="player-row" data-player="${p.id}">
          <i class="swatch" style="background:${p.colour};border-color:${p.colour}"></i>
          <input type="text" maxlength="20" value="${esc(p.name)}" data-player-name="${p.id}" aria-label="Name of ${esc(p.name)}" />
          <button type="button" class="btn" data-player-rename="${p.id}">Rename</button>
          ${p.id === d.player.id ? '<span class="chip">Playing now</span>' : `<button type="button" class="btn primary" data-player-switch="${p.id}">Play as ${esc(p.name)}</button><button type="button" class="btn" data-player-remove="${p.id}">${removing === p.id ? 'Really remove? Click again' : 'Remove'}</button>`}
        </div>`,
          )
          .join('')}
      </div>
      ${
        d.players.length < MAX_PLAYERS
          ? `<form class="row" id="player-add"><input type="text" id="player-new" maxlength="20" placeholder="New player’s name" aria-label="New player’s name" /><button type="submit" class="btn">Add player</button></form>`
          : `<p class="note">That is as many players as there is room for (${MAX_PLAYERS}).</p>`
      }
      <p class="note">Removing a player removes everything they have saved. The first player cannot be removed.</p>
      <h3>Taking turns</h3>
      <p>Two to four players at one screen can take turns: each adds one piece, then it is the next player’s turn. Whose turn it is shows at the top of the page, with a Pass button. Progress is still saved for whoever is playing now (${esc(d.player.name)}).</p>
      <div class="checks" id="turn-players">
        ${d.players.map((p) => `<label><input type="checkbox" data-turn-player="${p.id}" ${d.turns ? (turning.has(p.name) ? 'checked' : '') : ''} /><i class="swatch" style="background:${p.colour};border-color:${p.colour}"></i> ${esc(p.name)}</label>`).join('')}
      </div>
      <div class="row">
        <button type="button" class="btn primary" data-turns-start>${d.turns ? 'Change who takes turns' : 'Start taking turns'}</button>
        ${d.turns ? '<button type="button" class="btn" data-turns-stop>Stop taking turns</button>' : ''}
      </div>
      ${d.turns ? `<p class="note" id="turn-status">Taking turns now: ${esc(d.turns.players.map((p) => p.name).join(', '))}.</p>` : ''}`;
  }

  /** The Physics Tour: choose a range of grades, then a lesson. */
  function tour(d: ScreenData): string {
    const done = new Set(d.progress.inventions);
    const next = LESSONS.find((l) => !done.has(tourRecord(l.id))) ?? LESSONS[0]!;
    const topics = [...new Set(LESSONS.map((l) => l.topic))];
    return `
      ${head('Physics Tour')}
      <p>Each lesson is a short demonstration. It runs in front of you, with what is happening explained beside it${d.prefs.grade === 'k3' ? '' : ', the formulas, and a graph'}. Choose who it should be written for:</p>
      <div class="choices" role="radiogroup" aria-label="Grade range">
        ${GRADES.map((g) => `<button type="button" class="choice" role="radio" data-grade="${g.id}" aria-checked="${d.prefs.grade === g.id}"><b>${g.label}</b><span>${g.about}</span></button>`).join('')}
      </div>
      <div class="row"><a class="btn primary big" href="#/tour/${next.id}" data-tour-start>${done.has(tourRecord(LESSONS[0]!.id)) ? 'Continue' : 'Start the tour'}<small>Lesson ${LESSONS.indexOf(next) + 1}: ${next.title}</small></a></div>
      ${topics
        .map(
          (t) => `<h3>${t}</h3>
        <div class="tour-list">
          ${LESSONS.filter((l) => l.topic === t)
            .map((l) => `<a class="node ${done.has(tourRecord(l.id)) ? 'solved' : ''}" href="#/tour/${l.id}" data-lesson="${l.id}"><b>${LESSONS.indexOf(l) + 1}</b><span>${l.title}</span>${done.has(tourRecord(l.id)) ? '<i aria-label="watched">✓</i>' : ''}</a>`)
            .join('')}
        </div>`,
        )
        .join('')}`;
  }

  function render() {
    if (!current) return;
    const d = data();
    const set = setOf(current);
    const body = set ? challenges(d, set) : current === 'map' ? map(d) : current === 'notebook' ? notebook(d) : current === 'settings' ? settings(d) : current === 'tour' ? tour(d) : current === 'players' ? players(d) : menu(d);
    // Keep the keyboard where it was when a setting redraws the page.
    const active = document.activeElement instanceof HTMLElement && el.contains(document.activeElement) ? document.activeElement : null;
    const marker = active ? ['data-pref', 'data-theme-choice', 'data-complexity', 'data-sound', 'data-erase', 'data-grade'].map((a) => (active.hasAttribute(a) ? `[${a}="${active.getAttribute(a)}"]` : '')).find(Boolean) : null;
    el.innerHTML = `<div class="sheet ${current}">${body}</div>`;
    if (marker) el.querySelector<HTMLElement>(marker)?.focus();
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.sound !== undefined) act.setSound(!data().prefs.sound);
    else if (b.dataset.complexity) act.setComplexity(b.dataset.complexity as Complexity);
    else if (b.dataset.grade) act.setPrefs({ grade: b.dataset.grade as Prefs['grade'] });
    else if (b.dataset.playerSwitch) return act.switchPlayer(b.dataset.playerSwitch);
    else if (b.dataset.playerRename) {
      const name = el.querySelector<HTMLInputElement>(`[data-player-name="${b.dataset.playerRename}"]`)?.value ?? '';
      notice = act.renamePlayer(b.dataset.playerRename, name) ? 'Renamed.' : 'That name is empty or already taken.';
    } else if (b.dataset.playerRemove) {
      if (removing === b.dataset.playerRemove) {
        notice = act.removePlayer(removing) ? 'Removed.' : 'That player cannot be removed.';
        removing = null;
      } else removing = b.dataset.playerRemove;
    } else if (b.dataset.turnsStart !== undefined) {
      const ids = [...el.querySelectorAll<HTMLInputElement>('[data-turn-player]:checked')].map((c) => c.dataset.turnPlayer!);
      notice = act.setTurns(ids) ? 'Taking turns. The first player’s turn shows at the top of the page.' : 'Tick two, three or four players to take turns.';
    } else if (b.dataset.turnsStop !== undefined) {
      act.setTurns(null);
      notice = 'No longer taking turns.';
    }
    else if (b.dataset.themeChoice) act.setPrefs({ theme: b.dataset.themeChoice as Prefs['theme'] });
    else if (b.dataset.pref) act.setPrefs({ [b.dataset.pref]: b.getAttribute('aria-checked') !== 'true' });
    else if (b.dataset.template) return act.openTemplate(b.dataset.template);
    else if (b.dataset.erase !== undefined) {
      if (confirmErase) act.eraseProgress();
      confirmErase = !confirmErase;
    } else return;
    if (b.dataset.erase === undefined) confirmErase = false;
    if (b.dataset.playerRemove === undefined) removing = null;
    render();
  });

  // Adding a player is a form, so that Enter in the name box does it.
  el.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement;
    if (form.id !== 'player-add') return;
    e.preventDefault();
    const name = form.querySelector<HTMLInputElement>('#player-new')!.value;
    notice = act.addPlayer(name) ? `Added ${name.trim()}.` : 'That name is empty or already taken.';
    removing = null;
    render();
    el.querySelector<HTMLInputElement>('#player-new')?.focus();
  });

  return {
    show(route: Route) {
      if (route.name === 'level' || route.name === 'prompt' || route.name === 'sandbox' || route.name === 'marbles' || route.name === 'lab' || route.name === 'creator' || route.name === 'creator-test' || route.name === 'lesson') return;
      current = route.name === 'set' ? route.set : route.name;
      confirmErase = false;
      notice = '';
      removing = null;
      el.hidden = false;
      render();
      el.scrollTop = 0;
      // Start keyboard and screen-reader users at the top of the new page.
      el.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
    },
    hide() {
      current = null;
      el.hidden = true;
      el.innerHTML = '';
    },
    get open() {
      return current !== null;
    },
  };
}
