// Visual theme. "notebook" (default): an alchemist's lab notebook — paper, brown ink,
// one vermilion accent, verdigris as the second colour. "neon": the earlier dark look,
// kept for comparison with ?theme=neon.

export type Theme = 'notebook' | 'neon';

export const THEME: Theme = new URLSearchParams(location.search).get('theme') === 'neon' ? 'neon' : 'notebook';
document.documentElement.dataset.theme = THEME;

export const INK = {
  paper: '#efe6d2',
  paper2: '#f6efdf',
  ink: '#2b2118',
  ink2: '#5b4b3a',
  faded: '#9a8a72',
  rule: '#d3c4a6',
  vermilion: '#c2412d',
  verdigris: '#3f7f74',
  ochre: '#b07d2b',
};

export const notebook = THEME === 'notebook';

/** card type accent: attack / skill / power / junk */
export const TYPE_ACCENT = notebook
  ? { attack: INK.vermilion, skill: INK.verdigris, power: INK.ochre, junk: INK.faded }
  : { attack: '#ff8a6b', skill: '#6bc8ff', power: '#ffd36b', junk: '#8a8f94' };
