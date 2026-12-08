export interface GraphData {
  t: number[];
  speed: number[];
  height: number[];
  /** The time being looked at, when the run is wound back. */
  cursor: number | null;
  dark: boolean;
}

export const GRAPH_SPEED = '#c2452f';
export const GRAPH_HEIGHT = '#2f6fb3';

const nice = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-6)));
  return [1, 2, 5, 10].map((m) => m * p).find((x) => x >= v)!;
};

/** Speed and height against time, each on its own scale: speed on the left axis, height on the right. */
export function drawGraph(canvas: HTMLCanvasElement, d: GraphData): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;
  const L = 30;
  const R = W - 30;
  const T = 8;
  const B = H - 16;
  g.clearRect(0, 0, W, H);
  const ink = d.dark ? '#f3efe4' : '#2f2a25';
  g.font = '10px system-ui, sans-serif';
  g.strokeStyle = d.dark ? 'rgba(243,239,228,0.35)' : 'rgba(47,42,37,0.3)';
  g.lineWidth = 1;
  g.strokeRect(L + 0.5, T + 0.5, R - L, B - T);
  if (d.t.length < 2) {
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.fillText('Press Play to measure', (L + R) / 2, (T + B) / 2);
    return;
  }
  const t0 = d.t[0]!;
  const t1 = Math.max(d.t[d.t.length - 1]!, t0 + 1);
  const top = nice(Math.max(...d.speed, 1));
  const lo = Math.min(...d.height, 0);
  const span = nice(Math.max(...d.height, lo + 1) - lo);
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (R - L);
  const line = (ys: number[], colour: string, y: (v: number) => number) => {
    g.strokeStyle = colour;
    g.lineWidth = 2;
    g.beginPath();
    // No more points than there are pixels to put them on.
    const every = Math.max(1, Math.floor(ys.length / (R - L)));
    for (let i = 0; i < ys.length; i += every) {
      const px = x(d.t[i]!);
      const py = y(ys[i]!);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
  };
  line(d.height, GRAPH_HEIGHT, (v) => B - ((v - lo) / span) * (B - T));
  line(d.speed, GRAPH_SPEED, (v) => B - (v / top) * (B - T));
  g.textBaseline = 'top';
  g.textAlign = 'left';
  g.fillStyle = GRAPH_SPEED;
  g.fillText(String(top), 2, T);
  g.fillText('0', 2, B - 10);
  g.textAlign = 'right';
  g.fillStyle = GRAPH_HEIGHT;
  g.fillText(String(+(lo + span).toFixed(1)), W - 2, T);
  g.fillText(String(+lo.toFixed(1)), W - 2, B - 10);
  g.fillStyle = ink;
  g.textAlign = 'left';
  g.fillText(`${t0.toFixed(0)} s`, L, B + 3);
  g.textAlign = 'right';
  g.fillText(`${t1.toFixed(0)} s`, R, B + 3);
  if (d.cursor !== null) {
    g.strokeStyle = ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(Math.round(x(d.cursor)) + 0.5, T);
    g.lineTo(Math.round(x(d.cursor)) + 0.5, B);
    g.stroke();
  }
}
