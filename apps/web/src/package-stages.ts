import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { PackageResponse } from '@proanima/arkvory-contracts';
import { downloadCell, openName } from './artifact-row.js';
import { tile } from './file-kind.js';
import { stageTag, tag, tagLine } from './tags.js';

export function packageRow(
  item: PackageResponse,
  open: () => void,
  download: (() => void) | undefined,
): HTMLTableRowElement {
  const row = document.createElement('tr');
  row.className = 'row-link';
  const link = openName(`package-name-${item.artifactId}`, item.name, open);
  const main = document.createElement('div');
  main.className = 'with-tile';
  main.append(tile('package'), link);
  const name = document.createElement('td');
  name.append(main);
  const group = document.createElement('td');
  group.className = 'package-group';
  // An empty group leaves the cell empty: on a phone such a cell takes no line.
  if (item.group) {
    const text = document.createElement('bdi');
    text.textContent = item.group;
    group.append(text);
  }
  const version = document.createElement('td');
  version.className = 'package-version';
  const number = tag(item.version);
  number.classList.add('pa-tag--mono');
  version.append(number);
  const stages = document.createElement('td');
  stages.className = 'package-stages';
  stages.dataset['artifactId'] = item.artifactId;
  row.append(name, group, version, stages, downloadCell(link.id, download));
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
      const stages = byArtifact.get(cell.dataset['artifactId'] ?? '') ?? [];
      if (stages.length) cell.replaceChildren(tagLine(...stages.map(stageTag)));
      else cell.replaceChildren();
    }
  }
}
