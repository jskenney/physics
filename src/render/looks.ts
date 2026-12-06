import type { BodyDef } from '../scene/schema';

type G = CanvasRenderingContext2D;

const INK = '#2f2a25';

function dot(g: G, x: number, y: number, r: number, fill = INK): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

function shape(g: G, points: [number, number][], fill: string, line: number): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = INK;
  g.stroke();
}

function oval(g: G, x: number, y: number, rx: number, ry: number, fill: string, line: number, from = 0, to = Math.PI * 2): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, from, to);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = INK;
  g.stroke();
}

/** Half-sizes of the body's first shape, which is what a character is drawn to fit. */
function sizeOf(body: BodyDef): { w: number; h: number } {
  const s = body.shapes[0]!;
  if (s.type === 'circle') return { w: s.r, h: s.r };
  if (s.type === 'box') return { w: s.hw, h: s.hh };
  return { w: 0.4, h: 0.4 };
}

/**
 * Draws a character over its body, in the body's own frame (metres, y up).
 * Looks only: what collides is the plain shape underneath, and every part of
 * the picture stays close to it.
 */
export function drawLook(g: G, body: BodyDef, px: number): void {
  const { w, h } = sizeOf(body);
  const line = Math.max(0.025, 1.6 * px);
  const color = body.color ?? '#b98a5a';
  g.save();
  g.lineJoin = 'round';
  switch (body.look) {
    case 'hedgehog': {
      // Spines over the back, a pale face in front.
      const spikes: [number, number][] = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * 0.12 + (i / 14) * Math.PI * 1.15;
        const r = i % 2 ? w * 1.3 : w * 0.96;
        spikes.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      shape(g, spikes, '#6b4a2f', line);
      oval(g, 0, 0, w * 0.96, h * 0.96, color, line);
      oval(g, w * 0.42, -h * 0.12, w * 0.5, h * 0.42, '#ecd3ad', line);
      dot(g, w * 0.45, h * 0.02, w * 0.09);
      dot(g, w * 0.92, -h * 0.14, w * 0.11);
      break;
    }
    case 'fox': {
      shape(g, [[-w * 0.85, h * 0.4], [-w * 0.65, h * 1.35], [-w * 0.1, h * 0.8]], color, line);
      shape(g, [[w * 0.85, h * 0.4], [w * 0.65, h * 1.35], [w * 0.1, h * 0.8]], color, line);
      oval(g, 0, 0, w, h, color, line);
      shape(g, [[-w * 0.8, -h * 0.1], [0, -h * 0.95], [w * 0.8, -h * 0.1], [0, h * 0.1]], '#fbf3e4', line);
      dot(g, -w * 0.36, h * 0.22, w * 0.1);
      dot(g, w * 0.36, h * 0.22, w * 0.1);
      dot(g, 0, -h * 0.62, w * 0.13);
      break;
    }
    case 'turtle': {
      // Head and feet poke out from under a domed shell.
      oval(g, w * 1.02, h * 0.15, w * 0.24, h * 0.42, '#9cc27a', line);
      dot(g, w * 1.08, h * 0.28, w * 0.05);
      for (const x of [-w * 0.6, w * 0.55]) oval(g, x, -h * 0.8, w * 0.2, h * 0.3, '#9cc27a', line);
      oval(g, 0, -h * 0.75, w * 0.98, h * 1.95, color, line, 0, Math.PI);
      g.lineWidth = line;
      g.strokeStyle = INK;
      g.globalAlpha = 0.55;
      g.beginPath();
      for (const x of [-w * 0.45, 0, w * 0.45]) {
        g.moveTo(x, -h * 0.5);
        g.lineTo(x * 0.7, h * 0.85);
      }
      g.stroke();
      break;
    }
    case 'eggs': {
      // Three eggs sitting in their tray.
      for (const x of [-w * 0.6, 0, w * 0.6]) oval(g, x, h * 0.35, w * 0.24, h * 0.8, '#fffaf0', line);
      shape(g, [[-w, -h], [w, -h], [w, h * 0.15], [-w, h * 0.15]], color, line);
      break;
    }
    default:
      break;
  }
  g.restore();
}
