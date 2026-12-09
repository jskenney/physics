import { bodyBounds } from '../scene/edit';
import type { BodyDef, Role } from '../scene/schema';

/**
 * What each special part looks like. A part keeps the shape it was drawn with (that is what
 * collides), but it is painted in its own colour, not its material's, and has a picture of what it
 * is drawn on it: blades on a fan, a face on a timer, rollers on a conveyor.
 */

/** The colour a part is painted in, unless the player chose one. Parts not listed keep their material's look. */
export const PART_COLOUR: Partial<Record<Role, string>> = {
  fan: '#9aa7b3',
  thruster: '#c06a4f',
  magnet: '#cf4b3c',
  heater: '#8a8f96',
  timer: '#f4ecd6',
  switch: '#9aa7b3',
  trampoline: '#4a8fc7',
  conveyor: '#5b5550',
  oneway: '#e3c43d',
  launcher: '#e79a3c',
  trapdoor: '#c49a5a',
  hazard: '#d2553f',
  tap: '#a9b4bf',
};

export interface PartView {
  /** Milliseconds, for anything that turns or runs. */
  now: number;
  /** Seconds since Play, or null while building. */
  time: number | null;
  /** Whether the part is doing its job right now (running, lit, pressed). */
  on: boolean;
  /** No movement, for people who have asked for less of it. */
  still: boolean;
  /** One screen pixel, in metres. */
  px: number;
}

const INK = '#2f2a25';
const LIGHT = '#fffaf0';

/**
 * Draw a part's picture. The context is already in the body's own frame (x right, y up, metres).
 */
