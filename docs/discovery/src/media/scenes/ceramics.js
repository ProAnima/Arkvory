/** Studio frames of ceramics: a paper sweep, side light, turned vessels with glaze. */
import { blend, clamp, css, field, gradient, noise, random, rgb, shade, spot } from './tools.js';

const PAPER = {
  sand: ['#d9cbb8', '#c9b79f'],
  sage: ['#a9b3a2', '#929e8d'],
  clay: ['#c58d70', '#b0765a'],
  slate: ['#59616b', '#454c56'],
  bone: ['#e6e1d8', '#d3ccbf'],
};
const GLAZE = {
  milk: '#e9e2d3',
  ink: '#2f3a48',
  moss: '#6f7d5c',
  rust: '#a4553a',
  sky: '#8fa9b5',
  coal: '#2b2a2c',
};
const RAW_CLAY = '#b98d6b';

/** Radius of a vessel by height, bottom to top. Between the points the line is smooth. */
const SHAPES = {
  vase: { points: [0.3, 0.44, 0.5, 0.47, 0.34, 0.2, 0.15, 0.16, 0.2], height: 1, lip: 0.2 },
  bottle: { points: [0.26, 0.34, 0.36, 0.34, 0.24, 0.1, 0.08, 0.08, 0.1], height: 1.05, lip: 0.18 },
  cup: { points: [0.3, 0.4, 0.43, 0.44, 0.44, 0.44, 0.45], height: 0.72, lip: 0.24, handle: true },
  bowl: { points: [0.26, 0.42, 0.56, 0.66, 0.73, 0.77], height: 0.46, lip: 0.26 },
  jug: {
    points: [0.32, 0.43, 0.46, 0.42, 0.31, 0.25, 0.25, 0.29],
    height: 0.98,
    lip: 0.22,
    handle: true,
  },
};

function radius(points, t) {
  const at = clamp(t) * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(at));
  const [a, b, c, d] = [-1, 0, 1, 2].map(
    (step) => points[clamp(index + step, 0, points.length - 1)],
  );
  const u = at - index;
  return (
    0.5 *
    (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)
  );
}

/** Light across a cylinder: shadow edge, highlight on the left, reflected light on the right. */
function strip(color, gloss) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const context = canvas.getContext('2d');
  context.fillStyle = gradient(
    context,
    [0, 0],
    [256, 0],
    [
      [0, -0.42],
      [0.1, -0.14],
      [0.3, 0.2 + gloss * 0.12],
      [0.42, 0.08],
      [0.62, -0.18],
      [0.86, -0.56],
      [0.96, -0.5],
      [1, -0.36],
    ].map(([at, light]) => [at, css(shade(color, light))]),
  );
  context.fillRect(0, 0, 256, 1);
  return canvas;
}

function outline(context, shape, box) {
  const steps = 60;
  context.beginPath();
  for (let side = -1; side <= 1; side += 2)
    for (let step = 0; step <= steps; step++) {
      const t = side < 0 ? step / steps : 1 - step / steps;
      context.lineTo(box.x + side * radius(shape.points, t) * box.s, box.y - t * box.h);
    }
  context.closePath();
}

function turned(context, shape, box, color, gloss) {
  const image = strip(color, gloss);
  const slices = Math.ceil(box.h * box.scale);
  const step = box.h / slices;
  const foot = radius(shape.points, 0) * box.s;
  context.save();
  context.beginPath();
  context.ellipse(box.x, box.y, foot, foot * 0.2, 0, 0, Math.PI);
  context.clip();
  context.drawImage(image, box.x - foot, box.y - step, foot * 2, foot * 0.4);
  context.restore();
  for (let slice = 0; slice < slices; slice++) {
    const t = slice / slices;
    const r = radius(shape.points, t) * box.s;
    const slope = (radius(shape.points, t + 0.02) - radius(shape.points, t)) / 0.02;
    const top = box.y - (slice + 1) * step;
    context.drawImage(image, box.x - r, top, r * 2, step * 1.6);
    const tilt = clamp(-slope * 0.22, -0.22, 0.3);
    context.fillStyle = tilt > 0 ? css([255, 250, 240], tilt) : css([8, 8, 14], -tilt);
    context.fillRect(box.x - r, top, r * 2, step * 1.6);
  }
}

