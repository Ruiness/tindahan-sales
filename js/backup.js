// Backup and restore rules. Pure functions: no DOM, no database.
// A backup is one JSON file with every store from this phone, except the Google key.

export const BACKUP_APP = 'tindahan-sales';
export const BACKUP_KIND = 'backup';
export const BACKUP_VERSION = 1;
export const BACKUP_KEY_NOTE = 'Your Google Gemini key is not in this file.';
export const BACKUP_STORES = ['days', 'priceItems', 'aliases', 'photos', 'meta'];

function cloneList(list) {
  return Array.isArray(list) ? list.map((x) => x) : [];
}

// tindahan-backup-2026-12-28.json (local date)
export function backupFileName(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `tindahan-backup-${y}-${m}-${d}.json`;
}

// Build the backup object from the phone's data. The geminiKey meta record is never included.
export function buildBackup(data = {}, now = new Date()) {
  const meta = cloneList(data.meta).filter((m) => m && typeof m.key === 'string' && m.key !== 'geminiKey');
  return {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    note: BACKUP_KEY_NOTE,
    data: {
      days: cloneList(data.days),
      priceItems: cloneList(data.priceItems),
      aliases: cloneList(data.aliases),
      photos: cloneList(data.photos),
      meta,
    },
  };
}

function notBackupError() {
  return new Error('This file is not a Tindahan backup. Pick the file saved by Back up everything.');
}

function damagedError() {
  return new Error('This backup file is damaged or incomplete. Nothing was changed.');
}

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validDay(day) {
  return isRecord(day)
    && /^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))
    && Array.isArray(day.items)
    && day.items.every((item) => isRecord(item) && typeof item.name === 'string' && item.name.trim() !== '');
}

function validPhoto(photo) {
  return isRecord(photo)
    && typeof photo.id === 'string' && photo.id !== ''
    && typeof photo.dataUrl === 'string' && photo.dataUrl.startsWith('data:');
}

function validMeta(record) {
  return isRecord(record) && typeof record.key === 'string' && record.key !== '';
}

// Read a backup file. Throws a plain error when the file is not a good backup.
// Returns a clean copy of the backup (the key is always removed from settings).
export function parseBackup(input) {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      throw notBackupError();
    }
  }
  if (!isRecord(raw)) throw notBackupError();
  if (raw.app !== BACKUP_APP || raw.kind !== BACKUP_KIND) throw notBackupError();
  const version = Number(raw.version);
  if (!Number.isInteger(version) || version < 1) throw notBackupError();
  if (version > BACKUP_VERSION) {
    throw new Error('This backup is from a newer version of Tindahan Sales. Update the app first, then try again.');
  }

  const d = raw.data;
  if (!isRecord(d)) throw damagedError();
  const list = (value) => (value === undefined ? [] : value);
  const days = list(d.days);
  const priceItems = list(d.priceItems);
  const aliases = list(d.aliases);
  const photos = list(d.photos);
  const meta = list(d.meta);
  if (![days, priceItems, aliases, photos, meta].every(Array.isArray)) throw damagedError();
  if (!days.every(validDay)) throw damagedError();
  if (!priceItems.every(isRecord)) throw damagedError();
  if (!aliases.every(isRecord)) throw damagedError();
  if (!photos.every(validPhoto)) throw damagedError();
  if (!meta.every(validMeta)) throw damagedError();

  return {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    version,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    note: typeof raw.note === 'string' ? raw.note : '',
    data: {
      days,
      priceItems,
      aliases,
      photos,
      // Never let a backup file bring a Google key in.
      meta: meta.filter((m) => m.key !== 'geminiKey'),
    },
  };
}

// Short counts for the confirm sheet and the "Backup restored" sheet.
export function summarizeBackup(backup) {
  const d = backup?.data || {};
  const days = Array.isArray(d.days) ? d.days : [];
  const dates = days.map((x) => x.date).filter(Boolean).sort();
  const items = days.reduce((n, day) => n + (Array.isArray(day.items) ? day.items.length : 0), 0);
  return {
    days: days.length,
    items,
    photos: Array.isArray(d.photos) ? d.photos.length : 0,
    priceItems: Array.isArray(d.priceItems) ? d.priceItems.length : 0,
    aliases: Array.isArray(d.aliases) ? d.aliases.length : 0,
    settings: Array.isArray(d.meta) ? d.meta.length : 0,
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
    exportedAt: backup?.exportedAt || null,
  };
}
