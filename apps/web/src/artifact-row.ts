import type { ArtifactSearchItemResponse } from '@proanima/arkvory-contracts';
import { supportsDownloads } from './download-picker.js';
import { fileIcon, tile } from './file-kind.js';
import { bytesMessage, dateMessage, message } from './i18n.js';
import { labelledCell } from './management-dom.js';
import type { MessageKey } from './messages.js';
import { labelTag, stageTag, tagLine } from './tags.js';

export interface ArtifactRowActions {
  readonly open: () => void;
  /** Absent when the credential may not read the content. */
  readonly download: (() => void) | undefined;
}

function hiddenLabel(key: MessageKey): HTMLSpanElement {
  const label = document.createElement('span');
  label.className = 'sr-only';
  message(label, key);
  return label;
}

/** Stages first, then the labels; a label that repeats a stage says nothing new. */
function tags({ stages, labels }: ArtifactSearchItemResponse): HTMLSpanElement | null {
  const others = labels.filter((label) => !stages.includes(label));
  if (!stages.length && !others.length) return null;
  const line = tagLine();
  line.classList.add('artifact-tags');
  if (stages.length) {
    line.append(hiddenLabel('stagesTitle'));
    for (const stage of stages) {
      const chip = stageTag(stage);
      chip.classList.add('artifact-stage');
      line.append(chip);
    }
  }
  if (others.length) line.append(hiddenLabel('labels'), ...others.map(labelTag));
  return line;
}

/** The name of a row: it opens the thing, and a press anywhere on the row does the same. */
export function openName(id: string, name: string, open: () => void): HTMLButtonElement {
  const result = document.createElement('button');
  result.type = 'button';
  result.id = id;
  result.className = 'link-button row-open';
  result.textContent = name;
  result.onclick = open;
  return result;
}

/** The end of a row: the icon that saves the file, described by the name it belongs to. */
export function downloadCell(describedBy: string, download: (() => void) | undefined) {
  const cell = document.createElement('td');
  const controls = document.createElement('div');
  controls.className = 'row-actions';
  if (download) {
    const button = document.createElement('button');
    message(button, 'download');
    button.type = 'button';
    button.className = 'ghost small';
    button.disabled = !supportsDownloads();
    button.setAttribute('aria-describedby', describedBy);
    button.onclick = download;
    controls.append(button);
  }
  cell.append(controls);
  return cell;
}

export function artifactRow(
  item: ArtifactSearchItemResponse,
  actions: ArtifactRowActions,
): HTMLTableRowElement {
  const row = document.createElement('tr');
  row.className = 'row-link';
  const filename = openName(`artifact-name-${item.id}`, item.name, actions.open);
  filename.classList.add('artifact-name');
  const words = document.createElement('div');
  words.className = 'artifact-line';
  const marks = tags(item);
  words.append(filename, ...(marks ? [marks] : []));
  const main = document.createElement('div');
  main.className = 'with-tile';
  main.append(tile(fileIcon(item.name)), words);
  const name = document.createElement('td');
  name.append(main);
  const size = labelledCell('catalogSizeLabel', (value) => {
    bytesMessage(value, item.size);
  });
  size.className = 'num artifact-size';
  const { publishedAt } = item;
  const published = labelledCell('catalogPublishedLabel', (value) => {
    if (!publishedAt) return;
    const time = document.createElement('time');
    time.dateTime = publishedAt;
    dateMessage(time, publishedAt);
    value.append(time);
  });
  published.className = 'artifact-date';
  row.append(name, size, published, downloadCell(filename.id, actions.download));
  return row;
}
