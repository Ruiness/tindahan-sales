// Checks for the parsing, matching and question logic. No browser, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeName, splitVariant, similarity, rankPriceMatches, parseAiResult, parseDateValue,
  createScanSession, CONFIDENCE_MIN, AUTO_MATCH_SCORE, AUTO_MATCH_MARGIN, ASK_MATCH_SCORE,
} from '../js/scan.js';

const PRICES = [
  { id: 'p-sky', name: 'Skyflakes', price: 8 },
  { id: 'p-marlboro', name: 'Marlboro', price: 10 },
  { id: 'p-marlboro-pula', name: 'Marlboro pula', price: 11 },
  { id: 'p-nescafe', name: 'Nescafe 3in1 (S)', price: 7 },
  { id: 'p-c2', name: 'C2', price: 12 },
  { id: 'p-coke', name: 'Coke Mismo', price: 12 },
  { id: 'p-piattos', name: 'Piattos', price: 15 },
  { id: 'p-kopiko', name: 'Kopiko 3in1', price: 7 },
  { id: 'p-bear', name: 'Bear Brand', price: 12 },
];

const DATE = '2026-12-28';

// Answer every question with the given function and collect the questions.
function run(session, responder) {
  const questions = [];
  for (let i = 0; i < 300; i += 1) {
    const q = session.nextQuestion();
    if (!q) return questions;
    questions.push(q);
    const a = responder ? responder(q) : undefined;
    if (a === undefined) throw new Error('No answer for question: ' + JSON.stringify(q));
    session.applyAnswer(q, a);
  }
  throw new Error('Questions did not finish.');
}

function newSession(aiResult, opts = {}) {
  return createScanSession({
    aiResult,
    selectedDate: DATE,
    priceItems: opts.prices || PRICES,
    aliases: opts.aliases || [],
  });
}

const line = (nameRaw, count, price = null, confidence = 0.95) => ({ name_raw: nameRaw, count, price, confidence });

// ---------- name helpers ----------

test('normalizeName keeps letters and numbers, drops punctuation', () => {
  assert.equal(normalizeName('  M. Pula '), 'm pula');
  assert.equal(normalizeName('Nescafe 3in1 (S)'), 'nescafe 3in1 s');
  assert.equal(normalizeName('Head & Shoulder'), 'head and shoulder');
  assert.equal(normalizeName("Lucky Me's"), 'lucky mes');
  assert.equal(normalizeName('???'), '');
});

test('splitVariant finds size and type words at the end', () => {
  assert.deepEqual(splitVariant('tide bar'), { base: 'tide', variant: 'bar' });
  assert.deepEqual(splitVariant('tide powder'), { base: 'tide', variant: 'powder' });
  assert.deepEqual(splitVariant('sprite 1 5'), { base: 'sprite', variant: '1 5' });
  assert.deepEqual(splitVariant('coke mismo'), { base: 'coke mismo', variant: null });
  assert.deepEqual(splitVariant('skyflakes'), { base: 'skyflakes', variant: null });
});

test('similarity: exact, typo, containment, tokens', () => {
  assert.equal(similarity('skyflakes', 'skyflakes'), 1);
  assert.ok(similarity('skyflak', 'skyflakes') > 0.85); // one letter missing
  assert.ok(similarity('marla', 'skyflakes') < ASK_MATCH_SCORE);
  assert.ok(similarity('m pula', 'marlboro pula') >= ASK_MATCH_SCORE); // one shared word
  assert.ok(similarity('m pula', 'marlboro pula') < AUTO_MATCH_SCORE);
  // "420 ketchup" vs "Ketchup" is close enough to ask about, but not an auto-match.
  assert.ok(similarity('420 ketchup', 'ketchup') >= ASK_MATCH_SCORE);
  assert.ok(similarity('420 ketchup', 'ketchup') < AUTO_MATCH_SCORE);
});

test('rankPriceMatches returns best first and skips the excluded item', () => {
  const rows = rankPriceMatches('skyflak', PRICES);
  assert.equal(rows[0].item.name, 'Skyflakes');
  assert.ok(rows[0].score >= AUTO_MATCH_SCORE);
  const withoutSky = rankPriceMatches('skyflak', PRICES, { excludeId: 'p-sky' });
  assert.ok(!withoutSky.some((r) => r.item.id === 'p-sky'));
});

