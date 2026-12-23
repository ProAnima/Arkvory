/** A northern shore: sky with clouds, ridges in haze, water, stones. */
import { blend, clamp, css, field, gradient, noise, random, rgb, shade, spot } from './tools.js';

const LIGHT = {
  dawn: { top: '#5f7396', low: '#f0b793', sea: '#6d7f95', land: '#3d4759', sun: '#ffe1b8' },
  noon: { top: '#5b8fb9', low: '#d7e4e8', sea: '#4f7f92', land: '#41574f', sun: '#ffffff' },
  storm: { top: '#454f5c', low: '#a8b0b2', sea: '#4c5a62', land: '#2e3539', sun: '#e8ecec' },
  dusk: { top: '#28304f', low: '#d9785b', sea: '#3e4460', land: '#1b2033', sun: '#ffc890' },
};

function sky(context, aspect, horizon, light, seed, cover) {
  context.fillStyle = gradient(
    context,
    [0, 0],
    [0, horizon],
    [
      [0, css(light.top)],
      [0.62, css(blend(light.top, light.low, 0.55))],
      [1, css(light.low)],
    ],
  );
  context.fillRect(0, 0, aspect, horizon);
  const cloud = noise(seed + 3);
  field(context, [0, 0, aspect, horizon], [240, 110], (x, y) => {
    const depth = 1 / (1.15 - y);
    const value = cloud(x * 5 * aspect * 0.5 + depth, y * 7 * depth * 0.5, 5);
    const alpha = clamp((value - (1 - cover) * 0.72) * 3.2) * (0.25 + 0.75 * (1 - y) ** 0.4);
    const lit = cloud(x * 5 * aspect * 0.5 + depth - 0.14, y * 7 * depth * 0.5 - 0.1, 4);
    const tone = blend(
      blend(light.top, [60, 66, 80], 0.35),
      blend(light.low, [255, 255, 255], 0.55),
      clamp(0.5 + (value - lit) * 4),
    );
    return [...tone, alpha * 0.9];
  });
}

function ridges(context, aspect, horizon, light, seed, amount) {
  const line = noise(seed + 11);
  for (let layer = 0; layer < amount; layer++) {
    const near = (layer + 1) / amount;
    const height = 0.05 + near * 0.15;
    const color = blend(light.low, light.land, 0.28 + near * 0.55);
    context.beginPath();
    context.moveTo(0, horizon + 0.01);
    for (let step = 0; step <= 160; step++) {
      const x = step / 160;
      const slope = near === 1 ? clamp(1.5 - x * 1.7) : 1;
      const rise = line(x * (2.2 + layer) + layer * 13, layer * 7, 5) * height * slope;
      context.lineTo(x * aspect, horizon + 0.01 - rise * 1.5);
    }
    context.lineTo(aspect, horizon + 0.01);
    context.closePath();
    context.fillStyle = gradient(
      context,
      [0, horizon - height * 1.4],
      [0, horizon],
      [
        [0, css(color)],
        [1, css(blend(color, light.low, 0.38))],
      ],
    );
    context.fill();
  }
}

function water(context, aspect, horizon, light, seed, sunX) {
  context.fillStyle = gradient(
    context,
    [0, horizon],
    [0, 1],
    [
      [0, css(blend(light.sea, light.low, 0.55))],
      [0.25, css(light.sea)],
      [1, css(shade(light.sea, -0.42))],
    ],
  );
  context.fillRect(0, horizon, aspect, 1 - horizon);
  const wave = noise(seed + 21);
  field(context, [0, horizon, aspect, 1 - horizon], [420, 200], (x, y) => {
    const far = 1 / (y + 0.05);
    const value = wave((x - 0.5) * aspect * far * 2.4 + 40, far * 6, 4);
    const glint = clamp(1 - Math.abs(x - sunX) * (4.4 - y * 2.4));
    const crest = clamp((value - 0.54) * 5);
    const hollow = clamp((0.46 - value) * 4);
    if (crest > hollow)
      return [...blend(light.low, light.sun, glint), crest * (0.22 + glint * 0.75)];
    return [...shade(light.sea, -0.6), hollow * 0.42];
  });
}

function stones(context, aspect, light, seed, amount) {
  const next = random(seed + 5);
  const rough = noise(seed + 31);
  const rocks = Array.from({ length: amount }, () => ({
    x: next() * aspect,
    y: 0.8 + next() * 0.24,
    s: 0.06 + next() ** 2 * 0.22,
    turn: next() * 60,
  })).sort((a, b) => a.y - b.y);
  for (const { x, y, s, turn } of rocks) {
    spot(context, x, y + s * 0.34, s * 1.5, s * 0.26, shade(light.sea, -0.8), 0.7);
    const edge = (angle) =>
      s * (0.7 + rough(turn + Math.cos(angle) * 1.3, Math.sin(angle) * 1.3, 4) * 0.62);
    context.beginPath();
    for (let step = 0; step <= 48; step++) {
      const angle = (step / 48) * Math.PI * 2;
      const r = edge(angle);
      context.lineTo(x + Math.cos(angle) * r * 1.3, y + Math.sin(angle) * r * 0.58);
    }
    context.closePath();
    context.save();
    context.clip();
    context.drawImage(stone(light, seed + turn), x - s * 1.6, y - s * 0.9, s * 3.2, s * 1.8);
    context.restore();
  }
}

function stone(light, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 110;
  canvas.height = 62;
  const rough = noise(seed);
  const dark = shade(light.land, -0.45);
  const lit = blend(shade(light.land, 0.3), light.low, 0.4);
  field(canvas.getContext('2d'), [0, 0, 110, 62], [110, 62], (x, y) => {
    const value = rough(x * 7, y * 9, 5) - rough(x * 7 + 0.3, y * 9 + 0.35, 5);
    return [...blend(dark, lit, clamp(0.72 - y * 0.95 + value * 2.6)), 1];
  });
  return canvas;
}

/** `frame` — { light, horizon, cover, ridges, stones, sun: [x, y], seed }. */
export function coast(context, aspect, scale, frame) {
  const light = Object.fromEntries(
    Object.entries(LIGHT[frame.light]).map(([name, color]) => [name, rgb(color)]),
  );
  const { horizon, seed } = frame;
  const [sunX, sunY] = frame.sun ?? [0.5, 0.8];
  sky(context, aspect, horizon, light, seed, frame.cover);
  const sun = [sunX * aspect, sunY * horizon];
  spot(context, ...sun, 0.7, 0.55, light.sun, 0.55);
  spot(context, ...sun, 0.16, 0.16, light.sun, 0.9);
  if (frame.disc) spot(context, ...sun, 0.045, 0.045, [255, 250, 236], 1, 0.7);
  ridges(context, aspect, horizon, light, seed, frame.ridges);
  water(context, aspect, horizon, light, seed, sunX);
  spot(context, aspect / 2, horizon, aspect * 0.8, 0.07, light.low, 0.5);
  if (frame.stones) stones(context, aspect, light, seed, frame.stones);
}
