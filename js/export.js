// Exports: the monthly sales spreadsheet (CSV) and the training-data builder (later step).
import { listDays, listPriceItems, listAliases, listPhotos, dayTotal, round2 } from './store.js';

// ---------- spreadsheet (CSV) ----------
// One file per month. One row for each item on each saved day.
// Columns: Date, Item, Qty, Price (₱), Total (₱), Note.
// A line with no count (flagged, or with a missing count) gets its own row:
// Qty and Total stay blank and the Note says "No count".

export const CSV_COLUMNS = ['Date', 'Item', 'Qty', 'Price (₱)', 'Total (₱)', 'Note'];
export const NO_COUNT_NOTE = 'No count';
export const CSV_BOM = '\uFEFF';

// tindahan-sales-2026-12.csv
export function csvFileName(month) {
  return `tindahan-sales-${month}.csv`;
}

// '2026-12' -> 'December 2026'
export function monthLabel(month) {
  const [y, m] = String(month || '').split('-').map(Number);
  if (!y || !m) return String(month || '');
  try {
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
  } catch {
    return String(month);
  }
}

// Months that have saved real days, plus the current month (always offered, even when empty).
// Newest month first.
export function listExportMonths(days, currentMonth) {
  const keys = new Set();
  if (/^\d{4}-\d{2}$/.test(String(currentMonth || ''))) keys.add(currentMonth);
  for (const d of days || []) {
    if (!d || d.sample) continue;
    const key = String(d.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key) && Array.isArray(d.items) && d.items.length) keys.add(key);
  }
  return [...keys].sort().reverse().map((key) => ({ key, label: monthLabel(key) }));
}

// A line is "no count" when it is flagged, or its count is missing or not a number.
export function isNoCountLine(line) {
  if (!line) return true;
  if (line.noCount === true) return true;
  const raw = line.count;
  if (raw == null || raw === '') return true;
  return !Number.isFinite(Number(raw));
}

// Text cells that start with = + - @ could run as a formula in a spreadsheet. Make them plain text.
function textCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s;
}

// RFC 4180 cell: quote it when it has a comma, a quote or a line break.
export function csvCell(value) {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Returns { fileName, month, csv, rows, days }. csv starts with a BOM so Excel shows ₱ correctly.
// Sample days are not included: they are not real sales.
export function buildSalesCsv({ days = [], month } = {}) {
  const key = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : '';
  const picked = (days || [])
    .filter((d) => d && !d.sample && key && String(d.date || '').slice(0, 7) === key)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const lines = [CSV_COLUMNS.map(csvCell).join(',')];
  let rowCount = 0;

  for (const day of picked) {
    for (const line of day.items || []) {
      const noCount = isNoCountLine(line);
      const price = Number(line?.price);
      const priceCell = Number.isFinite(price) ? price.toFixed(2) : '';
      let qtyCell = '';
      let totalCell = '';
      if (!noCount) {
        const qty = Number(line.count);
        qtyCell = String(Math.trunc(qty));
        totalCell = Number.isFinite(price) ? round2(price * qty).toFixed(2) : '';
      }
      const cells = [
        textCell(day.date),
        textCell(line?.name ?? ''),
        qtyCell,
        priceCell,
        totalCell,
        noCount ? NO_COUNT_NOTE : '',
      ];
      lines.push(cells.map(csvCell).join(','));
      rowCount += 1;
    }
  }

  return {
    fileName: csvFileName(key || 'export'),
    month: key,
    csv: CSV_BOM + lines.join('\r\n') + '\r\n',
    rows: rowCount,
    days: picked.length,
  };
}

// ---------- training data ----------

// Training-data export for the small offline model (later step).
// Version 2 adds the scanned photos and the learned names (aliases).
// Only confirmed, non-sample days go into training data.
export async function buildTrainingData() {
  const [days, prices, aliases, photos] = await Promise.all([
    listDays(), listPriceItems(), listAliases(), listPhotos(),
  ]);
  const confirmedDays = days.filter((d) => d.confirmed && !d.sample);
  const photoById = new Map(photos.map((p) => [p.id, p]));
  const usedPhotos = [];
  const seen = new Set();
  for (const d of confirmedDays) {
    if (!d.photoId || seen.has(d.photoId)) continue;
    const photo = photoById.get(d.photoId);
    if (!photo) continue;
    seen.add(d.photoId);
    usedPhotos.push({
      id: photo.id,
      date: photo.date,
      dataUrl: photo.dataUrl,
      mimeType: photo.mimeType,
      width: photo.width,
      height: photo.height,
      createdAt: photo.createdAt,
    });
  }
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    priceList: prices.filter((p) => !p.sample).map(({ name, price }) => ({ name, price })),
    aliases: aliases.map(({ key, raw, name, priceItemId }) => ({ key, raw, name, priceItemId })),
    photos: usedPhotos,
    days: confirmedDays.map((d) => ({
      date: d.date,
      source: d.source || 'manual',
      photoId: d.photoId || null,
      items: d.items.map(({ name, price, count }) => ({ name, price, count })),
      total: dayTotal(d),
    })),
  };
}