// ---------- reading the model answer ----------

test('parseAiResult accepts JSON text, code fences and messy fields', () => {
  const text = '```json\n{"date":"2026-12-28","lines":[' +
    '{"name_raw":" Skyflakes ","count":"5","price":null,"confidence":"90"},' +
    '{"name_raw":"C2","count":null,"price":"₱12.50","confidence":0.8},' +
    '{"name_raw":"","count":3,"price":1,"confidence":0.9},' +
    'null,' +
    '{"name_raw":"Zero","count":0,"price":-5,"confidence":150}' +
    ']}\n```';
  const res = parseAiResult(text);
  assert.equal(res.dateRaw, '2026-12-28');
  assert.equal(res.lines.length, 3);
  assert.deepEqual(res.lines[0], { nameRaw: 'Skyflakes', count: 5, price: null, confidence: 0.9 });
  assert.deepEqual(res.lines[1], { nameRaw: 'C2', count: null, price: 12.5, confidence: 0.8 });
  assert.deepEqual(res.lines[2], { nameRaw: 'Zero', count: null, price: null, confidence: 1 });
});

test('parseAiResult finds the object inside extra text and rejects junk', () => {
  const res = parseAiResult('Here is the list: {"date": null, "lines": []} done');
  assert.equal(res.dateRaw, '');
  assert.deepEqual(res.lines, []);
  assert.throws(() => parseAiResult('not json at all'), /did not send a list/);
  assert.throws(() => parseAiResult('[1,2,3]'), /did not send a list/);
  assert.throws(() => parseAiResult(''), /did not send a list/);
});

test('parseDateValue understands the page date and refuses nonsense', () => {
  assert.equal(parseDateValue('2026-12-28'), '2026-12-28');
  assert.equal(parseDateValue('2026/12/28'), '2026-12-28');
  assert.equal(parseDateValue('December 28, 2026'), '2026-12-28');
  assert.equal(parseDateValue('DECEMBER 28, 2026 / LUNES'), '2026-12-28');
  assert.equal(parseDateValue('Dec 28, 2026'), '2026-12-28');
  assert.equal(parseDateValue('Dec 28', '2026-12-28'), '2026-12-28');
  // A December page scanned on January 2 belongs to the year before.
  assert.equal(parseDateValue('December 28', '2027-01-02'), '2026-12-28');
  assert.equal(parseDateValue('', DATE), null);
  assert.equal(parseDateValue(null, DATE), null);
  assert.equal(parseDateValue('unclear', DATE), null);
  assert.equal(parseDateValue('sometime last week', DATE), null);
  assert.equal(parseDateValue('2026-02-30', DATE), null);
  assert.equal(parseDateValue('1999-12-28', DATE), null);
});

// ---------- rules ----------

test('rule: known item + same saved price = no question', () => {
  const s = newSession({
    date: DATE,
    lines: [line('Skyflakes', 5, 8), line('C2', 3, 12), line('Nescafe 3in1 (S)', 2, null)],
  });
  const qs = run(s);
  assert.deepEqual(qs, []);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count]), [
    ['Skyflakes', 8, 5],
    ['C2', 12, 3],
    ['Nescafe 3in1 (S)', 7, 2], // no price in the photo: saved price is used silently
  ]);
  assert.ok(review.lines.every((l) => !l.isNew && !l.priceChanged));
  assert.equal(review.aliases.length, 0);
});

test('rule: known item, different price asks once, and again only for a new price', () => {
  const s = newSession({
    date: DATE,
    lines: [line('Skyflakes', 2, 10), line('Skyflakes', 3, 10), line('Skyflakes', 1, 12), line('C2', 4, 12)],
  });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'price-change');
    if (q.seenPrice === 10) {
      assert.equal(q.name, 'Skyflakes');
      assert.equal(q.savedPrice, 8);
      assert.equal(q.originalPrice, 8);
      return { price: 10 };
    }
    return { price: 12 };
  });
  assert.equal(qs.length, 2);
  assert.deepEqual(qs.map((q) => [q.name, q.savedPrice, q.seenPrice]), [['Skyflakes', 8, 10], ['Skyflakes', 10, 12]]);
  const review = s.getReview();
  assert.equal(review.lines.length, 2);
  const sky = review.lines.find((l) => l.name === 'Skyflakes');
  assert.equal(sky.count, 6);
  assert.equal(sky.price, 12);
  assert.equal(sky.priceChanged, true);
  assert.deepEqual(review.priceUpdates, [{ id: 'p-sky', price: 12 }]);
});

