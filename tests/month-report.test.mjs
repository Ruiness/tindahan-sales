import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMonthReport, monthReportHtml, TOP_ITEMS } from '../js/month-report.js';

const day = (date, items) => ({ date, items: items.map(([name, price, count]) => ({ name, price, count })) });
const money = (n) => `₱${Number(n).toFixed(2)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dateLong = (d) => `long:${d}`;
const emptyHtml = (icon, title, text) => `<div class="empty" data-icon="${icon}"><strong>${title}</strong><span>${text}</span></div>`;

test('month report: totals, item count, open days, best day and average', () => {
  const days = [
    day('2026-11-30', [['Coke', 12, 10]]), // another month: left out
    day('2026-12-01', [['Coke', 12, 10], ['Skyflakes', 8, 5]]), // 120 + 40 = 160
    day('2026-12-02', [['coke', 12, 5]]), // 60, same item as "Coke"
    day('2026-12-03', []), // empty day: not an open day
    day('2026-12-04', [['Piattos', 15, 4], ['Skyflakes', 8, 10]]), // 60 + 80 = 140
  ];
  const r = buildMonthReport(days, '2026-12');
  assert.equal(r.empty, false);
  assert.equal(r.openDays, 3);
  assert.equal(r.total, 360);
  assert.equal(r.items, 5);
  assert.equal(r.qty, 34);
  assert.deepEqual(r.bestDay, { date: '2026-12-01', amount: 160 });
  assert.equal(r.average, 120);
  // same item on two days is added together, with the first spelling kept
  const coke = r.top.find((x) => x.name === 'Coke');
  assert.deepEqual(coke, { name: 'Coke', qty: 15, amount: 180, pct: 100 });
});

test('month report: best day tie keeps the earlier day; average rounds to centavos', () => {
  const days = [
    day('2026-12-10', [['Coke', 10, 5]]), // 50
    day('2026-12-02', [['Coke', 10, 5]]), // 50, earlier
    day('2026-12-05', [['Coke', 10, 1]]), // 10
    day('2026-12-06', [['Coke', 0.11, 3]]), // 0.33
  ];
  const r = buildMonthReport(days, '2026-12');
  assert.deepEqual(r.bestDay, { date: '2026-12-02', amount: 50 });
  assert.equal(r.total, 110.33);
  assert.equal(r.average, 27.58); // 110.33 / 4 = 27.5825
});

test('month report: top 5 order, ties by pieces sold then name, bar percent', () => {
  assert.equal(TOP_ITEMS, 5);
  const days = [
    day('2026-12-01', [
      ['B', 20, 5], // 100, 5 pcs
      ['A', 10, 10], // 100, 10 pcs -> before B
      ['Z', 10, 2], // 20, 2 pcs
      ['Y', 1, 20], // 20, 20 pcs -> before Z
      ['N', 2, 5], // 10, 5 pcs -> 5th
      ['M', 5, 2], // 10, 2 pcs -> 6th, out
      ['F', 1, 1], // 1 -> out
    ]),
  ];
  const r = buildMonthReport(days, '2026-12');
  assert.deepEqual(r.top.map((x) => x.name), ['A', 'B', 'Y', 'Z', 'N']);
  assert.deepEqual(r.top.map((x) => x.amount), [100, 100, 20, 20, 10]);
  assert.deepEqual(r.top.map((x) => x.qty), [10, 5, 20, 2, 5]);
  assert.deepEqual(r.top.map((x) => x.pct), [100, 100, 20, 20, 10]);

  // same amount and same pieces: A to Z
  const named = buildMonthReport([day('2026-12-01', [['Beta', 5, 2], ['Alpha', 5, 2], ['Gamma', 5, 2]])], '2026-12');
  assert.deepEqual(named.top.map((x) => x.name), ['Alpha', 'Beta', 'Gamma']);

  // a very small item gets at least 1% so its bar is still visible
  const tiny = buildMonthReport([day('2026-12-01', [['Big', 1000, 10], ['Tiny', 1, 1]])], '2026-12');
  assert.deepEqual(tiny.top.map((x) => x.pct), [100, 1]);
});

test('month report: empty month has no best day and builds the existing empty state', () => {
  const r = buildMonthReport([day('2026-11-30', [['Coke', 12, 10]])], '2026-12');
  assert.equal(r.empty, true);
  assert.equal(r.openDays, 0);
  assert.equal(r.total, 0);
  assert.equal(r.average, 0);
  assert.equal(r.bestDay, null);
  assert.deepEqual(r.top, []);
  assert.equal(buildMonthReport([], '2026-12').empty, true);
  assert.equal(buildMonthReport([day('2026-12-01', [])], '2026-12').empty, true);

  const html = monthReportHtml({ days: [], month: '2026-12', monthName: 'December 2026', money, esc, dateLong, emptyHtml });
  assert.ok(html.includes('class="empty"'));
  assert.ok(html.includes('No sales in December 2026 yet'));
  assert.ok(!html.includes('month-card'));
});

test('month report card: plain words, best day date, top rows, escaped names, no canvas', () => {
  const days = [
    day('2026-12-01', [['Coke <b>', 12, 10], ['Skyflakes', 8, 5]]), // 120 + 40 = 160
    day('2026-12-02', [['Coke <b>', 12, 5]]), // 60
  ];
  const html = monthReportHtml({ days, month: '2026-12', monthName: 'December 2026', money, esc, dateLong, emptyHtml });
  assert.ok(html.includes('class="dash-card month-card"'));
  assert.ok(html.includes('Total sales'));
  assert.ok(html.includes('₱220.00'));
  assert.ok(html.includes('3 items'));
  assert.ok(html.includes('20 sold on 2 open days'));
  assert.ok(html.includes('Best day'));
  assert.ok(html.includes('long:2026-12-01'));
  assert.ok(html.includes('Average per open day'));
  assert.ok(html.includes('₱110.00'));
  assert.ok(html.includes('Top 2 items by amount'));
  assert.ok(html.includes('Coke &lt;b&gt;'), 'item name is escaped');
  assert.ok(html.includes('style="width:100%"'));
  assert.ok(html.includes('style="width:22%"'), 'Skyflakes 40 of 180 is 22%');
  assert.ok(!html.includes('<canvas'));
  assert.equal((html.match(/month-row"/g) || []).length, 2);
});
