// Small offline helpers for the photo reader.
// Only the AI photo reader needs the internet. Saved days, prices, history and backups work offline.

export const OFFLINE_SCAN_MESSAGE = 'No internet. Connect to Wi-Fi or data to read the photo.';
export const OFFLINE_PHOTO_KEPT = 'Your photo is kept. Tap Try again when you are connected.';
export const OFFLINE_SAVED_OK = 'Your saved days still work. Only the photo reader needs internet.';

// navigator.onLine is false when the phone has no connection. A missing value means "probably online".
export function isOffline(nav) {
  return !!nav && nav.onLine === false;
}