test('rule: price change answered "Change" to the old price keeps the old price', () => {
  const s = newSession({ date: DATE, lines: [line('Skyflakes', 2, 10)] });
  const qs = run(s, (q) => ({ price: q.originalPrice }));
  assert.equal(qs.length, 1);
  const review = s.getReview();
  assert.equal(review.lines[0].price, 8);
  assert.equal(review.lines[0].priceChanged, false);
  assert.deepEqual(review.priceUpdates, []);
});

test('rule: unsure name asks with a guess, the saved price hint, and up to 3 close matches', () => {
  const prices = [
    ...PRICES,
    { id: 'p-summit', name: 'Summit Mineral Water', price: 15 },
    { id: 'p-water', name: 'Wilkins Water', price: 18 },
    { id: 'p-mineral', name: 'Mineral Water', price: 14 },
  ];
  // "soanl min water" is the unclear text from the Dec 28 page. The read is unsure and
  // the matches are weak, so the names are offered as choices (with prices) and not as a guess.
  const s = newSession({ date: DATE, lines: [line('soanl min water', 4, 15, 0.4)] }, { prices });
  const qs = run(s, (q) => ({ action: 'pick', priceItemId: 'p-summit' }));
  assert.equal(qs.length, 1);
  const q = qs[0];
  assert.equal(q.type, 'name');
  assert.equal(q.rawName, 'soanl min water');
  assert.equal(q.price, 15);
  assert.equal(q.guess, null);
  assert.ok(q.matches.length >= 1 && q.matches.length <= 3);
  assert.equal(q.matches[0].name, 'Summit Mineral Water');
  assert.equal(q.matches[0].price, 15); // saved price is the hint
  const review = s.getReview();
  assert.equal(review.lines[0].name, 'Summit Mineral Water');
  assert.equal(review.lines[0].price, 15); // photo price equals saved price: no price question
  assert.deepEqual(review.aliases, [{ key: 'soanl min water', raw: 'soanl min water', name: 'Summit Mineral Water', priceItemId: 'p-summit' }]);
});

test('rule: an accepted guess or picked match is saved as an alias and not asked again', () => {
  const first = newSession({ date: DATE, lines: [line('M. pula', 6, 11, 0.9), line('C', 2, 12, 0.6)] });
  const qs = run(first, (q) => {
    if (q.type === 'name' && q.rawName === 'M. pula') {
      assert.equal(q.guess.name, 'Marlboro pula');
      assert.equal(q.guess.price, 11);
      return { action: 'accept-guess' };
    }
    // "C" is close to C2 and to other names: pick from the list.
    assert.equal(q.type, 'name');
    assert.equal(q.guess.name, 'C2');
    assert.ok(q.matches.length <= 3);
    return { action: 'pick', priceItemId: 'p-c2' };
  });
  assert.deepEqual(qs.map((q) => q.rawName), ['M. pula', 'C']);
  const review = first.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count]), [['Marlboro pula', 11, 6], ['C2', 12, 2]]);
  assert.deepEqual(review.aliases.map((a) => [a.key, a.name, a.priceItemId]), [
    ['m pula', 'Marlboro pula', 'p-marlboro-pula'],
    ['c', 'C2', 'p-c2'],
  ]);

  // Second scan: the same raw text, even with low confidence and a typo price, asks nothing.
  const second = newSession(
    { date: DATE, lines: [line('M. Pula', 3, 11, 0.2), line('C', 1, 12, 0.1)] },
    { aliases: review.aliases },
  );
  assert.deepEqual(run(second), []);
  assert.deepEqual(second.getReview().lines.map((l) => [l.name, l.count]), [['Marlboro pula', 3], ['C2', 1]]);
});

