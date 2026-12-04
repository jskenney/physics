import type { LevelDef } from '../levels/kit';
import { ACHIEVEMENTS, isUnlocked, nextUp, type Complexity, type Prefs, type Progress } from '../save/progress';

export type Route = { name: 'menu' | 'map' | 'sandbox' | 'notebook' | 'settings' } | { name: 'level'; id: string };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'level' && parts[1]) return { name: 'level', id: parts[1] };
  if (parts[0] === 'map' || parts[0] === 'sandbox' || parts[0] === 'notebook' || parts[0] === 'settings') return { name: parts[0] };
  return { name: 'menu' };
}

export interface ScreenData {
  progress: Progress;
  prefs: Prefs;
  levels: LevelDef[];
  storageAvailable: boolean;
}

export interface ScreenActions {
  setSound(on: boolean): void;
  setComplexity(c: Complexity): void;
  eraseProgress(): void;
}

const WORLDS = [
  { n: 1, name: 'Doodle Meadows', about: 'Drawing, gravity and ramps.' },
  { n: 2, name: 'Tinker Town', about: 'Wheels, pins, glue, motors and ropes.' },
];

const COMPLEXITY: { id: Complexity; label: string; about: string }[] = [
  { id: 'little', label: 'Little Inventor', about: 'Just the crayon, balls, wheels, pins, select and eraser, with bigger buttons. Shapes are always tidied.' },
  { id: 'explorer', label: 'Explorer', about: 'Every drawing tool, material and helper.' },
  { id: 'master', label: 'Master Inventor', about: 'Everything, plus the numbers behind each material and a step counter.' },
];

/** The full-page screens that sit in front of the workshop: menu, map, notebook and settings. */
export function buildScreens(el: HTMLElement, data: () => ScreenData, act: ScreenActions) {
  let current: Route['name'] | null = null;
  let confirmErase = false;

  const head = (title: string, back = '#/', backLabel = 'Menu') => `<div class="screen-head"><a class="btn" href="${back}">‹ ${backLabel}</a><h2>${title}</h2></div>`;

  function menu(d: ScreenData): string {
    const order = d.levels.map((l) => l.id);
    const started = Object.keys(d.progress.levels).length > 0;
    const next = nextUp(order, d.progress);
    const nextLevel = d.levels.find((l) => l.id === next);
    const resume = started && nextLevel ? `<a class="btn primary big" href="#/level/${nextLevel.id}" data-menu="continue">Continue<small>Puzzle ${nextLevel.number}: ${nextLevel.title}</small></a>` : '';
    return `
      <div class="menu">
        <h1 class="logo">Physics Workshop</h1>
        <p class="tagline">Draw it. Press Play. See what really happens.</p>
        <nav class="menu-list" aria-label="Main menu">
          ${resume}
          <a class="btn big ${resume ? '' : 'primary'}" href="#/map" data-menu="adventure">Adventure<small>${Object.keys(d.progress.levels).length} of ${d.levels.length} puzzles solved</small></a>
          <a class="btn big" href="#/sandbox" data-menu="sandbox">Sandbox<small>A blank page to build anything</small></a>
          <a class="btn big" href="#/notebook" data-menu="notebook">Inventor’s Notebook<small>${Object.keys(d.progress.achievements).length} of ${ACHIEVEMENTS.length} achievements</small></a>
          <a class="btn big" href="#/settings" data-menu="settings">Settings<small>Sound and how much is on screen</small></a>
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
    return `${head('Settings')}
      <h3>Sound</h3>
      <div class="row"><button type="button" class="btn" data-sound aria-pressed="${d.prefs.sound}">${d.prefs.sound ? 'Sound is on' : 'Sound is off'}</button></div>
      <h3>How much is on screen</h3>
      <div class="choices" role="radiogroup" aria-label="Complexity">
        ${COMPLEXITY.map((c) => `<button type="button" class="choice" role="radio" data-complexity="${c.id}" aria-checked="${d.prefs.complexity === c.id}"><b>${c.label}</b><span>${c.about}</span></button>`).join('')}
      </div>
      <p class="note">You can change this whenever you like. It never locks any puzzle.</p>
      <h3>Progress</h3>
      <div class="row"><button type="button" class="btn" data-erase>${confirmErase ? 'Really erase? Click again to confirm' : 'Erase puzzle progress'}</button></div>
      <p class="note">Progress is kept in this browser only. Erasing removes solved puzzles and achievements, not your saved sandbox scenes.</p>`;
  }

  function render() {
    if (!current) return;
    const d = data();
    const body = current === 'map' ? map(d) : current === 'notebook' ? notebook(d) : current === 'settings' ? settings(d) : menu(d);
    el.innerHTML = `<div class="sheet ${current}">${body}</div>`;
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.sound !== undefined) act.setSound(!data().prefs.sound);
    else if (b.dataset.complexity) act.setComplexity(b.dataset.complexity as Complexity);
    else if (b.dataset.erase !== undefined) {
      if (confirmErase) act.eraseProgress();
      confirmErase = !confirmErase;
    } else return;
    if (b.dataset.erase === undefined) confirmErase = false;
    render();
  });

  return {
    show(route: Route) {
      if (route.name === 'level' || route.name === 'sandbox') return;
      current = route.name;
      confirmErase = false;
      el.hidden = false;
      render();
      el.scrollTop = 0;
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
