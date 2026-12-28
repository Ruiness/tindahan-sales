import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackup,
  parseBackup,
  summarizeBackup,
  backupFileName,
  BACKUP_APP,
  BACKUP_KIND,
  BACKUP_VERSION,
  BACKUP_KEY_NOTE,
} from '../js/backup.js';

function sampleData() {
  return {
    days: [
      {
        date: '2026-12-27',
        items: [{ name: 'Tubig', price: 15, count: 3 }],
        total: 45,
        confirmed: true,
        sample: false,
        source: 'manual',
        photoId: null,
      },
      {
        date: '2026-12-28',
        items: [
          { name: 'Marlboro pula', price: 7, count: 5 },
          { name: 'Load 20', price: 20, count: 2 },
        ],
        total: 75,
        confirmed: true,
        sample: false,
        source: 'photo',
        photoId: 'p1',
      },
    ],
    priceItems: [
      { id: 'pi1', name: 'Tubig', price: 15, sample: false },
      { id: 'pi2', name: 'Marlboro pula', price: 7, sample: false },
    ],
    aliases: [
      { key: 'marlboro pula', raw: 'MARLBORO PULA', name: 'Marlboro pula', priceItemId: 'pi2' },
    ],
    photos: [
      {
        id: 'p1',
        date: '2026-12-28',
        dataUrl: 'data:image/jpeg;base64,AAAA',
        mimeType: 'image/jpeg',
        width: 900,
        height: 1200,
        createdAt: '2026-12-28T12:00:00.000Z',
      },
    ],
    meta: [
      { key: 'seeded', value: true, at: '2026-12-20T00:00:00.000Z' },
      { key: 'geminiKey', value: 'SECRET-KEY', at: '2026-12-21T00:00:00.000Z' },
    ],
  };
}

const NOW = new Date('2026-12-28T14:05:00.000Z');

test('backup: one file with every store, without the Google key', () => {
  const original = sampleData();
  const file = buildBackup(original, NOW);
  assert.equal(file.app, BACKUP_APP);
  assert.equal(file.kind, BACKUP_KIND);
  assert.equal(file.version, BACKUP_VERSION);
  assert.equal(file.exportedAt, NOW.toISOString());
  assert.match(file.note, /key is not in this file/i);
  assert.equal(file.note, BACKUP_KEY_NOTE);
  assert.deepEqual(file.data.days, original.days);
  assert.deepEqual(file.data.priceItems, original.priceItems);
  assert.deepEqual(file.data.aliases, original.aliases);
  assert.deepEqual(file.data.photos, original.photos);
  assert.deepEqual(file.data.meta, [{ key: 'seeded', value: true, at: '2026-12-20T00:00:00.000Z' }]);
  assert.ok(!JSON.stringify(file).includes('SECRET-KEY'), 'the key is never written');
  assert.ok(!JSON.stringify(file).includes('geminiKey'), 'no key record in the file');
  assert.equal(backupFileName(new Date(2026, 11, 28, 9, 0)), 'tindahan-backup-2026-12-28.json');
  assert.equal(backupFileName(new Date(2027, 0, 5, 9, 0)), 'tindahan-backup-2027-01-05.json');
});

test('backup: round trip through a JSON file keeps every record the same', () => {
  const original = sampleData();
  const text = JSON.stringify(buildBackup(original, NOW));
  const parsed = parseBackup(text);
  assert.equal(parsed.app, BACKUP_APP);
  assert.equal(parsed.kind, BACKUP_KIND);
  assert.equal(parsed.version, BACKUP_VERSION);
  assert.equal(parsed.exportedAt, NOW.toISOString());
  assert.equal(parsed.note, BACKUP_KEY_NOTE);
  assert.deepEqual(parsed.data.days, original.days);
  assert.deepEqual(parsed.data.priceItems, original.priceItems);
  assert.deepEqual(parsed.data.aliases, original.aliases);
  assert.deepEqual(parsed.data.photos, original.photos);
  assert.deepEqual(parsed.data.meta, [{ key: 'seeded', value: true, at: '2026-12-20T00:00:00.000Z' }]);
  assert.deepEqual(summarizeBackup(parsed), {
    days: 2,
    items: 3,
    photos: 1,
    priceItems: 2,
    aliases: 1,
    settings: 1,
    firstDate: '2026-12-27',
    lastDate: '2026-12-28',
    exportedAt: NOW.toISOString(),
  });
});