test('rule: a stale alias is ignored, so a deleted price item is asked again', () => {
  // The alias points to an item that was deleted from the price list.
  const aliases = [{ key: 'mar', raw: 'mar', name: 'Marlboro pula', priceItemId: 'p-gone' }];
  const prices = PRICES.filter((p) => p.name !== 'Marlboro pula');
  const s = newSession({ date: DATE, lines: [line('mar', 2, null, 0.9)] }, { aliases, prices });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'name');
    assert.equal(q.guess.name, 'Marlboro');
    return { action: 'accept-guess' };
  });
  assert.equal(qs.length, 1);
  assert.equal(s.getReview().lines[0].name, 'Marlboro');
});

test('rule: very close sure read matches without a question and learns the alias', () => {
  const s = newSession({ date: DATE, lines: [line('marlbro', 4, 10, 0.95)] });
  assert.deepEqual(run(s), []);
  const review = s.getReview();
  assert.equal(review.lines[0].name, 'Marlboro');
  assert.equal(review.lines[0].count, 4);
  assert.deepEqual(review.aliases.map((a) => [a.key, a.name]), [['marlbro', 'Marlboro']]);
});

test('rule: unsure read with no close match asks for a new name', () => {
  const s = newSession({ date: DATE, lines: [line('hopior', 3, 8, 0.3)] });
  const qs = run(s, (q) => ({ action: 'new', name: 'Biogesic' }));
  assert.equal(qs.length, 1);
  assert.equal(qs[0].guess, null);
  const review = s.getReview();
  assert.equal(review.lines[0].name, 'Biogesic');
  assert.equal(review.lines[0].price, 8); // the photo had a price, so no price question
  assert.equal(review.lines[0].isNew, true);
  assert.deepEqual(review.aliases, [{ key: 'hopior', raw: 'hopior', name: 'Biogesic', priceItemId: null }]);
});

test('rule: new item asks the name, then the price when the photo has none', () => {
  const s = newSession({ date: DATE, lines: [line('Hansel', 6, 10, 0.92), line('badge', null, null, 0.95)] });
  const qs = run(s, (q) => {
    if (q.type === 'name' && q.rawName === 'Hansel') {
      assert.equal(q.guess, null);
      assert.equal(q.isNew, true);
      return { action: 'keep-raw' };
    }
    if (q.type === 'name') return { action: 'keep-raw' };
    if (q.type === 'new-price') return { price: 5 };
    if (q.type === 'count') return { count: 2 };
    throw new Error('Unexpected question ' + JSON.stringify(q));
  });
  assert.deepEqual(qs.map((q) => [q.type, q.rawName || q.name]), [
    ['name', 'Hansel'],
    ['name', 'badge'],
    ['new-price', 'badge'],
    ['count', 'badge'],
  ]);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count, l.isNew]), [
    ['Hansel', 10, 6, true],
    ['badge', 5, 2, true],
  ]);
  // The name typed is the same as the raw text, so no alias is needed.
  assert.equal(review.aliases.length, 0);
});

test('rule: same item on two lines adds into one row (Skyflakes, C2 on Dec 28)', () => {
  const s = newSession({
    date: DATE,
    lines: [line('Skyflakes', 5, null), line('Skyflakes', 3, null), line('C2', 8, 12), line('C2', 2, 12)],
  });
  assert.deepEqual(run(s), []);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count]), [['Skyflakes', 8, 8], ['C2', 12, 10]]);
});

test('rule: missing count is flagged and asked; removing drops the line', () => {
  const s = newSession({ date: DATE, lines: [line('Skyflakes', null, null), line('420 ketchup', null, null, 0.8)] });
  const qs = run(s, (q) => {
    if (q.type === 'name') return { action: 'keep-raw' };
    if (q.type === 'new-price') return { price: 15 };
    if (q.type === 'count' && q.name === 'Skyflakes') return { count: 4 };
    if (q.type === 'count') return { remove: true };
    throw new Error('Unexpected question ' + JSON.stringify(q));
  });
  assert.deepEqual(qs.map((q) => q.type), ['count', 'name', 'new-price', 'count']);
  assert.equal(qs[0].name, 'Skyflakes');
  assert.equal(qs[3].name, '420 ketchup');
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.count]), [['Skyflakes', 4]]);
  assert.equal(review.removedCount, 1);
});