function speckles(context, box, next, amount, color) {
  for (let index = 0; index < amount; index++) {
    context.fillStyle = css(color, 0.12 + next() * 0.35);
    context.beginPath();
    const size = box.s * (0.003 + next() ** 3 * 0.012);
    context.arc(box.x + (next() - 0.5) * box.s * 1.6, box.y - next() * box.h, size, 0, 7);
    context.fill();
  }
}

function mouth(context, shape, box, color) {
  const r = radius(shape.points, 1) * box.s;
  const y = box.y - box.h;
  const ry = r * shape.lip * box.view;
  context.fillStyle = css(shade(color, 0.12));
  context.beginPath();
  context.ellipse(box.x, y, r, ry, 0, 0, 7);
  context.fill();
  context.fillStyle = gradient(
    context,
    [box.x - r, y],
    [box.x + r, y],
    [
      [0, css(shade(color, -0.74))],
      [0.5, css(shade(color, -0.52))],
      [1, css(shade(color, -0.16))],
    ],
  );
  context.beginPath();
  context.ellipse(box.x, y + ry * 0.06, r * 0.93, ry * 0.88, 0, 0, 7);
  context.fill();
}

function handle(context, shape, box, color) {
  const from = [box.x + radius(shape.points, 0.8) * box.s * 0.96, box.y - box.h * 0.82];
  const to = [box.x + radius(shape.points, 0.3) * box.s * 0.96, box.y - box.h * 0.28];
  const reach = box.s * 0.36;
  for (const [width, light, shift] of [
    [0.1, -0.5, 0],
    [0.07, -0.2, -0.006],
    [0.025, 0.12, -0.016],
  ]) {
    context.strokeStyle = css(shade(color, light));
    context.lineWidth = width * box.s;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(from[0], from[1] + shift * box.s);
    context.bezierCurveTo(
      from[0] + reach,
      from[1] - reach * 0.12 + shift * box.s,
      to[0] + reach,
      to[1] + reach * 0.1 + shift * box.s,
      to[0],
      to[1] + shift * box.s,
    );
    context.stroke();
  }
}

function sprig(context, box, next) {
  const leaf = rgb(next() > 0.5 ? '#7a7c4f' : '#8d6a45');
  for (let stem = 0; stem < 4; stem++) {
    const lean = (stem - 1.5) * 0.24 + (next() - 0.5) * 0.12;
    const length = box.s * (0.8 + next() * 0.55);
    const point = (t) => [
      box.x + lean * length * t * t + Math.sin(t * 3 + stem) * box.s * 0.02,
      box.y - box.h - length * t * (1 - Math.abs(lean) * 0.25 * t),
    ];
    context.strokeStyle = css(shade(leaf, -0.45));
    context.lineWidth = box.s * 0.009;
    context.beginPath();
    for (let step = 0; step <= 20; step++) context.lineTo(...point(step / 20));
    context.stroke();
    for (let step = 5; step <= 20; step++) {
      const [x, y] = point(step / 20);
      const side = step % 2 ? 1 : -1;
      context.fillStyle = css(shade(leaf, (next() - 0.6) * 0.5), 0.95);
      context.beginPath();
      const long = box.s * (0.05 + next() * 0.035);
      context.ellipse(x + side * long * 0.8, y - long * 0.4, long, long * 0.34, -side * 0.6, 0, 7);
      context.fill();
    }
  }
}

function vessel(context, item, scale, next, view) {
  const shape = SHAPES[item.shape];
  const box = { x: item.x, y: item.y, s: item.s, h: shape.height * item.s, scale, view };
  const color = rgb(GLAZE[item.glaze]);
  spot(
    context,
    box.x + box.s * 0.62,
    box.y + box.s * 0.02,
    box.s * 1.35,
    box.s * 0.2,
    [20, 14, 12],
    0.42,
  );
  spot(
    context,
    box.x + box.s * 0.06,
    box.y + box.s * 0.02,
    box.s * 0.56,
    box.s * 0.11,
    [14, 10, 10],
    0.75,
  );
  if (shape.handle) handle(context, shape, box, color);
  context.save();
  turned(context, shape, box, color, 1);
  outline(context, shape, box);
  context.clip();
  speckles(context, box, next, 150, item.glaze === 'coal' ? [210, 200, 190] : [60, 40, 28]);
  if (item.dipped) dip(context, shape, box, next);
  context.restore();
  const shine = gradient(
    context,
    [0, box.y - box.h],
    [0, box.y],
    [
      [0.05, css([255, 255, 255], 0)],
      [0.35, css([255, 255, 255], 0.5)],
      [0.8, css([255, 255, 255], 0)],
    ],
  );
  context.strokeStyle = shine;
  context.lineWidth = box.s * 0.022;
  context.lineCap = 'round';
  context.beginPath();
  for (let step = 4; step <= 50; step++) {
    const t = step / 60;
    context.lineTo(box.x - radius(shape.points, t) * box.s * 0.46, box.y - t * box.h);
  }
  context.stroke();
  mouth(context, shape, box, color);
  if (item.sprig) sprig(context, box, next);
}

