/** «Develops» a drawn frame: format, exposure, focus, tone and grain; keeps ready pictures. */
import { ceramics } from './ceramics.js';
import { coast } from './coast.js';
import { facade } from './facade.js';
import { random } from './tools.js';

const SCENES = { ceramics, coast, facade };
const ready = new Map();

function grain(context, width, height) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 160;
  const small = tile.getContext('2d');
  const image = small.createImageData(160, 160);
  const next = random(7);
  for (let at = 0; at < image.data.length; at += 4) {
    const value = next() * 255;
    image.data[at] = image.data[at + 1] = image.data[at + 2] = value;
    image.data[at + 3] = 255;
  }
  small.putImageData(image, 0, 0);
  context.globalAlpha = 0.055;
  context.globalCompositeOperation = 'overlay';
  context.fillStyle = context.createPattern(tile, 'repeat');
  context.fillRect(0, 0, width, height);
}

function wash(context, width, height, mode, color, alpha) {
  context.globalCompositeOperation = mode;
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
}

/** What a second version of a photo looks like: warmer, brighter, a stronger contrast. */
const TONES = {
  warm: [
    ['soft-light', '#ffb066', 0.42],
    ['screen', '#3a2a1c', 0.4],
  ],
  cool: [
    ['soft-light', '#5f8fd0', 0.4],
    ['multiply', '#dfe8f4', 0.6],
  ],
  mono: [
    ['saturation', '#808080', 1],
    ['soft-light', '#b8b8b8', 0.4],
  ],
  over: [
    ['screen', '#b9b2a6', 0.9],
    ['lighter', '#4a4640', 0.8],
  ],
  under: [['multiply', '#4b4d58', 0.9]],
};

function draw(photo, look, width) {
  const aspect = photo.width / photo.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(width / aspect);
  const context = canvas.getContext('2d');
  const scale = canvas.height;
  context.save();
  context.scale(scale, scale);
  SCENES[photo.scene.kind](context, aspect, scale, photo.scene);
  context.restore();
  if (photo.blurred) {
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const soft = copy.getContext('2d');
    soft.filter = `blur(${(scale * 0.004).toFixed(1)}px)`;
    soft.drawImage(canvas, 0, 0);
    context.drawImage(copy, 0, 0);
  }
  for (const [mode, color, alpha] of TONES[look] ?? [])
    wash(context, canvas.width, canvas.height, mode, color, alpha);
  context.globalCompositeOperation = 'multiply';
  context.globalAlpha = 0.5;
  const edge = context.createRadialGradient(
    canvas.width / 2,
    canvas.height / 2,
    canvas.height * 0.35,
    canvas.width / 2,
    canvas.height / 2,
    canvas.width * 0.72,
  );
  edge.addColorStop(0, '#ffffff');
  edge.addColorStop(1, '#8a8690');
  context.fillStyle = edge;
  context.fillRect(0, 0, canvas.width, canvas.height);
  grain(context, canvas.width, canvas.height);
  return canvas;
}

/** The address of a ready picture, or undefined while `done` waits for it. */
export function picture(photo, version, width, done) {
  const look = photo.versions.find((item) => item.number === version)?.look;
  const key = `${photo.id}@${look ?? 'plain'}@${width}`;
  const known = ready.get(key);
  if (typeof known === 'string') return known;
  if (known) known.push(done);
  else {
    ready.set(key, [done]);
    setTimeout(() => {
      draw(photo, look, width).toBlob(
        (blob) => {
          const waiting = ready.get(key);
          ready.set(key, URL.createObjectURL(blob));
          for (const tell of waiting) tell();
        },
        'image/jpeg',
        0.88,
      );
    });
  }
  return undefined;
}
