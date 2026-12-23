/** Randomness, noise and colour for the drawn «photographs». Same seed, same picture. */
export function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** Value noise with octaves over a lattice of the given seed, 0…1. */
export function noise(seed) {
  const next = random(seed);
  const lattice = Float32Array.from({ length: 4096 }, next);
  const at = (x, y) => lattice[((x & 63) + ((y & 63) << 6)) & 4095];
  const plain = (x, y) => {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const u = smooth(x - left);
    const v = smooth(y - top);
    return mix(
      mix(at(left, top), at(left + 1, top), u),
      mix(at(left, top + 1), at(left + 1, top + 1), u),
      v,
    );
  };
  return (x, y = 0, octaves = 4) => {
    let sum = 0;
    let weight = 0.5;
    let total = 0;
    for (let octave = 0; octave < octaves; octave++) {
      const scale = 2 ** octave;
      sum += weight * plain(x * scale + octave * 17, y * scale + octave * 31);
      total += weight;
      weight /= 2;
    }
    return sum / total;
  };
}

/** Colours are [r, g, b] while they are mixed and strings when they are painted. */
export const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
export const blend = (a, b, t) => a.map((channel, index) => mix(channel, b[index], t));
export const shade = (color, amount) =>
  blend(color, amount < 0 ? [6, 6, 10] : [255, 252, 246], Math.abs(amount));
export const css = (color, alpha = 1) =>
  `rgba(${color.map((channel) => Math.round(channel)).join(',')},${alpha})`;

export function gradient(context, from, to, stops) {
  const fill = context.createLinearGradient(...from, ...to);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  return fill;
}

/** A soft round spot: light, haze, shadow. */
export function spot(context, x, y, rx, ry, color, alpha, core = 0) {
  context.save();
  context.translate(x, y);
  context.scale(rx, ry);
  const fill = context.createRadialGradient(0, 0, core, 0, 0, 1);
  fill.addColorStop(0, css(color, alpha));
  fill.addColorStop(0.45, css(color, alpha * 0.55));
  fill.addColorStop(1, css(color, 0));
  context.fillStyle = fill;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

/** Paints a small bitmap computed per pixel and stretches it: clouds, water, plaster. */
export function field(context, box, [columns, rows], pixel) {
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const small = canvas.getContext('2d');
  const image = small.createImageData(columns, rows);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) {
      const [r, g, b, a] = pixel(x / columns, y / rows);
      const at = (y * columns + x) * 4;
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = a * 255;
    }
  small.putImageData(image, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, ...box);
}