test('rule: a count that is 0 or negative in the model answer is treated as missing', () => {
  const s = newSession({ date: DATE, lines: [{ name_raw: 'Skyflakes', count: 0, price: null, confidence: 1 }] });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'count');
    return { count: 1 };
  });
  assert.equal(qs.length, 1);
  assert.equal(s.getReview().lines[0].count, 1);
});

test('rule: family with two saved prices asks once and accepts clear names', () => {
  const prices = [...PRICES, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }, { id: 'p-tide-pow', name: 'Tide Powder', price: 20 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 5, 10), line('Tide', 2, 20)] }, { prices });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'size-group');
    assert.equal(q.kind, 'family');
    assert.equal(q.base, 'tide');
    assert.equal(q.allNamed, true);
    assert.deepEqual(q.entries.map((e) => [e.price, e.name]), [[10, 'Tide Bar'], [20, 'Tide Powder']]);
    return { names: q.entries.map((e) => ({ price: e.price, name: e.name })) };
  });
  assert.equal(qs.length, 1);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count, l.isNew]), [
    ['Tide Bar', 10, 5, false],
    ['Tide Powder', 20, 2, false],
  ]);
  assert.deepEqual(review.renames, []);
});

test('rule: family names learned once are suggested next time without typing', () => {
  // After the first scan saved "Tide Bar" 10 and "Tide Powder" 20, the next scan only needs "Yes".
  const prices = [...PRICES, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }, { id: 'p-tide-pow', name: 'Tide Powder', price: 20 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 1, 10), line('Tide', 1, 20)] }, { prices });
  const qs = run(s, (q) => ({ names: q.entries.map((e) => ({ price: e.price, name: e.name })) }));
  assert.equal(qs.length, 1);
  assert.equal(qs[0].allNamed, true);
  assert.deepEqual(qs[0].entries.map((e) => [e.price, e.name]), [[10, 'Tide Bar'], [20, 'Tide Powder']]);
  assert.deepEqual(s.getReview().lines.map((l) => [l.name, l.price, l.count]), [['Tide Bar', 10, 1], ['Tide Powder', 20, 1]]);
});

test('rule: a new name with two prices gets clear names and links a saved size when known', () => {
  // Only "Tide Bar" 10 is saved. The page has "Tide" at 10 and 20.
  const prices = [...PRICES, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 5, 20), line('Tide', 2, 10)] }, { prices });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'size-group');
    assert.equal(q.kind, 'split');
    assert.equal(q.allNamed, false);
    assert.deepEqual(q.entries.map((e) => [e.price, e.name]), [[10, 'Tide Bar'], [20, '']]);
    return { names: [{ price: 10, name: 'Tide Bar' }, { price: 20, name: 'Tide Powder' }] };
  });
  assert.equal(qs.length, 1);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count, l.isNew]), [
    ['Tide Powder', 20, 5, true],
    ['Tide Bar', 10, 2, false],
  ]);
  assert.deepEqual(review.renames, []);
  assert.deepEqual(review.priceUpdates, []);
});

test('rule: duplicate names for two prices are refused', () => {
  const s = newSession({ date: DATE, lines: [line('Tide', 1, 10), line('Tide', 1, 20)] }, { prices: PRICES });
  const q = s.nextQuestion();
  assert.equal(q.type, 'size-group');
  assert.equal(q.kind, 'split');
  assert.throws(() => s.applyAnswer(q, { names: [{ price: 10, name: 'Tide' }, { price: 20, name: 'tide' }] }), /different name/);
  assert.throws(() => s.applyAnswer(q, { names: [{ price: 10, name: 'Tide Bar' }] }), /Type a name for each price/);
});

test('rule: an exact saved item with two prices asks price-change questions, not a size question', () => {
  const s = newSession({ date: DATE, lines: [line('Skyflakes', 2, 10), line('Skyflakes', 1, 12)] });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'price-change');
    return { price: q.seenPrice };
  });
  assert.deepEqual(qs.map((q) => [q.savedPrice, q.seenPrice]), [[8, 10], [10, 12]]);
  assert.equal(s.getReview().lines[0].count, 3);
});

