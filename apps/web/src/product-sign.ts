const SVG = 'http://www.w3.org/2000/svg';
/** The sign of Arkvory on the brand's canvas of 1024: three layers, the lowest first. */
const LAYERS = [
  'M248 640 512 784 776 640',
  'M248 520 512 664 776 520',
  'M512 248 776 392 512 536 248 392Z',
];

function part(name: string, attributes: Readonly<Record<string, string>>) {
  const result = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, value);
  return result;
}

/**
 * The living sign of an empty screen (ProAnima Brand, ProductSigns): the layers come down one on
 * another and the core closes the stack. The scene is in data.css and plays when the screen opens.
 */
export function initializeProductSigns() {
  for (const place of document.querySelectorAll<HTMLElement>('[data-sign]'))
    place.replaceChildren(drawing());
}

function drawing() {
  const sign = part('svg', { viewBox: '0 0 1024 1024', class: 'sign', focusable: 'false' });
  sign.append(
    ...LAYERS.map((d) => part('path', { d, class: 'sign-layer' })),
    part('circle', { cx: '512', cy: '392', r: '76', class: 'sign-core' }),
  );
  return sign;
}

/** The same sign for an empty list that is built by code. */
export function emptyVisual() {
  const place = document.createElement('span');
  place.className = 'empty-visual';
  place.setAttribute('aria-hidden', 'true');
  place.append(drawing());
  return place;
}
