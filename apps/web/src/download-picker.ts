import { UiError } from './feedback.js';
declare global {
  interface Window {
    showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
  }
}
/** Used before offering a download and again within the file picker gesture. */
export function supportsDownloads() {
  const browser: { storage?: { getDirectory?: unknown }; locks?: { request?: unknown } } =
    navigator;
  try {
    return (
      typeof window.showSaveFilePicker === 'function' &&
      typeof browser.storage?.getDirectory === 'function' &&
      typeof browser.locks?.request === 'function'
    );
  } catch {
    // A restricted browser can deny access even to the storage or locks property.
    return false;
  }
}
export async function chooseDestination(name: string) {
  if (!supportsDownloads() || !window.showSaveFilePicker) throw new UiError('saveUnsupported');
  try {
    // Keep the picker in the user's gesture; cancellation is not a failed download.
    return await window.showSaveFilePicker({ suggestedName: name });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return undefined;
    throw error;
  }
}