/** The lower part left without glaze, with an uneven edge. */
function dip(context, shape, box, next) {
  const start = next() * 6;
  context.beginPath();
  context.moveTo(box.x - box.s, box.y + box.s);
  for (let step = 0; step <= 30; step++) {
    const u = step / 30;
    const wave = Math.sin(u * 7 + start) * 0.02 + Math.sin(u * 17 + start) * 0.01;
    const bend = 0.05 * Math.sin(u * Math.PI);
    context.lineTo(box.x + (u - 0.5) * 2 * box.s, box.y - box.h * (0.3 + wave - bend));
  }
  context.lineTo(box.x + box.s, box.y + box.s);
  context.closePath();
  context.clip();
  turned(context, shape, box, rgb(RAW_CLAY), 0);
}

function sweep(context, aspect, paper, seed) {
  const [wall, floor] = PAPER[paper].map(rgb);
  context.fillStyle = gradient(
    context,
    [0, 0],
    [0, 1],
    [
      [0, css(shade(wall, -0.18))],
      [0.5, css(wall)],
      [0.66, css(blend(wall, floor, 0.7))],
      [0.78, css(shade(floor, 0.1))],
      [1, css(shade(floor, -0.1))],
    ],
  );
  context.fillRect(0, 0, aspect, 1);
  spot(context, aspect * 0.24, 0.3, aspect * 0.62, 0.75, [255, 247, 232], 0.36);
  spot(context, aspect * 1.05, 0.2, aspect * 0.6, 0.9, [18, 14, 18], 0.42);
  const grain = noise(seed + 90);
  field(context, [0, 0, aspect, 1], [120, 80], (x, y) => {
    const value = grain(x * 9, y * 9, 3) - 0.5;
    return [value > 0 ? 255 : 0, value > 0 ? 250 : 0, value > 0 ? 240 : 10, Math.abs(value) * 0.09];
  });
}

/** Plates from above: circles inside circles, one light. */
function plates(context, aspect, frame) {
  frame.items.forEach((item) => {
    const color = rgb(GLAZE[item.glaze]);
    const { x, y, s } = item;
    spot(context, x + s * 0.2, y + s * 0.16, s * 1.28, s * 1.24, [16, 12, 12], 0.62, 0.55);
    for (const [part, light] of [
      [1, 0.02],
      [0.96, 0.14],
      [0.72, -0.2],
      [0.69, 0.04],
    ]) {
      const flip = part > 0.7 && part < 0.8 ? -1 : 1;
      context.fillStyle = gradient(
        context,
        [x - s * part * flip, y - s * part * flip],
        [x + s * part * flip, y + s * part * flip],
        [
          [0, css(shade(color, clamp(light + 0.24, -1, 1)))],
          [0.5, css(shade(color, light))],
          [1, css(shade(color, clamp(light - 0.28, -1, 1)))],
        ],
      );
      context.beginPath();
      context.arc(x, y, s * part, 0, 7);
      context.fill();
    }
    context.save();
    context.beginPath();
    context.arc(x, y, s, 0, 7);
    context.clip();
    speckles(
      context,
      { x, y: y + s, s: s * 1.3, h: s * 2 },
      random(frame.seed + x * 99),
      320,
      [70, 48, 34],
    );
    context.restore();
    spot(context, x - s * 0.34, y - s * 0.36, s * 0.34, s * 0.2, [255, 255, 255], 0.34);
  });
}

/** `frame` — { paper, view: 'side' | 'top', items, seed } in units of the frame height. */
export function ceramics(context, aspect, scale, frame) {
  const next = random(frame.seed);
  sweep(context, aspect, frame.paper, frame.seed);
  if (frame.view === 'top') plates(context, aspect, frame);
  else for (const item of frame.items) vessel(context, item, scale, next, frame.tilt ?? 1);
}
