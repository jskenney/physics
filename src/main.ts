import { Camera } from './input/camera';
import { InputManager } from './input/input';
import { engineTestScene } from './levels/engine-test';
import { createPlanckWorld } from './physics/planck';
import { Renderer } from './render/renderer';
import { Simulation } from './sim/simulation';
import './style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
const playBtn = document.querySelector<HTMLButtonElement>('#play')!;
const stepBtn = document.querySelector<HTMLButtonElement>('#step')!;
const resetBtn = document.querySelector<HTMLButtonElement>('#reset')!;
const speedSel = document.querySelector<HTMLSelectElement>('#speed')!;
const clock = document.querySelector<HTMLElement>('#clock')!;

const doc = engineTestScene();
const camera = new Camera();
camera.y = 3.2;
camera.zoom = 42;
const renderer = new Renderer(canvas, camera);
const sim = new Simulation(doc, createPlanckWorld);
const input = new InputManager(canvas, camera);

function syncUi() {
  playBtn.textContent = sim.playing ? 'Pause' : 'Play';
  playBtn.setAttribute('aria-pressed', String(sim.playing));
  clock.textContent = `${sim.time.toFixed(1)} s`;
}

function togglePlay() {
  sim.playing = !sim.playing;
  syncUi();
}
function step() {
  sim.playing = false;
  sim.stepOnce();
  syncUi();
}
function reset() {
  sim.reset();
  syncUi();
}

playBtn.addEventListener('click', togglePlay);
stepBtn.addEventListener('click', step);
resetBtn.addEventListener('click', reset);
speedSel.addEventListener('change', () => {
  sim.speed = Number(speedSel.value);
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLButtonElement || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space') {
    // Handled on release, so holding space to pan does not also toggle play.
  } else if (e.code === 'KeyR') reset();
  else if (e.code === 'Period') step();
  else return;
  e.preventDefault();
});

window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement) return;
  if (!input.spacePanned) togglePlay();
});

new ResizeObserver(() => renderer.resize()).observe(canvas);
renderer.resize();

let last = performance.now();
function frame(now: number) {
  sim.advance((now - last) / 1000);
  last = now;
  renderer.draw(doc, (id) => sim.renderPose(id));
  if (sim.playing) clock.textContent = `${sim.time.toFixed(1)} s`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
syncUi();

// Handle for automated browser tests.
(window as unknown as { __workshop: unknown }).__workshop = { camera, sim };
