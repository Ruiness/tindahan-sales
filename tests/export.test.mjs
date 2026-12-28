import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSalesCsv,
  csvCell,
  csvFileName,
  isNoCountLine,
  listExportMonths,
  monthLabel,
  CSV_COLUMNS,
  CSV_BOM,
  NO_COUNT_NOTE,
} from '../js/export.js';

function day(date, items, extra = {}) {
  return { date, items, sample: false, confirmed: true, source: 'manual', ...extra };
}

function line(name, count, price, extra = {}) {
  return { name, count, price, ...extra };
}

function bodyLines(csv) {
  assert.equal(csv[0], '\uFEFF', 'file starts with a BOM');
  assert.ok(csv.endsWith('\r\n'), 'last row ends with CRLF');
  return csv.slice(1).split('\r\n').slice(0, -1);
}

test('spreadsheet: one row per item per day, dates in order, friendly name', () => {
  const days = [
    day('2026-12-28', [line('Marlboro pula', 5, 7), line('Load 20', 2, 20)]),
    day('2026-12-27', [line('Tubig', 3, 15)]),
    day('2026-11-30', [line('Kape', 1, 10)]),
  ];
  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.equal(out.fileName, 'tindahan-sales-2026-12.csv');
  assert.equal(out.month, '2026-12');
  assert.equal(out.rows, 3);
  assert.equal(out.days, 2);
  assert.equal(csvFileName('2026-12'), 'tindahan-sales-2026-12.csv');
  assert.equal(CSV_BOM, '\uFEFF');
  assert.deepEqual(bodyLines(out.csv), [
    'Date,Item,Qty,Price (₱),Total (₱),Note',
    '2026-12-27,Tubig,3,15.00,45.00,',
    '2026-12-28,Marlboro pula,5,7.00,35.00,',
    '2026-12-28,Load 20,2,20.00,40.00,',
  ]);
});

test('spreadsheet: only the chosen month, no sample days', () => {
  const days = [
    day('2026-12-01', [line('Tubig', 1, 15)]),
    day('2026-12-02', [line('Sample cola', 9, 12)], { sample: true }),
    day('2026-11-30', [line('Kape', 1, 10)]),
  ];
  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.deepEqual(bodyLines(out.csv).slice(1), ['2026-12-01,Tubig,1,15.00,15.00,']);
  assert.equal(out.rows, 1);
  assert.equal(out.days, 1);
});

test('spreadsheet: empty month gives a header only and zero rows', () => {
  const out = buildSalesCsv({ days: [day('2026-11-30', [line('Kape', 1, 10)])], month: '2026-12' });
  assert.equal(out.fileName, 'tindahan-sales-2026-12.csv');
  assert.equal(out.rows, 0);
  assert.equal(out.days, 0);
  assert.deepEqual(bodyLines(out.csv), [CSV_COLUMNS.join(',')]);
});

test('spreadsheet: totals round to centavos like the app', () => {
  const days = [day('2026-12-05', [line('SABA', 3, 6.5), line('Kandila', 3, 0.5)])];
  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.deepEqual(bodyLines(out.csv).slice(1), [
    '2026-12-05,SABA,3,6.50,19.50,',
    '2026-12-05,Kandila,3,0.50,1.50,',
  ]);
});

test('spreadsheet: commas, quotes and line breaks are quoted for CSV', () => {
  assert.equal(csvCell('Tubig'), 'Tubig');
  assert.equal(csvCell('Coke, 1.5L'), '"Coke, 1.5L"');
  assert.equal(csvCell('Coke "big"'), '"Coke ""big"""');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  const days = [day('2026-12-05', [line('Coke, 1.5L "big"', 2, 65)])];
  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.deepEqual(bodyLines(out.csv).slice(1), [
    '2026-12-05,"Coke, 1.5L ""big""",2,65.00,130.00,',
  ]);
});

test('spreadsheet: text that looks like a formula is made plain text', () => {
  const days = [day('2026-12-05', [
    line('=1+1', 1, 5),
    line('+Load', 1, 10),
    line('-tab', 1, 3),
    line('@card', 1, 2),
    line('=SUM(A1,2)', 1, 4),
  ])];
  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.deepEqual(bodyLines(out.csv).slice(1), [
    "2026-12-05,'=1+1,1,5.00,5.00,",
    "2026-12-05,'+Load,1,10.00,10.00,",
    "2026-12-05,'-tab,1,3.00,3.00,",
    "2026-12-05,'@card,1,2.00,2.00,",
    '2026-12-05,"\'=SUM(A1,2)",1,4.00,4.00,',
  ]);
});

test('spreadsheet: a line flagged as no count gets a row with blank Qty and Total', () => {
  const days = [day('2026-12-28', [
    line('Ketchup', 4, 15, { noCount: true }),
    line('Sardinas', null, 22),
    line('Tubig', 2, 15),
  ])];
  assert.equal(NO_COUNT_NOTE, 'No count');
  assert.equal(isNoCountLine({ name: 'Ketchup', count: 4, noCount: true }), true);
  assert.equal(isNoCountLine({ name: 'Sardinas', count: null }), true);
  assert.equal(isNoCountLine({ name: 'Sardinas', count: undefined }), true);
  assert.equal(isNoCountLine({ name: 'Sardinas', count: '' }), true);
  assert.equal(isNoCountLine({ name: 'Sardinas', count: 'abc' }), true);
  assert.equal(isNoCountLine({ name: 'Tubig', count: 2 }), false);

  const out = buildSalesCsv({ days, month: '2026-12' });
  assert.equal(out.rows, 3);
  assert.deepEqual(bodyLines(out.csv).slice(1), [
    '2026-12-28,Ketchup,,15.00,,No count',
    '2026-12-28,Sardinas,,22.00,,No count',
    '2026-12-28,Tubig,2,15.00,30.00,',
  ]);
});

test('spreadsheet: month list offers the current month first, then saved months newest first', () => {
  const days = [
    day('2026-10-03', [line('Tubig', 1, 15)]),
    day('2026-12-01', [line('Tubig', 1, 15)]),
    day('2026-11-20', [line('Tubig', 1, 15)], { sample: true }),
  ];
  assert.deepEqual(listExportMonths(days, '2026-12'), [
    { key: '2026-12', label: 'December 2026' },
    { key: '2026-10', label: 'October 2026' },
  ]);
  assert.deepEqual(listExportMonths([], '2027-01'), [{ key: '2027-01', label: 'January 2027' }]);
  assert.equal(monthLabel('2026-12'), 'December 2026');
  assert.equal(monthLabel('2027-08'), 'August 2027');
});
