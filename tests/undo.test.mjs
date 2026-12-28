import test from 'node:test';
import assert from 'node:assert/strict';
import { cloneDay, restoreDeletedLine, dayRemovedAfterDelete, isUndoExpired, UNDO_MS, UNDO_LABEL, UNDO_ACTION } from '../js/undo.js';
import { restoreDay } from '../js/store.js';

const day = () => ({
  date: '2026-12-28',
  items: [
    { id: 'line-1', name: 'Skyflakes', price: 8, count: 3, priceItemId: 'p1', sample: false },
    { id: 'line-2', name: 'Coke', price: 12, count: 2, priceItemId: 'p2', sample: false },
  ],
  sample: false,
  confirmed: true,
  source: 'scan',
  photoId: 'photo-1',
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:05:00.000Z',
});

test('undo: snapshot is a deep copy, and the deleted line restores the day exactly', () => {
  const before = day();
  const snap = cloneDay(before);
  snap.items[0].count = 99;
  assert.equal(before.items[0].count, 3, 'the snapshot does not share the original objects');

  const restored = restoreDeletedLine(cloneDay(before), 'line-2');
  assert.deepEqual(restored, day());
  assert.equal(restored.photoId, 'photo-1'); // same photo kept
  assert.deepEqual(restored.items.map((i) => i.id), ['line-1', 'line-2']); // same ids
  assert.equal(restored.createdAt, before.createdAt);
  assert.equal(restored.updatedAt, before.updatedAt);
});

test('undo: last line removed means the whole day is gone, and undo puts the whole day back', () => {
  assert.equal(dayRemovedAfterDelete(day(), 'line-1'), false);
  const oneLine = { ...day(), items: [day().items[0]] };
  assert.equal(dayRemovedAfterDelete(oneLine, 'line-1'), true);
  const restored = restoreDeletedLine(cloneDay(oneLine), 'line-1');
  assert.deepEqual(restored, oneLine);
  // a line that is not in the snapshot gives nothing back
  assert.equal(restoreDeletedLine(oneLine, 'line-2'), null);
  assert.equal(restoreDeletedLine(null, 'line-1'), null);
  assert.equal(restoreDeletedLine({ date: '2026-12-28' }, 'line-1'), null);
});

test('undo: the toast lasts 6 seconds and bad day records are refused', async () => {
  assert.equal(UNDO_LABEL, 'Deleted.');
  assert.equal(UNDO_ACTION, 'Undo');
  assert.equal(UNDO_MS, 6000);
  assert.equal(isUndoExpired(1000, 1000 + 5999), false);
  assert.equal(isUndoExpired(1000, 1000 + 6000), true);
  assert.equal(isUndoExpired(1000, 1000 + 9000, 6000), true);
  assert.equal(await restoreDay(null), null);
  assert.equal(await restoreDay({ date: 'bad', items: [{ id: 'x' }] }), null);
  assert.equal(await restoreDay({ date: '2026-12-28', items: [] }), null);
});
