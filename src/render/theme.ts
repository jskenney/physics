/** A theme is a set of colours for the page and the app around it; it never changes how anything behaves. */
export interface Theme {
  id: ThemeId;
  label: string;
  about: string;
  /** A dark page: things drawn straight on it use light lines. */
  dark: boolean;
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

export type ThemeId = 'sketchbook' | 'graph' | 'chalk' | 'blueprint' | 'whiteboard' | 'watercolour' | 'lab';

export const THEMES: Theme[] = [
  {
    id: 'sketchbook',
    label: 'Classic Sketchbook',
    about: 'Warm cream paper and crayons.',
    dark: false,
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
    dark: false,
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
    dark: true,
    paper: '#2b463b',
    grain: ['rgba(255, 255, 255, 0.045)', 'rgba(0, 0, 0, 0.07)'],
    ruled: null,
    grid: '220, 235, 225',
    ink: '#f3efe2',
    hub: '#2b463b',
    rope: '#e0b27a',
    spring: '#c9d3dc',
  },
  {
    id: 'blueprint',
    label: 'Engineering Blueprint',
    about: 'Deep blue drafting paper with white lines, ruled in squares.',
    dark: true,
    paper: '#1d4f8f',
    grain: ['rgba(255, 255, 255, 0.04)', 'rgba(0, 20, 60, 0.08)'],
    ruled: '200, 225, 255',
    grid: '225, 240, 255',
    ink: '#eef5ff',
    hub: '#1d4f8f',
    rope: '#f0c58d',
    spring: '#cfe0f2',
  },
  {
    id: 'whiteboard',
    label: 'Whiteboard',
    about: 'Bright and plain, like marker pens on a clean board.',
    dark: false,
    paper: '#fcfcfa',
    grain: ['rgba(60, 70, 90, 0.025)', 'rgba(255, 255, 255, 0.5)'],
    ruled: null,
    grid: '60, 90, 130',
    ink: '#1c2430',
    hub: '#ffffff',
    rope: '#8a5a2b',
    spring: '#47525d',
  },
  {
    id: 'watercolour',
    label: 'Watercolour Notebook',
    about: 'Soft paper with faint washes of colour.',
    dark: false,
    paper: '#f5f0e8',
    grain: ['rgba(110, 165, 200, 0.07)', 'rgba(235, 160, 140, 0.07)'],
    ruled: null,
    grid: '90, 110, 150',
    ink: '#3a3340',
    hub: '#ffffff',
    rope: '#8a5a2b',
    spring: '#5a5f70',
  },
  {
    id: 'lab',
    label: 'Dark Laboratory',
    about: 'Nearly black, with a faint teal grid. For a dark room.',
    dark: true,
    paper: '#151a20',
    grain: ['rgba(255, 255, 255, 0.03)', 'rgba(0, 0, 0, 0.12)'],
    ruled: '90, 200, 190',
    grid: '140, 230, 220',
    ink: '#e2ecf0',
    hub: '#151a20',
    rope: '#d9a86c',
    spring: '#a9bccb',
  },
];

export const getTheme = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;
