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
export async function saveDayItems(date, rawItems) {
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
export async function deletePriceItem(id) {
  await db.dbDelete('priceItems', id);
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
      await saveDayItems(date, items);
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
