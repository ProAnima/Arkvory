/**
 * Tags of ProAnima Brand (component Tags). A stage of a delivery channel keeps one colour in every
 * product of the studio, so `release` looks the same here, in the hub and in a report. Any other
 * stage gets the last colour of the set, and a label that is not a channel stays neutral.
 */
const CHANNELS: ReadonlyMap<string, string> = new Map([
  ['release', '4'],
  ['stable', '4'],
  ['candidate', '2'],
  ['rc', '2'],
  ['beta', '3'],
  ['nightly', '7'],
  ['test', '1'],
  ['staging', '6'],
  ['canary', '5'],
  ['deprecated', '0'],
]);
const OTHER_STAGE = '8';

export function tag(text: string): HTMLSpanElement {
  const result = document.createElement('span');
  result.className = 'pa-tag';
  // A name in Latin keeps its order between Arabic words.
  result.dir = 'auto';
  result.textContent = text;
  return result;
}

function coloured(text: string, series: string | undefined): HTMLSpanElement {
  const result = tag(text);
  if (series) result.dataset['series'] = series;
  return result;
}

export function stageTag(stage: string): HTMLSpanElement {
  return coloured(stage, CHANNELS.get(stage.toLowerCase()) ?? OTHER_STAGE);
}

export function labelTag(label: string): HTMLSpanElement {
  return coloured(label, CHANNELS.get(label.toLowerCase()));
}

/** Tags in one line; the line wraps, a tag does not break. */
export function tagLine(...tags: readonly Node[]): HTMLSpanElement {
  const line = document.createElement('span');
  line.className = 'tags';
  line.append(...tags);
  return line;
}
