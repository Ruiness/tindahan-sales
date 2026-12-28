// Undo for one delete (an item from a day, or a whole day when its last item goes).
// One undo at a time. Nothing is stored: the snapshot lives in memory until the toast ends.

export const UNDO_MS = 6000;
export const UNDO_LABEL = 'Deleted.';
export const UNDO_ACTION = 'Undo';

// Deep copy of a day record, taken just before the delete.
export function cloneDay(day) {
  if (!day) return null;
  return JSON.parse(JSON.stringify(day));
}

// The day record to put back. Null when there is nothing safe to restore.
export function restoreDeletedLine(snapshot, lineId) {
  if (!snapshot || !Array.isArray(snapshot.items)) return null;
  if (lineId && !snapshot.items.some((i) => i.id === lineId)) return null;
  return cloneDay(snapshot);
}

// True when the delete removes the last line, so the store drops the whole day.
export function dayRemovedAfterDelete(snapshot, lineId) {
  if (!snapshot || !Array.isArray(snapshot.items)) return false;
  return snapshot.items.filter((i) => i.id !== lineId).length === 0;
}

// The undo has expired when the toast has been on screen for the full time.
export function isUndoExpired(startedAt, now = Date.now(), ms = UNDO_MS) {
  return now - startedAt >= ms;
}
