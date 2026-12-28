import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUIDE_SEEN_KEY,
  GUIDE_STEPS,
  HELP_ITEMS,
  shouldShowGuide,
  guideCounterText,
  shareDateLabel,
  todayShareText,
} from '../js/help.js';

const sampleDays = [
  { date: '2026-12-28', items: [{ name: 'C2', price: 12, count: 2, sample: true }], sample: true },
  { date: '2026-12-27', items: [{ name: 'C2', price: 12, count: 3, sample: true }], sample: true },
];
const samplePrices = [
  { id: 'p1', name: 'C2', price: 12, sample: true },
  { id: 'p2', name: 'Skyflakes', price: 8, sample: true },
];

test('guide: three short steps in plain words', () => {
  assert.equal(GUIDE_STEPS.length, 3);
  assert.deepEqual(GUIDE_STEPS.map((s) => s.key), ['key', 'scan', 'save']);
  for (const s of GUIDE_STEPS) {
    assert.ok(s.title.length > 0 && s.text.length > 0);
    assert.ok(s.title.length <= 32, `title is short: ${s.title}`);
    assert.ok(s.text.length <= 130, `text is short: ${s.text}`);
    assert.ok(!/API|IndexedDB|CSV|JSON/i.test(`${s.title} ${s.text}`), `no jargon: ${s.title}`);
  }
  assert.match(GUIDE_STEPS[0].text, /Google key/);
  assert.match(GUIDE_STEPS[0].text, /Google AI Studio/);
  assert.match(GUIDE_STEPS[0].text, /Settings/);
  assert.match(GUIDE_STEPS[1].text, /Scan photo/);
  assert.match(GUIDE_STEPS[2].text, /Save day/);
  assert.equal(guideCounterText(0), 'Step 1 of 3');
  assert.equal(guideCounterText(2), 'Step 3 of 3');
  assert.equal(GUIDE_SEEN_KEY, 'guideSeen');
});

test('guide: shows only on a new phone (no real data, no key, not seen)', () => {
  assert.equal(shouldShowGuide({ days: [], prices: [], hasKey: false, seen: false }), true);
  assert.equal(shouldShowGuide({ days: sampleDays, prices: samplePrices, hasKey: false, seen: false }), true);
  assert.equal(shouldShowGuide(), true);
  // not when a key is saved
  assert.equal(shouldShowGuide({ days: sampleDays, prices: samplePrices, hasKey: true, seen: false }), false);
  // not when it was finished or skipped before
  assert.equal(shouldShowGuide({ days: sampleDays, prices: samplePrices, hasKey: false, seen: true }), false);
  // not when real saved data exists
  const realDay = { date: '2026-12-28', items: [{ name: 'Tubig', price: 15, count: 2, sample: false }], sample: false };
  assert.equal(shouldShowGuide({ days: [realDay], prices: samplePrices, hasKey: false, seen: false }), false);
  const realPrice = { id: 'x', name: 'Tubig', price: 15, sample: false };
  assert.equal(shouldShowGuide({ days: sampleDays, prices: [realPrice], hasKey: false, seen: false }), false);
  // an empty day is not data
  assert.equal(shouldShowGuide({ days: [{ date: '2026-12-28', items: [], sample: false }], prices: [], hasKey: false, seen: false }), true);
});

test('help: six short answers in 2 lines, with links to backup and the spreadsheet', () => {
  assert.equal(HELP_ITEMS.length, 6);
  assert.deepEqual(HELP_ITEMS.map((h) => h.key), ['blurry', 'busy', 'count', 'price', 'cleared', 'send']);
  for (const h of HELP_ITEMS) {
    assert.ok(h.q.length > 0 && h.q.length <= 40, `question is short: ${h.q}`);
    assert.ok(h.a.length > 0 && h.a.length <= 72, `answer fits 2 lines: ${h.a} (${h.a.length})`);
    assert.ok(!/API|IndexedDB|CSV|JSON|Web Share/i.test(`${h.q} ${h.a}`), `no jargon: ${h.q}`);
    assert.ok([null, 'backup', 'spreadsheet'].includes(h.action));
  }
  const byKey = Object.fromEntries(HELP_ITEMS.map((h) => [h.key, h]));
  assert.equal(byKey.blurry.action, null);
  assert.equal(byKey.busy.action, null);
  assert.equal(byKey.count.action, null);
  assert.equal(byKey.price.action, null);
  assert.equal(byKey.cleared.action, 'backup');
  assert.match(byKey.cleared.a, /backup/i);
  assert.equal(byKey.send.action, 'spreadsheet');
  assert.match(byKey.send.a, /Messenger|email/);
});

test('share: ready message with date, total and count', () => {
  assert.equal(
    todayShareText({ date: '2026-12-28', total: 1284.5, qty: 23, today: '2026-12-28' }),
    'Tindahan sales for Dec 28: ₱1,284.50, 23 items',
  );
  assert.equal(
    todayShareText({ date: '2026-11-20', total: 60, qty: 1, today: '2026-12-28' }),
    'Tindahan sales for Nov 20: ₱60.00, 1 item',
  );
  assert.equal(
    todayShareText({ date: '2026-12-01', total: 0, qty: 0, today: '2026-12-28' }),
    'Tindahan sales for Dec 1: ₱0.00, 0 items',
  );
  // adds the year for a day from another year
  assert.equal(
    todayShareText({ date: '2025-12-28', total: 10, qty: 2, today: '2026-12-28' }),
    'Tindahan sales for Dec 28, 2025: ₱10.00, 2 items',
  );
  // rounds to centavos like the rest of the app
  assert.equal(
    todayShareText({ date: '2026-12-05', total: 19.999, qty: 3, today: '2026-12-05' }),
    'Tindahan sales for Dec 5: ₱20.00, 3 items',
  );
  assert.equal(shareDateLabel('2026-12-28', '2026-12-28'), 'Dec 28');
  assert.equal(shareDateLabel('2026-01-03', ''), 'Jan 3');
  assert.equal(shareDateLabel('nope'), '');
  assert.equal(todayShareText({ date: '', total: 5, qty: 1 }), 'Tindahan sales for today: ₱5.00, 1 item');
});