test('backup: a backup file can never bring a Google key in', () => {
  const file = buildBackup(sampleData(), NOW);
  file.data.meta.push({ key: 'geminiKey', value: 'FROM-FILE', at: '2026-12-28T00:00:00.000Z' });
  const parsed = parseBackup(JSON.stringify(file));
  assert.ok(parsed.data.meta.every((m) => m.key !== 'geminiKey'));
  assert.ok(!JSON.stringify(parsed).includes('FROM-FILE'));
});

test('backup: a file with no optional parts still parses, with empty lists', () => {
  const parsed = parseBackup(JSON.stringify({ app: BACKUP_APP, kind: BACKUP_KIND, version: 1, data: { days: [] } }));
  assert.deepEqual(parsed.data, { days: [], priceItems: [], aliases: [], photos: [], meta: [] });
  assert.deepEqual(summarizeBackup(parsed), {
    days: 0,
    items: 0,
    photos: 0,
    priceItems: 0,
    aliases: 0,
    settings: 0,
    firstDate: null,
    lastDate: null,
    exportedAt: null,
  });
});

test('backup: bad files are refused with a plain message', () => {
  const notBackup = /not a Tindahan backup/i;
  const damaged = /damaged or incomplete/i;
  assert.throws(() => parseBackup('hello'), notBackup);
  assert.throws(() => parseBackup('{oops'), notBackup);
  assert.throws(() => parseBackup('[]'), notBackup);
  assert.throws(() => parseBackup('null'), notBackup);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'other-app', kind: 'backup', version: 1, data: { days: [] } })), notBackup);
  assert.throws(() => parseBackup(JSON.stringify({ app: BACKUP_APP, kind: 'sales', version: 1, data: { days: [] } })), notBackup);
  assert.throws(() => parseBackup(JSON.stringify({ app: BACKUP_APP, kind: BACKUP_KIND, version: 0, data: { days: [] } })), notBackup);
  assert.throws(() => parseBackup(JSON.stringify({ app: BACKUP_APP, kind: BACKUP_KIND, version: 99, data: { days: [] } })), /newer version/i);

  const good = () => JSON.parse(JSON.stringify(buildBackup(sampleData(), NOW)));
  const broken = (change) => {
    const file = good();
    change(file);
    return JSON.stringify(file);
  };
  assert.throws(() => parseBackup(broken((f) => { delete f.data; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.days = 'nope'; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.days[0].date = '28-12-2026'; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.days[0].items = 'nope'; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.days[0].items[0].name = '  '; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.photos[0].dataUrl = 'not-a-data-url'; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.photos[0].id = ''; })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.meta.push({ value: 1 }); })), damaged);
  assert.throws(() => parseBackup(broken((f) => { f.data.priceItems = {}; })), damaged);
});

test('backup: summary counts sample days and photos too', () => {
  const data = sampleData();
  data.days.push({ date: '2026-12-20', items: [{ name: 'Sample cola', price: 12, count: 9 }], total: 108, confirmed: true, sample: true, source: 'manual', photoId: null });
  const summary = summarizeBackup(parseBackup(JSON.stringify(buildBackup(data, NOW))));
  assert.equal(summary.days, 3);
  assert.equal(summary.items, 4);
  assert.equal(summary.firstDate, '2026-12-20');
  assert.equal(summary.lastDate, '2026-12-28');
});
