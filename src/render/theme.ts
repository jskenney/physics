/** A theme is a set of colours for the page and the app around it; it never changes how anything behaves. */
export interface Theme {
  id: ThemeId;
  label: string;
  about: string;
  paper: string;
  /** Two speck colours that give the page its grain. */
  grain: [string, string];
  /** Faint ruled lines drawn on the page all the time, or null for a plain page. */
  ruled: string | null;
  /** Grid colour as "r, g, b", used when the snapping grid is on. */
  grid: string;
  /** Lines drawn straight onto the page: parts, goal outlines, hints. */
  ink: string;
  /** The inside of a pin. */
  hub: string;
  rope: string;
  spring: string;
}

export type ThemeId = 'sketchbook' | 'graph' | 'chalk';

export const THEMES: Theme[] = [
  {
    id: 'sketchbook',
    label: 'Classic Sketchbook',
    about: 'Warm cream paper and crayons.',
    paper: '#f6f1e4',
    grain: ['rgba(120, 96, 60, 0.05)', 'rgba(255, 255, 255, 0.35)'],
    ruled: null,
    grid: '74, 110, 150',
    ink: '#2f2a25',
    hub: '#ffffff',
    rope: '#8a5a2b',
    spring: '#47525d',
  },
  {
    id: 'graph',
    label: 'Graph Paper',
    about: 'Cool white paper ruled in squares, one metre each.',
    paper: '#f7fafc',
    grain: ['rgba(70, 100, 140, 0.035)', 'rgba(255, 255, 255, 0.4)'],
    ruled: '70, 120, 170',
    grid: '40, 90, 150',
    ink: '#1f2a36',
    hub: '#ffffff',
    rope: '#8a5a2b',
    spring: '#47525d',
  },
  {
    id: 'chalk',
    label: 'Chalkboard',
    about: 'A dark green board. Easier on the eyes in a dim room.',
    paper: '#2b463b',
    grain: ['rgba(255, 255, 255, 0.045)', 'rgba(0, 0, 0, 0.07)'],
    ruled: null,
    grid: '220, 235, 225',
    ink: '#f3efe2',
    hub: '#2b463b',
    rope: '#e0b27a',
    spring: '#c9d3dc',
  },
];

export const getTheme = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;
