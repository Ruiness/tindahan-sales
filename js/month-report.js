// "This month so far" card on the Dashboard. Read-only.
// Pure maths for one month (totals, best day, average per open day, top 5 items) and one HTML builder.
// No chart library, no canvas.
import { round2, lineTotal } from './store.js';

export const TOP_ITEMS = 5;

// A line counts when it has a name and a count above zero.
function countable(line) {
  if (!line) return false;
  if (String(line.name || '').trim() === '') return false;
  const count = Number(line.count);
  return Number.isFinite(count) && count > 0;
}

// days: all saved days. month: 'YYYY-MM'.
export function buildMonthReport(days = [], month = '') {
  const key = String(month || '');
  const open = [];
  const map = new Map();
  let total = 0;
  let items = 0;
  let qty = 0;

  for (const day of days || []) {
    if (!day || typeof day.date !== 'string' || day.date.slice(0, 7) !== key) continue;
    const lines = (day.items || []).filter(countable);
    if (!lines.length) continue; // an empty day is not an open day
    let amount = 0;
    for (const line of lines) {
      const name = String(line.name).trim();
      const count = Number(line.count);
      const value = lineTotal(line);
      amount += value;
      items += 1;
      qty += count;
      const k = name.toLowerCase();
      const cur = map.get(k) || { name, qty: 0, amount: 0 };
      cur.qty += count;
      cur.amount += value;
      map.set(k, cur);
    }
    amount = round2(amount);
    total += amount;
    open.push({ date: day.date, amount });
  }
  total = round2(total);
  open.sort((a, b) => a.date.localeCompare(b.date));

  // Best day: highest amount. On a tie, the earlier day wins.
  let bestDay = null;
  for (const d of open) {
    if (!bestDay || d.amount > bestDay.amount) bestDay = d;
  }

  // Top items by amount sold. Ties: more pieces sold first, then name A to Z.
  const sorted = [...map.values()]
    .map((x) => ({ name: x.name, qty: x.qty, amount: round2(x.amount) }))
    .sort((a, b) => b.amount - a.amount || b.qty - a.qty || a.name.localeCompare(b.name));
  const topAmount = sorted.length ? sorted[0].amount : 0;
  const top = sorted.slice(0, TOP_ITEMS).map((x) => ({
    ...x,
    // Bar length: the top item fills the bar. Any other item gets at least 1%.
    pct: topAmount > 0 ? Math.max(1, Math.round((x.amount / topAmount) * 100)) : 0,
  }));

  return {
    month: key,
    empty: open.length === 0,
    openDays: open.length,
    total,
    items,
    qty,
    bestDay,
    average: open.length ? round2(total / open.length) : 0,
    top,
  };
}

// One warm card in the same style as the other Dashboard cards.
// On an empty month it returns the existing empty state instead.
export function monthReportHtml({ days = [], month = '', monthName = '', money, esc, dateLong, emptyHtml }) {
  const report = buildMonthReport(days, month);
  if (report.empty) {
    return emptyHtml('calendar', `No sales in ${monthName} yet`, 'Add sales on the Day screen. This card shows the month total, best day, average and top items.');
  }
  const rows = report.top.map((x, idx) => `<li class="month-row">
      <div class="month-row-head">
        <span class="month-rank" aria-hidden="true">${idx + 1}</span>
        <span class="month-item">
          <span class="month-name">${esc(x.name)}</span>
          <span class="month-qty">${x.qty} sold</span>
        </span>
        <span class="month-amt">${money(x.amount)}</span>
      </div>
      <span class="month-bar" aria-hidden="true"><span style="width:${x.pct}%"></span></span>
    </li>`).join('');
  return `<div class="dash-card month-card">
      <div class="month-head">
        <span class="month-label">Total sales</span>
        <span class="month-total">${money(report.total)}</span>
        <span class="month-note">${report.items} ${report.items === 1 ? 'item' : 'items'} · ${report.qty} sold on ${report.openDays} ${report.openDays === 1 ? 'open day' : 'open days'}</span>
      </div>
      <dl class="month-stats">
        <div class="month-stat">
          <dt>Best day</dt>
          <dd>${money(report.bestDay.amount)}</dd>
          <span class="month-stat-sub">${esc(dateLong(report.bestDay.date))}</span>
        </div>
        <div class="month-stat">
          <dt>Average per open day</dt>
          <dd>${money(report.average)}</dd>
          <span class="month-stat-sub">${report.openDays} ${report.openDays === 1 ? 'day' : 'days'} with sales</span>
        </div>
      </dl>
      <div class="month-top">
        <p class="month-label">Top ${report.top.length} ${report.top.length === 1 ? 'item' : 'items'} by amount</p>
        <ol class="month-list">${rows}</ol>
      </div>
    </div>`;
}
