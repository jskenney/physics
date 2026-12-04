import { emptyScene, type SceneDoc, type Vec } from '../scene/schema';
import { addCar, curvePoints, ground } from './engine-test';

function page(): SceneDoc {
  const doc = emptyScene();
  doc.bodies.push({ ...ground('ground', -13, 13, 0), locked: true });
  return doc;
}

function track(id: string, points: Vec[]): SceneDoc['bodies'][number] {
  return { id, kind: 'fixed', material: 'wood', shapes: [{ type: 'polyline', points, thickness: 0.14 }], pose: { x: 0, y: 0, angle: 0 } };
}

function marble(id: string, x: number, y: number): SceneDoc['bodies'][number] {
  return { id, kind: 'dynamic', material: 'steel', shapes: [{ type: 'circle', r: 0.2 }], pose: { x, y, angle: 0 }, props: { bullet: true } };
}

/** Scenes to play with and take apart. Every piece is an ordinary editable object. */
export const EXAMPLES: { id: string; name: string; build: () => SceneDoc }[] = [
  { id: 'blank', name: 'Blank page', build: page },
  {
    id: 'marbles',
    name: 'Marble zigzag',
    build: () => {
      const doc = page();
      doc.bodies.push(track('e1', [[-6, 7.6], [-1, 6.6]]));
      doc.bodies.push(track('e2', [[2.2, 5.6], [-3.4, 4.5]]));
      doc.bodies.push(track('e3', [[-6, 3.4], [-1, 2.4]]));
      doc.bodies.push(track('e4', curvePoints(0.6, 0.5, 1.6, 0.4).map(([x, y]) => [2.9 - x, y] as Vec)));
      for (let i = 0; i < 3; i++) doc.bodies.push(marble(`e${5 + i}`, -5.6 + i * 0.5, 8.1 + i * 0.12));
      return doc;
    },
  },
  {
    id: 'car',
    name: 'Car and ramp',
    build: () => {
      const doc = page();
      doc.bodies.push({ id: 'e1', kind: 'fixed', material: 'stone', shapes: [{ type: 'polygon', points: [[-2.5, 0], [2.5, 0], [2.5, 1.1]] }], pose: { x: 4, y: 0, angle: 0 } });
      addCar(doc, 'e', { x: -6, y: 0 });
      for (let i = 0; i < 4; i++) {
        doc.bodies.push({ id: `e${10 + i}`, kind: 'dynamic', material: 'foam', shapes: [{ type: 'box', hw: 0.3, hh: 0.3 }], pose: { x: 9.5 + (i % 2) * 0.62, y: 0.3 + Math.floor(i / 2) * 0.6, angle: 0 } });
      }
      return doc;
    },
  },
  {
    id: 'dominoes',
    name: 'Dominoes',
    build: () => {
      const doc = page();
      doc.bodies.push(track('e1', [[-10, 3.2], [-6.6, 1.2]]));
      doc.bodies.push({ id: 'e2', kind: 'dynamic', material: 'stone', shapes: [{ type: 'circle', r: 0.35 }], pose: { x: -9.6, y: 3.7, angle: 0 } });
      for (let i = 0; i < 12; i++) {
        doc.bodies.push({ id: `e${3 + i}`, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.09, hh: 0.6 }], pose: { x: -4.6 + i * 0.75, y: 0.6, angle: 0 } });
      }
      return doc;
    },
  },
];
