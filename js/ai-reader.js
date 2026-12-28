// Photo reader for the notebook page.
// Step 2: the browser sends one downscaled photo to Google Gemini with the
// key that the user saved in Settings. Matching and questions happen in scan.js.
import { preparePhoto } from './photo.js';
import { requestPageRead, ReaderError } from './gemini.js';

export const READER_STATUS = 'ready';

export function isReaderAvailable() {
  return true;
}

/**
 * Read one photo of a notebook page.
 * @param {File|Blob} file Photo picked from camera or gallery.
 * @param {{ apiKey: string, fetchImpl?: typeof fetch, signal?: AbortSignal, onRetry?: (attempt: number, total: number) => void }} options
 * @returns {Promise<{ photo: { dataUrl: string, base64: string, mimeType: string, width: number, height: number }, text: string }>}
 */
export async function readPagePhoto(file, { apiKey, fetchImpl = fetch, signal = undefined, onRetry = undefined } = {}) {
  if (!String(apiKey || '').trim()) throw new ReaderError('no-key', 'Add your key in Settings first.');
  const photo = await preparePhoto(file);
  const text = await requestPageRead({ apiKey, photo, fetchImpl, signal, onRetry });
  return { photo, text };
}
