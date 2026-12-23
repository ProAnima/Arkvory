/** Houses of a new quarter: planes in perspective, windows with reflections, one shadow. */
import { blend, clamp, css, field, gradient, noise, random, rgb, shade, spot } from './tools.js';

const HOUR = {
  morning: { top: '#6fa0c8', low: '#dfe8ea', warm: '#fff0d6', lit: 0.02, dark: 0.16 },
  evening: { top: '#33426b', low: '#e0a184', warm: '#ffd9a6', lit: 0.34, dark: 0.34 },
  grey: { top: '#8c98a3', low: '#cfd5d8', warm: '#f3f4f2', lit: 0.1, dark: 0.1 },
};

/** Projects the unit square onto four corners with true perspective. */
function plane([a, b, c, d]) {
  const dx1 = b[0] - c[0];
  const dx2 = d[0] - c[0];
  const dx3 = a[0] - b[0] + c[0] - d[0];
  const dy1 = b[1] - c[1];
  const dy2 = d[1] - c[1];
  const dy3 = a[1] - b[1] + c[1] - d[1];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const k = (dx1 * dy3 - dx3 * dy1) / det;
  const m = [b[0] - a[0] + g * b[0], d[0] - a[0] + k * d[0], a[0]];
  const n = [b[1] - a[1] + g * b[1], d[1] - a[1] + k * d[1], a[1]];
  return (u, v) => {
    const w = g * u + k * v + 1;
    return [(m[0] * u + m[1] * v + m[2]) / w, (n[0] * u + n[1] * v + n[2]) / w];
  };
}

function quad(context, at, u0, v0, u1, v1, fill) {
  context.beginPath();
  context.moveTo(...at(u0, v0));
  context.lineTo(...at(u1, v0));
  context.lineTo(...at(u1, v1));
  context.lineTo(...at(u0, v1));
  context.closePath();
  context.fillStyle = fill;
  context.fill();
}

function windowAt(context, at, cell, hour, next) {
  const { u, v, w, h } = cell;
  const glow = next() < hour.lit;
  const [x0, y0] = at(u, v);
  const [x1, y1] = at(u + w, v + h);
  const sky = blend(hour.low, hour.top, next() * 0.8);
  const glass = glow
    ? [
        [0, css(shade(hour.warm, 0.1))],
        [1, css(blend(hour.warm, [150, 90, 50], 0.45))],
      ]
    : [
        [0, css(shade(sky, -0.5))],
        [0.45, css(shade(sky, -0.22))],
        [0.55, css(shade(sky, -0.64))],
        [1, css(shade(sky, -0.74))],
      ];
  quad(
    context,
    at,
    u - w * 0.05,
    v - h * 0.04,
    u + w * 1.05,
    v + h * 1.06,
    css([24, 26, 32], 0.55),
  );
  quad(context, at, u, v, u + w, v + h, gradient(context, [x0, y0], [x1, y1], glass));
  if (!glow && next() > 0.62)
    quad(context, at, u, v, u + w, v + h * (0.2 + next() * 0.4), css([226, 222, 212], 0.72));
  quad(context, at, u + w * 0.485, v, u + w * 0.515, v + h, css([30, 32, 38], 0.9));
}

