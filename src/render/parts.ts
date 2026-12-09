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