test('rule: family already saved with clear names and one price on the page = no question', () => {
  const prices = [...PRICES, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }, { id: 'p-tide-pow', name: 'Tide Powder', price: 20 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 4, 20)] }, { prices });
  assert.deepEqual(run(s), []);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count]), [['Tide Powder', 20, 4]]);
});

test('rule: family item with no price asks which size once, then uses that saved price', () => {
  const prices = [...PRICES, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }, { id: 'p-tide-pow', name: 'Tide Powder', price: 20 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 3, null)] }, { prices });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'size-choice');
    assert.deepEqual(q.options.map((o) => [o.name, o.price]), [['Tide Bar', 10], ['Tide Powder', 20]]);
    return { priceItemId: 'p-tide-pow' };
  });
  assert.equal(qs.length, 1);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count]), [['Tide Powder', 20, 3]]);
  // A bare family name is never saved as an alias to one size.
  assert.equal(review.aliases.length, 0);
});

test('rule: a family item that keeps a generic saved item can also get a new clear size', () => {
  const prices = [...PRICES, { id: 'p-tide', name: 'Tide', price: 15 }, { id: 'p-tide-bar', name: 'Tide Bar', price: 10 }];
  const s = newSession({ date: DATE, lines: [line('Tide', 2, 10), line('Tide', 3, 15)] }, { prices });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'size-group');
    assert.equal(q.kind, 'family');
    assert.deepEqual(q.entries.map((e) => [e.price, e.name]), [[10, 'Tide Bar'], [15, '']]);
    return { names: [{ price: 10, name: 'Tide Bar' }, { price: 15, name: 'Tide Powder' }] };
  });
  assert.equal(qs.length, 1);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count, l.isNew]), [
    ['Tide Bar', 10, 2, false],
    ['Tide Powder', 15, 3, false],
  ]);
  assert.deepEqual(review.renames, [{ id: 'p-tide', name: 'Tide Powder', price: 15 }]);
});

// ---------- date questions ----------

test('date missing: keep the selected day, keep the selected day, ask once and accept', () => {
  const s = newSession({ date: null, lines: [line('Skyflakes', 1, null)] });
  const qs = run(s, (q) => {
    assert.equal(q.type, 'date');
    assert.equal(q.kind, 'missing');
    assert.equal(q.selectedDate, DATE);
    assert.equal(q.aiDate, null);
    return { accept: true };
  });
  assert.equal(qs.length, 1);
  assert.equal(s.getReview().date, DATE);
});

test('date different: ask once, accept or pick another day', () => {
  const s1 = newSession({ date: '2026-12-27', lines: [line('Skyflakes', 1, null)] });
  const qs1 = run(s1, (q) => {
    assert.equal(q.kind, 'different');
    assert.equal(q.aiDate, '2026-12-27');
    assert.equal(q.selectedDate, DATE);
    return { accept: true };
  });
  assert.equal(qs1.length, 1);
  assert.equal(s1.getReview().date, '2026-12-27');

  const s2 = newSession({ date: 'December 27, 2026', lines: [line('Skyflakes', 1, null)] });
  run(s2, (q) => ({ date: '2026-12-26' }));
  assert.equal(s2.getReview().date, '2026-12-26');

  const s3 = newSession({ date: '2026-12-27', lines: [line('Skyflakes', 1, null)] });
  assert.throws(() => s3.applyAnswer(s3.nextQuestion(), { date: 'nope' }), /Pick a date first/);
});

test('date on the page same as selected: no date question', () => {
  const s = newSession({ date: 'December 28, 2026', lines: [line('Skyflakes', 1, null)] });
  assert.deepEqual(run(s), []);
  assert.equal(s.getReview().date, DATE);
});

// ---------- review edits + validation ----------