function wall(context, corners, look, hour, seed) {
  const at = plane(corners);
  const next = random(seed);
  const color = rgb(look.color);
  quad(
    context,
    at,
    0,
    0,
    1,
    1,
    gradient(context, corners[0], corners[2], [
      [0, css(shade(color, look.light + 0.06))],
      [1, css(shade(color, look.light - 0.16))],
    ]),
  );
  const { columns, rows } = look;
  for (let row = 0; row < rows; row++) {
    const v = row / rows;
    quad(context, at, 0, v, 1, v + 0.07 / rows, css(shade(color, look.light + 0.22), 0.85));
    quad(context, at, 0, v + 0.07 / rows, 1, v + 0.13 / rows, css([10, 10, 16], 0.32));
    for (let column = 0; column < columns; column++) {
      const cell = {
        u: (column + (look.shift && row % 2 ? 0.3 : 0.18)) / columns,
        v: (row + 0.28) / rows,
        w: 0.56 / columns,
        h: 0.56 / rows,
      };
      windowAt(context, at, cell, hour, next);
      if (look.balcony && (column + row * 2) % 3 === 0) balcony(context, at, cell, color);
    }
  }
  if (look.shadow) {
    context.beginPath();
    context.moveTo(...at(0, look.shadow));
    context.lineTo(...at(1, look.shadow - 0.34));
    context.lineTo(...at(1, 1));
    context.lineTo(...at(0, 1));
    context.closePath();
    context.fillStyle = css([18, 24, 44], 0.46);
    context.fill();
  }
}

function balcony(context, at, { u, v, w, h }, color) {
  quad(context, at, u - w * 0.16, v + h * 0.62, u + w * 1.16, v + h * 1.12, css([12, 14, 20], 0.5));
  quad(
    context,
    at,
    u - w * 0.2,
    v + h * 0.56,
    u + w * 1.12,
    v + h * 1.04,
    css(shade(color, 0.3), 0.96),
  );
}

function sky(context, aspect, hour, seed) {
  context.fillStyle = gradient(
    context,
    [0, 0],
    [0, 1],
    [
      [0, css(hour.top)],
      [1, css(hour.low)],
    ],
  );
  context.fillRect(0, 0, aspect, 1);
  const cloud = noise(seed + 41);
  field(context, [0, 0, aspect, 1], [160, 100], (x, y) => {
    const value = cloud(x * 4, y * 6, 5);
    return [...blend(hour.low, [255, 255, 255], 0.6), clamp((value - 0.52) * 3) * 0.55];
  });
}

const VIEWS = {
  /** Two walls meeting at a corner. */
  corner: (a) => [
    [
      [a * 0.02, 0.3],
      [a * 0.52, -0.06],
      [a * 0.52, 1.24],
      [a * 0.02, 1.06],
    ],
    [
      [a * 0.52, -0.06],
      [a * 1.02, 0.34],
      [a * 1.02, 1.08],
      [a * 0.52, 1.24],
    ],
  ],
  /** Straight at the wall, no sky. */
  front: (a) => [
    [
      [-0.04, -0.05],
      [a + 0.04, -0.03],
      [a + 0.05, 1.04],
      [-0.05, 1.05],
    ],
  ],
  /** From the foot of the house upwards. */
  up: (a) => [
    [
      [a * 0.36, 0.06],
      [a * 0.6, 0.02],
      [a * 0.86, 1.2],
      [a * -0.08, 1.2],
    ],
    [
      [a * 0.6, 0.02],
      [a * 0.7, 0.12],
      [a * 1.3, 1.2],
      [a * 0.86, 1.2],
    ],
  ],
  /** One long wall leaving to the right. */
  side: (a) => [
    [
      [a * -0.02, -0.12],
      [a * 0.94, 0.36],
      [a * 0.94, 1.04],
      [a * -0.02, 1.24],
    ],
  ],
};

/** `frame` — { view, hour, color, columns, rows, seed, … }. */
export function facade(context, aspect, scale, frame) {
  const hour = { ...HOUR[frame.hour] };
  for (const name of ['top', 'low', 'warm']) hour[name] = rgb(hour[name]);
  sky(context, aspect, hour, frame.seed);
  VIEWS[frame.view](aspect).forEach((corners, index) => {
    const look = {
      ...frame,
      light: index ? -hour.dark - 0.12 : 0.04,
      columns: index ? Math.max(2, Math.round(frame.columns * 0.7)) : frame.columns,
      shadow: index ? 0 : frame.shadow,
    };
    wall(context, corners, look, hour, frame.seed + index);
  });
  spot(context, aspect * 0.12, 0.05, aspect * 0.7, 0.7, hour.warm, 0.24);
}
