// Data rules for Tindahan Sales.
// IndexedDB access lives in db.js. This file holds the logic for days, prices and totals.
import * as db from './db.js';

// ---------- small helpers ----------

export function uid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

// ₱1,234.50
export function money(amount) {
  const n = round2(Number(amount) || 0);
  const [whole, cents] = Math.abs(n).toFixed(2).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 ? '-' : ''}₱${withCommas}.${cents}`;
}

export function parsePrice(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= 1000000 ? round2(value) : NaN;
  }
  const s = String(value ?? '').trim().replace(',', '.');
  if (s === '') return NaN;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 1000000) return NaN;
  return round2(n);
}

export function parseCount(value) {
  if (typeof value === 'number') {
    const n = Math.trunc(value);
    return Number.isFinite(n) && n >= 1 && n <= 99999 ? n : NaN;
  }
  const s = String(value ?? '').trim();
  if (s === '') return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  const t = Math.trunc(n);
  return t === n && t >= 1 && t <= 99999 ? t : NaN;
}

// ---------- dates (local time, YYYY-MM-DD) ----------

export function toDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayStr() {
  return toDateStr(new Date());
}

export function parseDateStr(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDate(dateStr, delta) {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + delta);
  return toDateStr(dt);
}

export function formatDateLong(dateStr) {
  try {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(parseDateStr(dateStr));
  } catch {
    return dateStr;
  }
}

export function formatMonth(dateStr) {
  try {
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(parseDateStr(dateStr));
  } catch {
    return dateStr.slice(0, 7);
  }
}

export function dayWord(dateStr, today = todayStr()) {
  if (dateStr === today) return 'Today';
  if (dateStr === shiftDate(today, -1)) return 'Yesterday';
  return formatDateLong(dateStr);
}

// ---------- totals ----------

export function lineTotal(line) {
  return round2((Number(line.price) || 0) * (Number(line.count) || 0));
}

export function dayTotal(day) {
  return round2((day?.items || []).reduce((sum, line) => sum + lineTotal(line), 0));
}

export function dayQty(day) {
  return (day?.items || []).reduce((sum, line) => sum + (Number(line.count) || 0), 0);
}

// ---------- days ----------

function normalizeLine(raw) {
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
  const price = parsePrice(raw.price);
  const count = parseCount(raw.count);
  if (!name) throw new Error('Enter an item name.');
  if (Number.isNaN(price)) throw new Error('Enter a price of 0 or more.');
  if (Number.isNaN(count)) throw new Error('Enter how many sold (1 or more).');
  return {
    id: raw.id || uid(),
    name,
    price,
    count,
    priceItemId: raw.priceItemId || null,
    sample: !!raw.sample,
  };
}

export async function listDays() {
  const days = await db.dbGetAll('days');
  return days.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getDay(date) {
  return (await db.dbGet('days', date)) || null;
}

// A day is saved only when it has at least one item. An empty day is removed.
// A day made only of user items is "confirmed" (good training data for later).
export async function saveDayItems(date, rawItems, opts = {}) {
  const items = (rawItems || []).map(normalizeLine);
  if (items.length === 0) {
    await db.dbDelete('days', date);
    return null;
  }
  const prev = await getDay(date);
  const hasSample = items.some((i) => i.sample);
  const now = new Date().toISOString();
  const day = {
    date,
    items,
    sample: hasSample,
    confirmed: !hasSample,
    source: opts.source || prev?.source || 'manual',
    photoId: opts.photoId !== undefined ? (opts.photoId || null) : (prev?.photoId || null),
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  await db.dbPut('days', day);
  return day;
}

// Add an item to a day. If the same name is already on that day, the counts are added.
export async function addLineToDay(date, { name, price, count = 1, priceItemId = null, sample = false }) {
  const cleanName = String(name ?? '').trim().replace(/\s+/g, ' ');
  const cleanPrice = parsePrice(price);
  const cleanCount = parseCount(count);
  if (!cleanName) throw new Error('Enter an item name.');
  if (Number.isNaN(cleanPrice)) throw new Error('Enter a price of 0 or more.');
  if (Number.isNaN(cleanCount)) throw new Error('Enter how many sold (1 or more).');

  const prev = await getDay(date);
  const items = prev ? prev.items.slice() : [];
  const idx = items.findIndex((i) => i.name.trim().toLowerCase() === cleanName.toLowerCase());
  if (idx >= 0) {
    const cur = items[idx];
    const mergedCount = parseCount(cur.count + cleanCount);
    if (Number.isNaN(mergedCount)) throw new Error('That count is too big.');
    items[idx] = {
      ...cur,
      name: cleanName,
      price: cleanPrice,
      count: mergedCount,
      priceItemId: priceItemId || cur.priceItemId || null,
      sample: cur.sample && !!sample,
    };
  } else {
    items.push({
      id: uid(),
      name: cleanName,
      price: cleanPrice,
      count: cleanCount,
      priceItemId: priceItemId || null,
      sample: !!sample,
    });
  }
  return saveDayItems(date, items);
}

export async function setLineCount(date, lineId, count) {
  const cleanCount = parseCount(count);
  if (Number.isNaN(cleanCount)) throw new Error('Enter how many sold (1 or more).');
  const day = await getDay(date);
  if (!day) return null;
  const items = day.items.map((i) => (i.id === lineId ? { ...i, count: cleanCount } : i));
  return saveDayItems(date, items);
}

export async function deleteLine(date, lineId) {
  const day = await getDay(date);
  if (!day) return null;
  return saveDayItems(date, day.items.filter((i) => i.id !== lineId));
}

// Put a whole day record back exactly as it was (undo for a delete).
// Same ids, same photo, same timestamps. Bad records are refused.
export async function restoreDay(day) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))) return null;
  if (!Array.isArray(day.items) || day.items.length === 0) return null;
  await db.dbPut('days', day);
  return day;
}

export async function updateLine(date, lineId, { name, price, count, updatePriceList = false }) {
  const day = await getDay(date);
  if (!day) return null;
  const line = day.items.find((i) => i.id === lineId);
  if (!line) return null;
  const normalized = normalizeLine({ ...line, name, price, count });
  const items = day.items.map((i) => (i.id === lineId ? normalized : i));
  await saveDayItems(date, items);

  if (updatePriceList) {
    const prices = await listPriceItems();
    const key = normalized.name.trim().toLowerCase();
    const target = prices.find((p) => p.id === line.priceItemId)
      || prices.find((p) => p.name.trim().toLowerCase() === key);
    if (target) {
      if (target.price !== normalized.price) {
        await savePriceItem({ id: target.id, name: target.name, price: normalized.price });
      }
    } else if (!normalized.sample) {
      await savePriceItem({ name: normalized.name, price: normalized.price });
    }
  }
  return getDay(date);
}

// ---------- price list ----------

export async function listPriceItems() {
  const items = await db.dbGetAll('priceItems');
  return items.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

// Save a new or existing price item. One saved price for each item name.
// A new name that already exists in the list updates that price instead of adding a duplicate.
export async function savePriceItem({ id = null, name, price }) {
  const cleanName = String(name ?? '').trim().replace(/\s+/g, ' ');
  const cleanPrice = parsePrice(price);
  if (!cleanName) throw new Error('Enter an item name.');
  if (Number.isNaN(cleanPrice)) throw new Error('Enter a price of 0 or more.');

  const all = await listPriceItems();
  const key = cleanName.toLowerCase();

  if (id) {
    const existing = all.find((p) => p.id === id);
    if (!existing) throw new Error('This item is no longer in the price list.');
    if (all.some((p) => p.id !== id && p.name.trim().toLowerCase() === key)) {
      throw new Error(`"${cleanName}" is already in the price list.`);
    }
    const updated = { ...existing, name: cleanName, price: cleanPrice, sample: false };
    await db.dbPut('priceItems', updated);
    return updated;
  }

  const dup = all.find((p) => p.name.trim().toLowerCase() === key);
  if (dup) {
    const updated = { ...dup, name: cleanName, price: cleanPrice, sample: false };
    await db.dbPut('priceItems', updated);
    return updated;
  }

  const item = { id: uid(), name: cleanName, price: cleanPrice, sample: false, createdAt: new Date().toISOString() };
  await db.dbPut('priceItems', item);
  return item;
}

// Saved days keep their own prices, so deleting a price item never changes old days.
// Aliases that pointed at the deleted item are removed, so the name is asked again next time.
export async function deletePriceItem(id) {
  await db.dbDelete('priceItems', id);
  const aliases = await db.dbGetAll('aliases');
  for (const a of aliases) {
    if (a.priceItemId === id) await db.dbDelete('aliases', a.key);
  }
}

// ---------- settings (API key) ----------

export async function getSetting(key) {
  const rec = await db.dbGet('meta', key);
  return rec ? rec.value : null;
}

export async function setSetting(key, value) {
  await db.dbPut('meta', { key, value, at: new Date().toISOString() });
  return value;
}

export async function deleteSetting(key) {
  await db.dbDelete('meta', key);
}

// The key stays on this device, in the meta store under "geminiKey".
export async function getApiKey() {
  const value = await getSetting('geminiKey');
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

export async function saveApiKey(key) {
  const value = String(key ?? '').trim();
  if (!value) throw new Error('Enter your API key first.');
  if (/\s/.test(value)) throw new Error('The key should not have spaces. Copy it again from Google AI Studio.');
  await setSetting('geminiKey', value);
  return value;
}

export async function removeApiKey() {
  await deleteSetting('geminiKey');
}

// ---------- aliases (learned names) ----------

// alias: { key: normalized raw text, raw, name, priceItemId, createdAt }
export async function listAliases() {
  return db.dbGetAll('aliases');
}

export async function saveAliases(records) {
  const now = new Date().toISOString();
  for (const r of records || []) {
    const key = String(r?.key || '').trim();
    const name = String(r?.name || '').trim().replace(/\s+/g, ' ');
    if (!key || !name) continue;
    await db.dbPut('aliases', {
      key,
      raw: String(r.raw || key),
      name,
      priceItemId: r.priceItemId || null,
      createdAt: now,
    });
  }
}

// ---------- photos (training set) ----------

export async function savePhoto(photo) {
  if (!photo || !photo.dataUrl) throw new Error('There is no photo to save.');
  const now = new Date().toISOString();
  const record = {
    id: photo.id || uid(),
    date: photo.date || null,
    dataUrl: photo.dataUrl,
    mimeType: photo.mimeType || 'image/jpeg',
    width: Number(photo.width) || 0,
    height: Number(photo.height) || 0,
    createdAt: now,
  };
  await db.dbPut('photos', record);
  return record;
}

export async function getPhoto(id) {
  if (!id) return null;
  return (await db.dbGet('photos', id)) || null;
}

export async function listPhotos() {
  return db.dbGetAll('photos');
}

// Save a reviewed scan: price changes, clear names, new items, aliases, the photo,
// and the confirmed lines. Lines merge into an existing day by item name (counts are added).
export async function saveScanResult({ date, lines, photo = null, renames = [], priceUpdates = [], aliases = [] }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('Pick the day first.');
  const cleanLines = [];
  for (const raw of lines || []) {
    const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
    const price = parsePrice(raw.price);
    const count = parseCount(raw.count);
    if (!name) throw new Error('Enter an item name.');
    if (Number.isNaN(price)) throw new Error('Enter a price of 0 or more.');
    if (Number.isNaN(count)) throw new Error('Enter how many sold (1 or more).');
    cleanLines.push({ name, price, count, priceItemId: raw.priceItemId || null });
  }
  if (!cleanLines.length) throw new Error('There are no items to save.');

  const now = new Date().toISOString();
  const prices = await listPriceItems();
  const keyOf = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const findByKey = (name) => prices.find((p) => keyOf(p.name) === keyOf(name)) || null;

  // 1. Clear names for saved items that only had a bare name (Tide -> Tide Bar).
  for (const r of renames || []) {
    const target = prices.find((p) => p.id === r.id);
    if (!target) continue;
    const name = String(r.name || '').trim().replace(/\s+/g, ' ');
    const price = parsePrice(r.price);
    if (!name) continue;
    if (prices.some((p) => p.id !== target.id && keyOf(p.name) === keyOf(name))) continue;
    target.name = name;
    if (!Number.isNaN(price)) target.price = price;
    target.sample = false;
    await db.dbPut('priceItems', target);
  }

  // 2. Accepted price changes go into the price list.
  for (const u of priceUpdates || []) {
    const target = prices.find((p) => p.id === u.id);
    const price = parsePrice(u.price);
    if (!target || Number.isNaN(price)) continue;
    target.price = price;
    target.sample = false;
    await db.dbPut('priceItems', target);
  }

  // 3. Link each line to a price item. New names become new price items.
  for (const line of cleanLines) {
    let item = line.priceItemId ? prices.find((p) => p.id === line.priceItemId) || null : null;
    if (!item) item = findByKey(line.name);
    if (!item) {
      item = { id: uid(), name: line.name, price: line.price, sample: false, createdAt: now };
      await db.dbPut('priceItems', item);
      prices.push(item);
    }
    line.priceItemId = item.id;
  }

  // 4. Learned names (aliases). Link each one to its price item by name if needed.
  const aliasRows = (aliases || []).map((a) => {
    const item = (a.priceItemId && prices.find((p) => p.id === a.priceItemId)) || findByKey(a.name);
    return { ...a, priceItemId: item ? item.id : null };
  });
  await saveAliases(aliasRows);

  // 5. Keep the photo with the day (start of the offline training set).
  let photoId = null;
  if (photo && photo.dataUrl) {
    const saved = await savePhoto({ ...photo, date });
    photoId = saved.id;
  }

  // 6. Merge into the day. Same item name on that day: counts are added.
  const prev = await getDay(date);
  const merged = prev ? prev.items.map((i) => ({ ...i })) : [];
  for (const line of cleanLines) {
    const idx = merged.findIndex((i) => keyOf(i.name) === keyOf(line.name));
    if (idx >= 0) {
      const cur = merged[idx];
      merged[idx] = {
        ...cur,
        name: line.name,
        price: line.price,
        count: cur.count + line.count,
        priceItemId: line.priceItemId || cur.priceItemId || null,
        sample: false,
      };
    } else {
      merged.push({
        id: uid(),
        name: line.name,
        price: line.price,
        count: line.count,
        priceItemId: line.priceItemId,
        sample: false,
      });
    }
  }

  // 7. Save the day. A day with only user lines is confirmed (training data).
  const day = await saveDayItems(date, merged, { source: 'scan', photoId });
  return { day, photoId, lines: cleanLines };
}

// ---------- sample data ----------

const SAMPLE_PRICES = [
  ['Skyflakes', 8],
  ['Marlboro', 10],
  ['Marlboro pula', 11],
  ['Nescafe 3in1 (S)', 7],
  ['C2', 12],
  ['Lucky Me Pancit Canton', 15],
  ['Coke Mismo', 12],
  ['Piattos', 15],
  ['Kopiko 3in1', 7],
  ['Bear Brand', 12],
];

const SAMPLE_DAYS = [
  { offset: 0, items: [['Skyflakes', 3], ['Nescafe 3in1 (S)', 4], ['C2', 2], ['Marlboro', 5]] },
  { offset: -1, items: [['Marlboro', 9], ['Skyflakes', 5], ['Lucky Me Pancit Canton', 4], ['Coke Mismo', 3]] },
  { offset: -2, items: [['Nescafe 3in1 (S)', 6], ['Kopiko 3in1', 4], ['Piattos', 3], ['Bear Brand', 5]] },
];

// Runs once on the very first start. Every sample record has sample: true.
export async function seedSampleData() {
  const seeded = await db.dbGet('meta', 'seeded');
  if (seeded) return false;

  const [existingDays, existingPrices] = await Promise.all([db.dbGetAll('days'), db.dbGetAll('priceItems')]);
  if (existingDays.length === 0 && existingPrices.length === 0) {
    const priceByName = new Map();
    for (const [name, price] of SAMPLE_PRICES) {
      const item = { id: uid(), name, price: round2(price), sample: true, createdAt: new Date().toISOString() };
      await db.dbPut('priceItems', item);
      priceByName.set(name, item);
    }
    const today = todayStr();
    for (const sampleDay of SAMPLE_DAYS) {
      const date = shiftDate(today, sampleDay.offset);
      const items = sampleDay.items.map(([name, count]) => {
        const p = priceByName.get(name);
        return { id: uid(), name: p.name, price: p.price, count, priceItemId: p.id, sample: true };
      });
      await saveDayItems(date, items, { source: 'sample' });
    }
  }
  await db.dbPut('meta', { key: 'seeded', value: true, at: new Date().toISOString() });
  return true;
}

// Remove every sample record. User items and user days stay.
export async function clearSampleData() {
  const prices = await db.dbGetAll('priceItems');
  for (const p of prices) {
    if (p.sample) await db.dbDelete('priceItems', p.id);
  }
  const days = await db.dbGetAll('days');
  for (const d of days) {
    if (!d.items.some((i) => i.sample)) continue;
    await saveDayItems(d.date, d.items.filter((i) => !i.sample));
  }
}

// ---------- dashboard sums ----------

export function summarizeDays(days) {
  const map = new Map();
  let total = 0;
  let qty = 0;
  for (const day of days) {
    for (const line of day.items || []) {
      const amount = lineTotal(line);
      total += amount;
      qty += line.count;
      const key = line.name.trim().toLowerCase();
      const cur = map.get(key) || { name: line.name.trim(), qty: 0, amount: 0 };
      cur.qty += line.count;
      cur.amount += amount;
      cur.name = line.name.trim();
      map.set(key, cur);
    }
  }
  const perItem = [...map.values()]
    .map((x) => ({ ...x, amount: round2(x.amount) }))
    .sort((a, b) => b.amount - a.amount || b.qty - a.qty || a.name.localeCompare(b.name));
  const bestSellers = [...perItem]
    .sort((a, b) => b.qty - a.qty || b.amount - a.amount || a.name.localeCompare(b.name))
    .slice(0, 5);
  return { total: round2(total), qty, perItem, bestSellers };
}

// ---------- backup data ----------

// Everything on this phone for a backup file. The Google key is left out on purpose.
export async function exportAllData() {
  const [days, priceItems, aliases, photos, meta] = await Promise.all([
    db.dbGetAll('days'),
    db.dbGetAll('priceItems'),
    db.dbGetAll('aliases'),
    db.dbGetAll('photos'),
    db.dbGetAll('meta'),
  ]);
  return {
    days,
    priceItems,
    aliases,
    photos,
    meta: meta.filter((m) => m && m.key !== 'geminiKey'),
  };
}

// Put a backup back. All stores are replaced in one step, so a failure changes nothing.
// The Google key saved on this phone stays: it is never in a backup file.
export async function restoreAllData(input) {
  const data = input && input.data ? input.data : input;
  if (!data || !Array.isArray(data.days)) throw new Error('This backup file is incomplete. Nothing was changed.');
  const keyRecord = await db.dbGet('meta', 'geminiKey');
  const meta = (Array.isArray(data.meta) ? data.meta : []).filter((m) => m && m.key && m.key !== 'geminiKey');
  await db.dbReplaceAll({
    days: data.days,
    priceItems: Array.isArray(data.priceItems) ? data.priceItems : [],
    aliases: Array.isArray(data.aliases) ? data.aliases : [],
    photos: Array.isArray(data.photos) ? data.photos : [],
    meta,
  });
  if (keyRecord) await db.dbPut('meta', keyRecord);
  return { days: data.days.length };
}