export function drawPart(g: CanvasRenderingContext2D, body: BodyDef, v: PartView): void {
  const role = body.props?.role;
  if (!role) return;
  const bb = bodyBounds(body);
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  const dir = body.props?.dir ?? 0;
  // Along the arrow and across it.
  const level = dir % 2 === 0;
  const along = level ? bb.maxX - bb.minX : bb.maxY - bb.minY;
  const across = level ? bb.maxY - bb.minY : bb.maxX - bb.minX;
  const m = Math.min(along, across);
  const line = Math.max(0.03, 2 * v.px);
  g.save();
  g.translate(cx, cy);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = line;
  g.strokeStyle = INK;
  const spin = v.still ? 0 : v.now / 1000;

  const chevrons = (count: number, size: number, shift: number) => {
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const x = -along / 2 + ((i + 0.5 + shift) % count) * (along / count);
      g.moveTo(x - size * 0.5, size);
      g.lineTo(x + size * 0.5, 0);
      g.lineTo(x - size * 0.5, -size);
    }
    g.stroke();
  };

  if (role === 'fan' || role === 'thruster' || role === 'conveyor' || role === 'oneway' || role === 'launcher' || role === 'tap') g.rotate((dir * Math.PI) / 2);

  if (role === 'fan') {
    const r = m * 0.42;
    g.fillStyle = '#3b4650';
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // Three blades, turning while it blows.
    g.save();
    g.rotate(v.on ? spin * 14 : 0.4);
    g.fillStyle = LIGHT;
    for (let i = 0; i < 3; i++) {
      g.rotate((Math.PI * 2) / 3);
      g.beginPath();
      g.ellipse(r * 0.5, 0, r * 0.42, r * 0.2, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    g.fill();
    // A grille on the side the air leaves by.
    g.beginPath();
    for (const k of [-0.5, 0, 0.5]) {
      g.moveTo(along / 2 - line, k * across * 0.7);
      g.lineTo(along / 2 - Math.min(0.12, along * 0.15), k * across * 0.7);
    }
    g.stroke();
  } else if (role === 'thruster') {
    // A rocket engine: a body, and a bell that flares out at the back.
    g.fillStyle = '#4b4540';
    g.beginPath();
    g.moveTo(-along * 0.1, across * 0.22);
    g.lineTo(-along / 2, across * 0.45);
    g.lineTo(-along / 2, -across * 0.45);
    g.lineTo(-along * 0.1, -across * 0.22);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = LIGHT;
    g.beginPath();
    g.moveTo(along * 0.42, 0);
    g.lineTo(along * 0.15, across * 0.3);
    g.lineTo(along * 0.15, -across * 0.3);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (role === 'magnet') {
    // A horseshoe, red with bare steel ends.
    const r = m * 0.3;
    g.lineWidth = m * 0.2;
    g.lineCap = 'butt';
    g.strokeStyle = '#8f2a20';
    g.beginPath();
    g.arc(0, m * 0.05, r, 0, Math.PI);
    g.lineTo(-r, -m * 0.2);
    g.moveTo(r, m * 0.05);
    g.lineTo(r, -m * 0.2);
    g.stroke();
    g.strokeStyle = '#e8edf1';
    g.beginPath();
    g.moveTo(-r, -m * 0.2);
    g.lineTo(-r, -m * 0.36);
    g.moveTo(r, -m * 0.2);
    g.lineTo(r, -m * 0.36);
    g.stroke();
  } else if (role === 'heater') {
    // Glowing bars.
    const bars = Math.max(2, Math.min(7, Math.round((bb.maxX - bb.minX) / 0.22)));
    const w = bb.maxX - bb.minX;
    const h = bb.maxY - bb.minY;
    g.strokeStyle = v.on ? '#ff8a3c' : '#c9764a';
    g.lineWidth = Math.max(line, Math.min(0.07, w / bars / 3));
    g.beginPath();
    for (let i = 0; i < bars; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / bars;
      g.moveTo(x, -h * 0.32);
      g.lineTo(x, h * 0.32);
    }
    g.stroke();
  } else if (role === 'timer') {
    // A clock face with one hand, which sweeps round to the time it is set for.
    const r = m * 0.42;
    const seconds = body.props?.seconds ?? 2;
    const done = v.time === null ? 0 : Math.min(1, seconds > 0 ? v.time / seconds : 1);
    g.fillStyle = LIGHT;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (done > 0) {
      g.fillStyle = 'rgba(210, 85, 63, 0.35)';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, r * 0.9, Math.PI / 2, Math.PI / 2 - done * Math.PI * 2, true);
      g.closePath();
      g.fill();
    }
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
      g.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
    }
    const hand = Math.PI / 2 - done * Math.PI * 2;
    g.moveTo(0, 0);
    g.lineTo(Math.cos(hand) * r * 0.7, Math.sin(hand) * r * 0.7);
    g.stroke();
  } else if (role === 'switch') {
    // A button standing proud of its base; down, and green, once pressed.
    const r = m * 0.34;
    g.fillStyle = v.on ? '#4f9a4a' : '#d2553f';
    g.beginPath();
    g.ellipse(0, v.on ? -r * 0.25 : 0, r, v.on ? r * 0.55 : r * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  } else if (role === 'sensor') {
    // An eye.
    const r = m * 0.34;
    g.fillStyle = LIGHT;
    g.beginPath();
    g.moveTo(-r, 0);
    g.quadraticCurveTo(0, r * 1.1, r, 0);
    g.quadraticCurveTo(0, -r * 1.1, -r, 0);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    g.fill();
  } else if (role === 'trampoline') {
    // A mat along the top, on springs.
    const w = bb.maxX - bb.minX;
    const h = bb.maxY - bb.minY;
    g.strokeStyle = '#1f3f63';
    g.lineWidth = Math.max(line, Math.min(0.08, h * 0.3));
    g.beginPath();
    g.moveTo(-w / 2 + line, h / 2 - g.lineWidth / 2);
    g.lineTo(w / 2 - line, h / 2 - g.lineWidth / 2);
    g.stroke();
    g.strokeStyle = LIGHT;
    g.lineWidth = line;
    g.beginPath();
    for (const x of [-w * 0.32, 0, w * 0.32]) {
      const zig = Math.min(0.07, w * 0.05);
      for (let k = 0; k <= 4; k++) {
        const y = h * 0.28 - (k * h * 0.6) / 4;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x + (k % 2 ? zig : -zig), y);
      }
    }
    g.stroke();
  } else if (role === 'conveyor') {
    // Rollers at the ends and arrows on the belt, which run while it does.
    const r = Math.min(across * 0.38, along * 0.2);
    g.fillStyle = '#b9c2ca';
    for (const x of [-along / 2 + r + line, along / 2 - r - line]) {
      g.beginPath();
      g.arc(x, 0, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.strokeStyle = LIGHT;
    const count = Math.max(2, Math.round(along / 0.6));
    chevrons(count, Math.min(across * 0.28, 0.12), v.time !== null && !v.still ? (v.now / 600) % 1 : 0);
  } else if (role === 'oneway') {
    // Arrows the way through, and a bar across the way in.
    g.strokeStyle = INK;
    chevrons(Math.max(1, Math.round(along / 0.5)), Math.min(across * 0.3, 0.14), 0);
    g.lineWidth = line * 2;
    g.beginPath();
    g.moveTo(-along / 2 + line, -across / 2 + line);
    g.lineTo(-along / 2 + line, across / 2 - line);
    g.stroke();
  } else if (role === 'launcher') {
    // A big arrow, on a coiled spring.
    const s = m * 0.32;
    g.strokeStyle = LIGHT;
    g.lineWidth = line * 2;
    g.beginPath();
    g.moveTo(-s * 0.2, s);
    g.lineTo(s, 0);
    g.lineTo(-s * 0.2, -s);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = line;
    g.beginPath();
    for (let k = 0; k <= 4; k++) {
      const x = -along / 2 + line + (k * along * 0.22) / 4;
      if (k === 0) g.moveTo(x, 0);
      else g.lineTo(x, (k % 2 ? 1 : -1) * across * 0.3);
    }
    g.stroke();
  } else if (role === 'trapdoor') {
    // Warning stripes, and a hinge at each end.
    const w = bb.maxX - bb.minX;
    const h = bb.maxY - bb.minY;
    g.strokeStyle = INK;
    g.lineWidth = Math.max(line, Math.min(0.06, h * 0.25));
    g.beginPath();
    const n = Math.max(2, Math.round(w / 0.35));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      g.moveTo(x - h * 0.3, -h * 0.3);
      g.lineTo(x + h * 0.3, h * 0.3);
    }
    g.stroke();
  } else if (role === 'hazard') {
    // Spikes along the top.
    const w = bb.maxX - bb.minX;
    const h = bb.maxY - bb.minY;
    const n = Math.max(2, Math.round(w / 0.25));
    g.fillStyle = LIGHT;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + (i * w) / n;
      g.moveTo(x0, h * 0.05);
      g.lineTo(x0 + w / n / 2, h * 0.45);
      g.lineTo(x0 + w / n, h * 0.05);
    }
    g.closePath();
    g.fill();
    g.stroke();
  } else if (role === 'tap') {
    // A spout, and a handle on top.
    g.fillStyle = '#6f7b86';
    g.beginPath();
    g.rect(along * 0.15, -across * 0.22, along * 0.33, across * 0.44);
    g.fill();
    g.stroke();
    g.strokeStyle = '#3f7fc0';
    g.lineWidth = line * 2;
    g.beginPath();
    g.moveTo(-along * 0.3, 0);
    g.lineTo(along * 0.1, 0);
    g.stroke();
  } else if (role === 'planet') {
    // A highlight and a couple of darker patches, so that it reads as a globe.
    const r = m * 0.5;
    g.fillStyle = 'rgba(255, 255, 255, 0.28)';
    g.beginPath();
    g.ellipse(-r * 0.3, r * 0.35, r * 0.35, r * 0.2, -0.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(30, 40, 30, 0.2)';
    g.beginPath();
    g.ellipse(r * 0.25, -r * 0.2, r * 0.3, r * 0.2, 0.4, 0, Math.PI * 2);
    g.ellipse(-r * 0.35, -r * 0.4, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/**
 * Draw a ready-made object as the thing itself: all of it, not a picture on a block. The context
 * is in the body's own frame (x right, y up, metres); the object points along its arrow.
 */
export function drawObject(g: CanvasRenderingContext2D, body: BodyDef, v: PartView): void {
  const role = body.props?.role;
  const s = body.shapes[0];
  if (!role || !s || (s.type !== 'box' && s.type !== 'circle')) return;
  const dir = body.props?.dir ?? 0;
  const w = s.type === 'box' ? s.hw * 2 : s.r * 2;
  const h = s.type === 'box' ? s.hh * 2 : s.r * 2;
  const turned = dir % 2 === 1;
  const L = turned ? h : w;
  const A = turned ? w : h;
  const l = L / 2;
  const a = A / 2;
  const m = Math.min(L, A);
  const line = Math.max(0.025, 1.6 * v.px);
  const spin = v.still ? 0 : v.now / 1000;
  g.save();
  g.rotate((dir * Math.PI) / 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = line;
  g.strokeStyle = INK;

  const block = (x0: number, y0: number, x1: number, y1: number, fill: string, r = 0.04) => {
    const rr = Math.max(0, Math.min(r, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2));
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), rr);
    g.fill();
    g.stroke();
  };
  const shape = (pts: [number, number][], fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
    g.stroke();
  };
  const disc = (x: number, y: number, r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  };
  const chevrons = (count: number, size: number, shift: number, from = -l, to = l) => {
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const x = from + ((i + 0.5 + shift) % count) * ((to - from) / count);
      g.moveTo(x - size * 0.5, size);
      g.lineTo(x + size * 0.5, 0);
      g.lineTo(x - size * 0.5, -size);
    }
    g.stroke();
  };

  if (role === 'fan') {
    // Seen from the side: a motor at the back, a wire cage, and blades that turn inside it.
    block(-l, -a * 0.3, -l + L * 0.42, a * 0.3, '#5b6670', 0.06);
    g.fillStyle = 'rgba(255, 255, 255, 0.4)';
    g.beginPath();
    g.ellipse(l * 0.3, 0, l * 0.7, a, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    const turn = v.on ? spin * 12 : 0.5;
    for (let i = 0; i < 3; i++) {
      const c = Math.cos(turn + (i * Math.PI * 2) / 3);
      g.fillStyle = c > 0 ? LIGHT : '#cfd6dc';
      g.beginPath();
      g.ellipse(l * 0.3, a * 0.46 * c, l * 0.3, Math.max(line, a * 0.4 * Math.abs(c)), 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    disc(l * 0.3, 0, Math.min(l * 0.28, a * 0.14), '#3b4650');
    // The wires of the cage.
    g.beginPath();
    for (const k of [-0.55, 0.55]) {
      g.moveTo(l * 0.3 - l * 0.7 * Math.sqrt(1 - k * k), a * k);
      g.lineTo(l * 0.3 + l * 0.7 * Math.sqrt(1 - k * k), a * k);
    }
    g.stroke();
  } else if (role === 'thruster') {
    // A little rocket: nose at the front, a bell at the back, and a flame while it burns.
    if (v.on) {
      const flick = v.still ? 1 : 0.8 + 0.2 * Math.sin(v.now / 45);
      g.save();
      g.strokeStyle = 'transparent';
      shape([[-l, a * 0.8], [-l - L * 0.7 * flick, 0], [-l, -a * 0.8]], '#f08a2c');
      shape([[-l, a * 0.4], [-l - L * 0.38 * flick, 0], [-l, -a * 0.4]], '#ffe07a');
      g.restore();
    }
    shape([[-L * 0.2, a * 0.45], [-l, a], [-l, -a], [-L * 0.2, -a * 0.45]], '#4b4540');
    block(-L * 0.22, -a * 0.75, L * 0.2, a * 0.75, '#dfe4e8', 0.03);
    g.fillStyle = '#d2553f';
    g.beginPath();
    g.moveTo(L * 0.2, a * 0.75);
    g.quadraticCurveTo(l * 0.95, a * 0.5, l, 0);
    g.quadraticCurveTo(l * 0.95, -a * 0.5, L * 0.2, -a * 0.75);
    g.closePath();
    g.fill();
    g.stroke();
    disc(0, 0, a * 0.3, '#7fb7dc');
  } else if (role === 'launcher') {
    // A sprung plate: a foot at the back, a coil, and the plate that kicks.
    block(-l, -a, -l + L * 0.16, a, '#4b4540', 0.03);
    g.beginPath();
    const coils = 5;
    for (let k = 0; k <= coils * 2; k++) {
      const x = -l + L * 0.16 + (k * L * 0.6) / (coils * 2);
      const y = k === 0 || k === coils * 2 ? 0 : (k % 2 ? 1 : -1) * a * 0.62;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    block(l - L * 0.24, -a, l, a, '#e79a3c', 0.05);
    g.save();
    g.strokeStyle = LIGHT;
    g.lineWidth = line * 1.6;
    chevrons(1, Math.min(a * 0.45, L * 0.09), 0, l - L * 0.24, l);
    g.restore();
  } else if (role === 'tap') {
    // A pipe with a nozzle on the end and a wheel to turn on top.
    block(-l, -a * 0.5, L * 0.15, a * 0.5, '#a9b4bf', 0.03);
    shape([[L * 0.15, a * 0.5], [l, a * 0.85], [l, -a * 0.85], [L * 0.15, -a * 0.5]], '#6f7b86');
    g.beginPath();
    g.moveTo(-L * 0.2, a * 0.5);
    g.lineTo(-L * 0.2, a * 0.85);
    g.stroke();
    g.save();
    g.strokeStyle = v.on ? '#3f7fc0' : '#d2553f';
    g.lineWidth = Math.max(line * 2, a * 0.22);
    g.beginPath();
    g.moveTo(-L * 0.38, a * 0.88);
    g.lineTo(-L * 0.02, a * 0.88);
    g.stroke();
    g.restore();
  } else if (role === 'oneway') {
    // A swing door: arrows show the way through, and a stop bar the side it shuts against.
    block(-l, -a, l, a, '#e3c43d', 0.03);
    const n = Math.max(1, Math.round(A / 0.36));
    const size = Math.min(l * 0.62, A / n / 3.2);
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const y = -a + ((i + 0.5) * A) / n;
      g.moveTo(-size * 0.5, y + size);
      g.lineTo(size * 0.5, y);
      g.lineTo(-size * 0.5, y - size);
    }
    g.stroke();
    g.lineWidth = line * 2.2;
    g.beginPath();
    g.moveTo(-l, -a);
    g.lineTo(-l, a);
    g.stroke();
  } else if (role === 'trampoline') {
    // A frame on legs, with the mat held on springs.
    g.fillStyle = 'rgba(74, 143, 199, 0.16)';
    g.fillRect(-l, -a, L, A);
    g.beginPath();
    g.moveTo(-l + line, a - line);
    g.lineTo(-l + line, -a);
    g.moveTo(l - line, a - line);
    g.lineTo(l - line, -a);
    const zig = Math.min(0.06, L * 0.04);
    const n = Math.max(2, Math.round(L / 0.5));
    for (let i = 0; i < n; i++) {
      const x = -l + ((i + 0.5) * L) / n;
      for (let k = 0; k <= 4; k++) {
        const y = a * 0.55 - (k * A * 0.7) / 4;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x + (k % 2 ? zig : -zig), y);
      }
    }
    g.stroke();
    block(-l, a - Math.max(line * 2, A * 0.34), l, a, '#4a8fc7', 0.04);
  } else if (role === 'conveyor') {
    // A belt round a row of rollers; arrows on it run the way it carries.
    block(-l, -a, l, a, '#5b5550', a);
    const r = a * 0.62;
    const n = Math.max(2, Math.round(L / 0.7) + 1);
    for (let i = 0; i < n; i++) disc(-l + a + (i * (L - A)) / (n - 1), 0, r, '#b9c2ca');
    g.save();
    g.strokeStyle = LIGHT;
    g.lineWidth = line * 1.4;
    g.beginPath();
    const count = Math.max(2, Math.round(L / 0.6));
    const shift = v.time !== null && !v.still ? (v.now / 600) % 1 : 0;
    for (let i = 0; i < count; i++) {
      const x = -l + a + ((i + 0.5 + shift) % count) * ((L - A) / count);
      g.moveTo(x - a * 0.2, a * 0.92);
      g.lineTo(x + a * 0.2, a * 0.92);
    }
    g.stroke();
    chevrons(count, a * 0.3, shift, -l + a, l - a);
    g.restore();
  } else if (role === 'trapdoor') {
    // A plank with warning stripes, hinged at one end.
    block(-l, -a, l, a, '#c49a5a', 0.03);
    g.save();
    g.beginPath();
    g.rect(-l, -a, L, A);
    g.clip();
    g.lineWidth = Math.max(line, A * 0.3);
    g.beginPath();
    const n = Math.max(2, Math.round(L / 0.4));
    for (let i = 0; i < n; i++) {
      const x = -l + ((i + 0.5) * L) / n;
      g.moveTo(x - A * 0.6, -a);
      g.lineTo(x + A * 0.6, a);
    }
    g.stroke();
    g.restore();
    disc(-l + a, 0, Math.max(a * 0.6, line * 1.5), '#dfe4e8');
  } else if (role === 'hazard') {
    // A row of spikes on a dark strip.
    block(-l, -a, l, -a + A * 0.34, '#4b4540', 0.02);
    const n = Math.max(2, Math.round(L / 0.25));
    g.fillStyle = '#d2553f';
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x0 = -l + (i * L) / n;
      g.moveTo(x0, -a + A * 0.34);
      g.lineTo(x0 + L / n / 2, a);
      g.lineTo(x0 + L / n, -a + A * 0.34);
    }
    g.closePath();
    g.fill();
    g.stroke();
  } else if (role === 'sensor') {
    // A light beam between two little posts: nothing is stopped by it, but it sees what goes through.
    g.save();
    g.strokeStyle = v.on ? '#4f9a4a' : '#d2553f';
    g.globalAlpha *= 0.25;
    g.lineWidth = A * 0.7;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(-l + A, 0);
    g.lineTo(l - A, 0);
    g.stroke();
    g.globalAlpha *= 4;
    g.lineWidth = line * 1.5;
    g.setLineDash([0.12, 0.1]);
    g.beginPath();
    g.moveTo(-l + A, 0);
    g.lineTo(l - A, 0);
    g.stroke();
    g.restore();
    block(-l, -a, -l + A, a, '#4b4540', 0.04);
    block(l - A, -a, l, a, '#4b4540', 0.04);
    disc(-l + a, 0, a * 0.4, v.on ? '#7fd67a' : '#ff8a7a');
    disc(l - a, 0, a * 0.4, v.on ? '#7fd67a' : '#ff8a7a');
  } else if (role === 'switch') {
    // A big button on a base; down, and green, once it has been pressed.
    const top = v.on ? a * 0.25 : a;
    g.fillStyle = v.on ? '#4f9a4a' : '#d2553f';
    g.beginPath();
    g.moveTo(-l * 0.62, -a * 0.1);
    g.lineTo(-l * 0.62, top - a * 0.3);
    g.quadraticCurveTo(-l * 0.62, top, -l * 0.4, top);
    g.lineTo(l * 0.4, top);
    g.quadraticCurveTo(l * 0.62, top, l * 0.62, top - a * 0.3);
    g.lineTo(l * 0.62, -a * 0.1);
    g.closePath();
    g.fill();
    g.stroke();
    block(-l, -a, l, -a * 0.05, '#6f7b86', 0.04);
  } else if (role === 'timer') {
    // A clock: its one hand sweeps round to the time it is set for.
    const r = m / 2;
    const seconds = body.props?.seconds ?? 2;
    const done = v.time === null ? 0 : Math.min(1, seconds > 0 ? v.time / seconds : 1);
    disc(0, 0, r, done >= 1 ? '#4f9a4a' : '#4b4540');
    disc(0, 0, r * 0.8, LIGHT);
    if (done > 0) {
      g.fillStyle = 'rgba(210, 85, 63, 0.35)';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, r * 0.74, Math.PI / 2, Math.PI / 2 - done * Math.PI * 2, true);
      g.closePath();
      g.fill();
    }
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const t = (i * Math.PI) / 6;
      const inner = i % 3 === 0 ? 0.58 : 0.68;
      g.moveTo(Math.cos(t) * r * inner, Math.sin(t) * r * inner);
      g.lineTo(Math.cos(t) * r * 0.76, Math.sin(t) * r * 0.76);
    }
    g.stroke();
    const hand = Math.PI / 2 - done * Math.PI * 2;
    g.lineWidth = line * 1.6;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(hand) * r * 0.6, Math.sin(hand) * r * 0.6);
    g.stroke();
    disc(0, 0, r * 0.08, INK);
  } else if (role === 'magnet') {
    // A horseshoe: red, with bare steel ends.
    const r = m * 0.34;
    const t = m * 0.3;
    const horseshoe = (from: number, to: number) => {
      g.beginPath();
      if (to > 0) g.arc(0, m * 0.14, r, 0, Math.PI);
      g.moveTo(-r, Math.min(m * 0.14, to));
      g.lineTo(-r, from);
      g.moveTo(r, Math.min(m * 0.14, to));
      g.lineTo(r, from);
      g.stroke();
    };
    g.lineCap = 'butt';
    g.lineWidth = t + line * 2;
    horseshoe(-m / 2, m);
    g.strokeStyle = '#cf4b3c';
    g.lineWidth = t;
    horseshoe(-m / 2 + line, m);
    g.strokeStyle = '#e8edf1';
    horseshoe(-m / 2 + line, -m * 0.22);
    g.strokeStyle = INK;
    g.lineWidth = line;
    g.beginPath();
    for (const x of [-r, r]) {
      g.moveTo(x - t / 2, -m * 0.22);
      g.lineTo(x + t / 2, -m * 0.22);
    }
    g.stroke();
  } else if (role === 'electromagnet') {
    // An iron bar wound with copper wire, and two leads. It crackles blue while the current is on.
    block(-l, -a * 0.55, l, a * 0.55, '#8d979f', 0.05);
    const turns = Math.max(4, Math.round(L / 0.11));
    g.save();
    g.strokeStyle = v.on ? '#f2a33a' : '#b8733a';
    g.lineWidth = Math.max(line, (L * 0.7) / turns / 1.6);
    g.lineCap = 'butt';
    g.beginPath();
    for (let i = 0; i < turns; i++) {
      const x = -l * 0.7 + ((i + 0.5) * L * 0.7) / turns;
      g.moveTo(x - A * 0.05, -a * 0.78);
      g.lineTo(x + A * 0.05, a * 0.78);
    }
    g.stroke();
    g.restore();
    g.beginPath();
    g.moveTo(-l * 0.7, -a * 0.78);
    g.lineTo(-l * 0.7, -a);
    g.moveTo(l * 0.7, -a * 0.78);
    g.lineTo(l * 0.7, -a);
    g.stroke();
    if (v.on) {
      g.save();
      g.strokeStyle = '#3f9be0';
      g.lineWidth = line * 1.4;
      const wob = v.still ? 0 : Math.sin(v.now / 70) * 0.03;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.arc(side * l, 0, a * 0.5 + wob, side > 0 ? -1.1 : Math.PI - 1.1, side > 0 ? 1.1 : Math.PI + 1.1);
        g.stroke();
        g.beginPath();
        g.arc(side * l, 0, a * 0.85 - wob, side > 0 ? -0.9 : Math.PI - 0.9, side > 0 ? 0.9 : Math.PI + 0.9);
        g.stroke();
      }
      g.restore();
    }
  } else if (role === 'heater') {
    // A radiator: a case on feet, with bars that glow.
    block(-l, -a + A * 0.12, l, a, '#4b4540', 0.06);
    g.beginPath();
    for (const x of [-l * 0.7, l * 0.7]) {
      g.moveTo(x, -a + A * 0.12);
      g.lineTo(x, -a + line / 2);
    }
    g.stroke();
    const bars = Math.max(2, Math.min(9, Math.round(L / 0.2)));
    g.save();
    g.strokeStyle = v.on || v.time === null ? '#ff8a3c' : '#8c5a44';
    g.lineWidth = Math.max(line, Math.min(0.07, L / bars / 2.6));
    g.beginPath();
    for (let i = 0; i < bars; i++) {
      const x = -l * 0.8 + ((i + 0.5) * L * 0.8) / bars;
      g.moveTo(x, -a + A * 0.3);
      g.lineTo(x, a - A * 0.18);
    }
    g.stroke();
    g.restore();
  } else if (role === 'planet') {
    // A little world: sea, land and a shine.
    const r = m / 2;
    disc(0, 0, r, body.color ?? '#5d9bc4');
    g.save();
    g.beginPath();
    g.arc(0, 0, r - line / 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#6fae62';
    g.beginPath();
    g.ellipse(r * 0.35, -r * 0.25, r * 0.5, r * 0.32, 0.5, 0, Math.PI * 2);
    g.ellipse(-r * 0.5, r * 0.45, r * 0.4, r * 0.25, -0.4, 0, Math.PI * 2);
    g.ellipse(-r * 0.3, -r * 0.75, r * 0.3, r * 0.14, 0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.3)';
    g.beginPath();
    g.ellipse(-r * 0.3, r * 0.5, r * 0.4, r * 0.16, -0.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.restore();
}