test('review lines are editable and removable, with clear errors', () => {
  const s = newSession({ date: DATE, lines: [line('Skyflakes', 5, 10), line('C2', 2, 12)] });
  run(s, () => ({ price: 10 }));
  const review = s.getReview();
  const sky = review.lines.find((l) => l.name === 'Skyflakes');
  s.updateReviewLine(sky.id, { name: ' Skyflakes X ', price: '11.50', count: '7' });
  assert.equal(sky.name, 'Skyflakes X');
  assert.equal(sky.price, 11.5);
  assert.equal(sky.count, 7);
  // Editing the price of a changed-price line updates the price list change too.
  assert.deepEqual(review.priceUpdates, [{ id: 'p-sky', price: 11.5 }]);
  assert.throws(() => s.updateReviewLine(sky.id, { name: '  ' }), /Enter an item name/);
  assert.throws(() => s.updateReviewLine(sky.id, { price: 'abc' }), /price/);
  assert.throws(() => s.updateReviewLine(sky.id, { count: 0 }), /how many/);
  assert.throws(() => s.updateReviewLine('missing', { count: 1 }), /not in the list/);

  const c2 = review.lines.find((l) => l.name === 'C2');
  assert.equal(s.removeReviewLine(c2.id), 1);
  assert.deepEqual(s.getReview().lines.map((l) => l.name), ['Skyflakes X']);
  assert.equal(s.getReview().removedCount, 1);
});

test('getReview refuses to build while a question is open', () => {
  const s = newSession({ date: DATE, lines: [line('Skyflakes', null, null)] });
  assert.throws(() => s.getReview(), /Answer all the questions/);
});

test('new item named again later in the same scan keeps one price and one question', () => {
  const s = newSession({ date: DATE, lines: [line('itlog', 6, null, 0.95), line('Itlog', 4, null, 0.9)] });
  const qs = run(s, (q) => {
    if (q.type === 'name') return { action: 'keep-raw' };
    if (q.type === 'new-price') return { price: 9 };
    throw new Error('Unexpected question ' + JSON.stringify(q));
  });
  assert.deepEqual(qs.map((q) => q.type), ['name', 'new-price']);
  const review = s.getReview();
  assert.equal(review.lines.length, 1);
  assert.deepEqual([review.lines[0].name, review.lines[0].price, review.lines[0].count], ['itlog', 9, 10]);
});

test('a new item can be linked to an existing saved item when the user picks it', () => {
  const s = newSession({ date: DATE, lines: [line('Hansel', 2, 9, 0.95)] });
  const qs = run(s, (q) => {
    if (q.type === 'name') return { action: 'pick', priceItemId: 'p-piattos' };
    assert.equal(q.type, 'price-change');
    return { price: q.seenPrice };
  });
  assert.deepEqual(qs.map((q) => q.type), ['name', 'price-change']);
  const review = s.getReview();
  assert.deepEqual(review.lines.map((l) => [l.name, l.price, l.count, l.priceChanged]), [['Piattos', 9, 2, true]]);
  assert.deepEqual(review.priceUpdates, [{ id: 'p-piattos', price: 9 }]);
  assert.deepEqual(review.aliases.map((a) => [a.key, a.name]), [['hansel', 'Piattos']]);
});

