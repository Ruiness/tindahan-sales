// Photo reader for the notebook page.
// Step 1: this is a stub. No AI runs and nothing is sent over the internet.
//
// Step 2 connects the online AI model here:
//   1. The Scan photo button calls readPagePhoto(file) with one photo.
//   2. The model returns lines like { rawText, name, count, price, confidence, unsure }.
//   3. The app checks those lines against the saved price list (store.js).
//   4. The app asks a small yes/no question only for unsure lines.
//   5. The user confirms, and the day is saved as a normal day with source: 'scan'.
//
// Keep the function names below. The UI checks isReaderAvailable() before it
// calls readPagePhoto(), so the "Coming soon" message goes away as soon as
// isReaderAvailable() returns true.

export const READER_STATUS = 'coming-soon';

export function isReaderAvailable() {
  return false;
}

/**
 * Read one photo of a notebook page.
 * @param {File|Blob} _file Photo of the page.
 * @returns {Promise<{ lines: Array<{ rawText: string, name: string|null, count: number|null, price: number|null, confidence: number, unsure: boolean }> }>}
 */
export async function readPagePhoto(_file) {
  throw new Error('The photo reader is coming soon.');
}
