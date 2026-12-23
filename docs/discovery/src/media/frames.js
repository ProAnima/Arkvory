/** What is in the frame of every «photograph» of the mockup. Drawn by scenes/, no real pictures. */

const cup = (glaze, x, y, s, rest) => ({ shape: 'cup', glaze, x, y, s, ...rest });
const studio = (paper, seed, items, rest) => ({ kind: 'ceramics', paper, seed, items, ...rest });
const plate = (glaze, x, y, s) => ({ glaze, x, y, s });

const vase = (x, s) => [{ shape: 'vase', glaze: 'milk', x, y: 0.86, s, dipped: true, sprig: true }];
const pair = (x) => [
  { shape: 'bowl', glaze: 'ink', x: x + 0.46, y: 0.8, s: 0.34 },
  cup('milk', x, 0.86, 0.4, { dipped: true }),
];
const jugs = (x, y) => [
  { shape: 'bottle', glaze: 'coal', x: x + 0.45, y: y - 0.07, s: 0.5 },
  { shape: 'jug', glaze: 'milk', x, y, s: 0.5 },
];
const three = (x, glazes) => [
  cup(glazes[0], x, 0.8, 0.36),
  cup(glazes[1], x + 0.43, 0.84, 0.36, { dipped: true }),
  cup(glazes[2], x + 0.85, 0.8, 0.36),
];

/** The shoot that is imported during the scenario, in the order of the camera. */
export const CERAMICS = [
  { scene: studio('sand', 1, vase(0.72, 0.5)), caption: 'Ваза, главный кадр' },
  { scene: studio('sand', 1, vase(0.76, 0.5)), blurred: true },
  { scene: studio('sand', 1, vase(0.72, 0.51)), look: 'over' },
  { scene: studio('sand', 5, vase(0.92, 0.46)) },
  { scene: studio('sage', 2, pair(0.52)) },
  { scene: studio('sage', 2, pair(0.44)) },
  { scene: studio('sage', 8, pair(0.6)), look: 'under' },
  { scene: studio('clay', 3, jugs(0.5, 0.85)) },
  { scene: studio('clay', 3, jugs(0.58, 0.84)) },
  { scene: studio('clay', 9, jugs(0.42, 0.88)), blurred: true },
  {
    scene: studio(
      'slate',
      4,
      [
        plate('milk', 0.55, 0.52, 0.36),
        plate('rust', 1.15, 0.42, 0.24),
        plate('ink', 1.08, 0.92, 0.2),
      ],
      { view: 'top' },
    ),
  },
  {
    scene: studio(
      'slate',
      6,
      [
        plate('milk', 0.95, 0.5, 0.38),
        plate('sky', 0.4, 0.34, 0.2),
        plate('rust', 0.36, 0.86, 0.22),
      ],
      { view: 'top' },
    ),
  },
  {
    scene: studio('sage', 7, [plate('ink', 0.75, 0.5, 0.42), plate('milk', 0.75, 0.5, 0.25)], {
      view: 'top',
    }),
  },
  { scene: studio('bone', 5, three(0.35, ['sky', 'moss', 'rust'])) },
  { scene: studio('bone', 5, three(0.31, ['sky', 'moss', 'rust'])) },
  { scene: studio('bone', 15, three(0.35, ['milk', 'ink', 'milk'])) },
  { scene: studio('slate', 16, three(0.36, ['milk', 'rust', 'sky'])) },
  {
    scene: studio('clay', 17, [{ shape: 'bottle', glaze: 'milk', x: 0.34, y: 0.84, s: 0.52 }]),
    tall: true,
  },
  {
    scene: studio('sand', 18, [
      { shape: 'jug', glaze: 'moss', x: 0.33, y: 0.82, s: 0.46, sprig: true },
    ]),
    tall: true,
  },
  { scene: studio('bone', 19, [cup('coal', 0.7, 0.84, 0.5)]), format: 'TIFF' },
];

const shore = (light, seed, rest) => ({
  kind: 'coast',
  light,
  seed,
  ridges: 3,
  cover: 0.5,
  ...rest,
});

export const COAST = [
  shore('dawn', 11, { horizon: 0.52, ridges: 4, stones: 7, sun: [0.68, 0.86], disc: true }),
  shore('dawn', 31, { horizon: 0.6, ridges: 4, sun: [0.3, 0.9], disc: true, cover: 0.4 }),
  shore('noon', 12, { horizon: 0.44, stones: 12, sun: [0.3, 0.3] }),
  shore('noon', 32, { horizon: 0.38, stones: 16, sun: [0.7, 0.2], cover: 0.6 }),
  shore('noon', 42, { horizon: 0.62, ridges: 5, sun: [0.5, 0.2], cover: 0.35 }),
  shore('storm', 13, { horizon: 0.6, stones: 4, sun: [0.5, 0.7], cover: 0.85 }),
  shore('storm', 33, { horizon: 0.5, stones: 10, sun: [0.25, 0.7], cover: 0.9 }),
  shore('storm', 43, { horizon: 0.7, ridges: 4, sun: [0.75, 0.6], cover: 0.75 }),
  shore('dusk', 14, { horizon: 0.56, ridges: 4, sun: [0.4, 0.92], disc: true }),
  shore('dusk', 34, { horizon: 0.48, stones: 8, sun: [0.62, 0.95] }),
  shore('dusk', 44, { horizon: 0.66, ridges: 5, sun: [0.55, 0.96], cover: 0.65 }),
  shore('dawn', 54, { horizon: 0.42, stones: 14, sun: [0.8, 0.8] }),
];

const house = (view, hour, color, seed, rest) => ({
  kind: 'facade',
  view,
  hour,
  color,
  seed,
  columns: 6,
  rows: 8,
  ...rest,
});

export const HOUSES = [
  house('corner', 'morning', '#d8cdbc', 21, { shadow: 0.8, balcony: true }),
  house('front', 'evening', '#8a5a44', 22, { columns: 8, rows: 6, shift: true }),
  house('up', 'morning', '#c3c8cc', 23, { rows: 14 }),
  house('side', 'grey', '#a56a4c', 24, { columns: 14, rows: 6, balcony: true, shadow: 0.9 }),
  house('front', 'morning', '#cfd3cf', 25, { columns: 7, rows: 5, shadow: 0.7, balcony: true }),
  house('corner', 'evening', '#9aa3ab', 26, { rows: 9 }),
  house('up', 'evening', '#a4604a', 27, { rows: 12, balcony: true }),
  house('side', 'morning', '#ddd3c2', 28, { columns: 16, rows: 7, shift: true, shadow: 0.75 }),
  house('front', 'grey', '#6f7a80', 29, { columns: 10, rows: 7 }),
  house('up', 'grey', '#d9d2c6', 30, { columns: 5, rows: 16, balcony: true }),
];
