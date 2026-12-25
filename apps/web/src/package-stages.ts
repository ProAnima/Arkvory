import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { PackageResponse } from '@proanima/arkvory-contracts';
import { supportsDownloads } from './download-picker.js';
import { message } from './i18n.js';

export function packageRow(
  item: PackageResponse,
  open: () => void,
  download: (() => void) | undefined,
): HTMLTableRowElement {
  const row = document.createElement('tr');
  const name = document.createElement('td');
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'link-button';
  link.textContent = item.name;
  link.id = `package-name-${item.artifactId}`;
  link.onclick = open;
  name.append(link);
  row.append(name);
  for (const value of [item.group, item.version]) {
    const cell = document.createElement('td');
    // `1.5.0-rc.1` keeps its order between Arabic words; an empty group leaves the cell empty.
    const text = document.createElement('bdi');
    text.textContent = value;
    if (value) cell.append(text);
    row.append(cell);
  }
  const stages = document.createElement('td');
  stages.className = 'package-stages';
  stages.dataset['artifactId'] = item.artifactId;
  const action = document.createElement('td');
  if (download) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary small';
    message(button, 'download');
    button.disabled = !supportsDownloads();
    button.setAttribute('aria-describedby', link.id);
    button.onclick = download;
    action.append(button);
  }
  row.append(stages, action);
  return row;
}

/** One request per 100 rows; without artifact.list the column simply stays empty. */
export async function decorateStages(
  client: ArkvoryClient,
  repository: string,
  rows: HTMLTableSectionElement,
): Promise<void> {
  const cells = [...rows.querySelectorAll<HTMLTableCellElement>('td.package-stages')];
  for (let start = 0; start < cells.length; start += 100) {
    const chunk = cells.slice(start, start + 100);
    const ids = chunk.map((cell) => cell.dataset['artifactId'] ?? '').filter(Boolean);
    if (!ids.length) continue;
    const byArtifact = new Map<string, string[]>();
    let after: string | undefined;
    do {
      const page = await client.promotions.staged(repository, { ids, ...(after ? { after } : {}) });
      for (const entry of page.items)
        byArtifact.set(entry.artifactId, [
          ...(byArtifact.get(entry.artifactId) ?? []),
          entry.stage,
        ]);
      after = page.next ?? undefined;
    } while (after);
    for (const cell of chunk) {
      const list = document.createElement('div');
      list.className = 'package-stage-list';
      for (const stage of byArtifact.get(cell.dataset['artifactId'] ?? '') ?? []) {
        const chip = document.createElement('span');
        chip.className = 'badge stage-badge';
        chip.textContent = stage;
        list.append(chip);
      }
      cell.replaceChildren(list);
    }
  }
}
