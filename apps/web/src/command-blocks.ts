import { copyText } from './dom.js';
import { message } from './i18n.js';

const CONFIRMED_MS = 2000;

/** Every block of commands gets a button that copies it whole. */
export function initializeCommandBlocks() {
  for (const code of document.querySelectorAll<HTMLElement>('main pre > code')) {
    const commands = code.parentElement;
    if (!commands) continue;
    const block = document.createElement('div');
    block.className = 'command-block';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'ghost';
    message(copy, 'copyCommands');
    let confirmed: ReturnType<typeof setTimeout> | undefined;
    copy.onclick = () => {
      copyText(code.textContent).then(
        () => {
          message(copy, 'commandsCopied');
          clearTimeout(confirmed);
          confirmed = setTimeout(() => {
            message(copy, 'copyCommands');
          }, CONFIRMED_MS);
        },
        // Without the clipboard the text is selected: Ctrl+C is what is left to press.
        () => getSelection()?.selectAllChildren(code),
      );
    };
    commands.replaceWith(block);
    block.append(commands, copy);
  }
}