test('Dec 28 2026 page: the checks from test-cases.md in one scan', () => {
  // A mocked AI answer shaped like the real page: two columns, tally counts, few prices.
  const prices = [
    ...PRICES,
    { id: 'p-winston', name: 'Winston', price: 9 },
    { id: 'p-ketchup', name: 'Ketchup', price: 15 },
  ];
  const ai = {
    date: '2026-12-28',
    lines: [
      line('Nescafe 3in1 (S)', 8, null),          // known item, no price on page
      line('itlog', 12, 9, 0.9),                   // new item, price on page
      line('Winston', 5, 9),                       // known item + same saved price
      line('M. pula', 7, null, 0.9),               // unclear short name, price hint from list
      line('Skyflakes', 5, null),                  // first line
      line('skyflak', 3, 10, 0.6),                 // same item, wrote differently, price changed
      line('C2', 8, 12),                           // known item + same price
      line('C2', 2, 12),                           // same item again: adds up
      line('420 ketchup', null, 15, 0.5),          // no count visible: must be flagged
      line('hopior', 4, 8, 0.3),                   // unclear name, no close match
    ],
  };
  const s = createScanSession({ aiResult: ai, selectedDate: DATE, priceItems: prices, aliases: [] });

  const seenTypes = [];
  const qs = run(s, (q) => {
    seenTypes.push(q.type);
    if (q.type === 'name' && q.rawName === 'M. pula') {
      assert.equal(q.guess.name, 'Marlboro pula');
      assert.equal(q.guess.price, 11); // saved price is the hint
      return { action: 'accept-guess' };
    }
    if (q.type === 'name' && q.rawName === 'skyflak') {
      // "skyflak" is close to Skyflakes and nothing else is near it, with low confidence.
      assert.equal(q.guess.name, 'Skyflakes');
      return { action: 'accept-guess' };
    }
    if (q.type === 'name' && q.rawName === '420 ketchup') {
      assert.equal(q.guess.name, 'Ketchup');
      assert.equal(q.guess.price, 15);
      return { action: 'accept-guess' };
    }
    if (q.type === 'name' && q.rawName === 'hopior') {
      assert.equal(q.guess, null);
      return { action: 'new', name: 'Biogesic' };
    }
    if (q.type === 'name') {
      // "itlog" is a new item; the name is fine as written.
      assert.equal(q.rawName, 'itlog');
      assert.equal(q.guess, null);
      return { action: 'keep-raw' };
    }
    if (q.type === 'price-change') {
      assert.equal(q.name, 'Skyflakes');
      assert.equal(q.savedPrice, 8);
      assert.equal(q.seenPrice, 10);
      return { price: 10 };
    }
    if (q.type === 'count') {
      assert.equal(q.name, 'Ketchup');
      return { count: 3 };
    }
    throw new Error('Unexpected question ' + JSON.stringify(q));
  });

  // Check 6: known item + known price gives no question. Check 5: date read as 2026-12-28.
  assert.ok(!seenTypes.includes('date'));
  assert.ok(!qs.some((q) => q.name === 'Nescafe 3in1 (S)'));
  assert.ok(!qs.some((q) => q.name === 'C2'));
  assert.ok(!qs.some((q) => q.type === 'price-change' && q.name === 'C2'));

  // Check 3: unclear name asks once, with the price hint.
  const pula = qs.find((q) => q.rawName === 'M. pula');
  assert.equal(pula.type, 'name');
  assert.equal(pula.guess.price, 11);

  // Check 4: "420 ketchup" with no count is flagged.
  const ketchupCount = qs.find((q) => q.type === 'count' && q.name === 'Ketchup');
  assert.ok(ketchupCount);

  const review = s.getReview();
  assert.equal(review.date, '2026-12-28');
  const byName = Object.fromEntries(review.lines.map((l) => [l.name, l]));
  // Check 2: Skyflakes twice adds into one row.
  assert.equal(byName.Skyflakes.count, 8);
  assert.equal(byName.Skyflakes.price, 10);
  assert.equal(byName.Skyflakes.priceChanged, true);
  // C2 twice adds into one row.
  assert.equal(byName.C2.count, 10);
  assert.equal(byName.C2.price, 12);
  assert.equal(byName.C2.priceChanged, false);
  // Check 1: counts kept.
  assert.equal(byName['Nescafe 3in1 (S)'].count, 8);
  assert.equal(byName['Nescafe 3in1 (S)'].price, 7);
  assert.equal(byName.Winston.count, 5);
  assert.equal(byName['Marlboro pula'].count, 7);
  assert.equal(byName.itlog.count, 12);
  assert.equal(byName.Biogesic.count, 4);
  assert.equal(byName.Ketchup.count, 3);
  assert.equal(byName.Ketchup.price, 15);
  // Price change and new items are reported for saving.
  assert.deepEqual(review.priceUpdates, [{ id: 'p-sky', price: 10 }]);
  assert.deepEqual(review.aliases.map((a) => [a.key, a.name]).sort(), [
    ['420 ketchup', 'Ketchup'], ['hopior', 'Biogesic'], ['m pula', 'Marlboro pula'], ['skyflak', 'Skyflakes']].sort());
});

test('threshold constants stay in a sane order', () => {
  assert.ok(CONFIDENCE_MIN > 0.5 && CONFIDENCE_MIN < 1);
  assert.ok(AUTO_MATCH_SCORE > ASK_MATCH_SCORE);
  assert.ok(AUTO_MATCH_MARGIN > 0);
});
