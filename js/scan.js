// Reading, matching and question logic for the photo reader.
// This file has no DOM and no network calls, so it is easy to test with mocked AI answers.
import { round2, parsePrice, parseCount } from './store.js';

export const CONFIDENCE_MIN = 0.7;      // below this, the model is not sure of the name
export const AUTO_MATCH_SCORE = 0.86;   // name is close enough to a saved item with no question
export const AUTO_MATCH_MARGIN = 0.08;  // the best match must be clearly better than the next one
export const ASK_MATCH_SCORE = 0.45;    // close enough to offer as a guess
export const MIN_MATCH_SCORE = 0.35;    // show as a close match
export const LOW_CONF_GUESS_SCORE = 0.6; // an unsure read needs a match this close to be shown as a guess

// Trailing words that make an item a size or type of a base item (Tide Bar, Tide Powder).
export const VARIANT_WORDS = [
  'bar', 'powder', 'sachet', 'bottle', 'pack', 'stick', 'can', 'pouch', 'tube', 'box', 'jar', 'tub',
  'small', 'medium', 'large', 'big', 'solo', 'twin', 'regular',
  '1l', '1 5l', '1 5', '500ml', '8oz', '12oz', '1kg', '500g', '250ml', '330ml',
];
const VARIANT_SUFFIXES = [...VARIANT_WORDS].sort((a, b) => b.length - a.length);

export function cleanName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeName(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function splitVariant(normalizedKey) {
  for (const word of VARIANT_SUFFIXES) {
    if (normalizedKey.endsWith(' ' + word)) {
      const base = normalizedKey.slice(0, -(word.length + 1)).trim();
      if (base) return { base, variant: word };
    }
  }
  return { base: normalizedKey, variant: null };
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// 0 to 1. How close two normalized names are.
export function similarity(aKey, bKey) {
  if (!aKey || !bKey) return 0;
  if (aKey === bKey) return 1;
  const maxLen = Math.max(aKey.length, bKey.length);
  const minLen = Math.min(aKey.length, bKey.length);
  const lev = 1 - levenshtein(aKey, bKey) / maxLen;
  let contain = 0;
  if (aKey.includes(bKey) || bKey.includes(aKey)) {
    contain = 0.55 + 0.45 * (minLen / maxLen);
  }
  const ta = aKey.split(' ');
  const tb = bKey.split(' ');
  const setB = new Set(tb);
  let overlap = 0;
  for (const t of ta) if (setB.has(t)) overlap += 1;
  const tok = 0.9 * (overlap / Math.max(ta.length, tb.length));
  return Math.max(lev, contain, tok);
}

export function rankPriceMatches(rawName, priceItems, opts = {}) {
  const key = normalizeName(rawName);
  if (!key) return [];
  const minScore = opts.minScore ?? MIN_MATCH_SCORE;
  const rows = [];
  for (const item of priceItems || []) {
    if (opts.excludeId && item.id === opts.excludeId) continue;
    const score = similarity(key, normalizeName(item.name));
    if (score >= minScore) rows.push({ item, score });
  }
  rows.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'en', { sensitivity: 'base' }));
  return rows;
}

// ---------- parsing the model answer ----------

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH_PATTERN = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

export function isValidDateStr(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// Turn whatever the model wrote for the date into YYYY-MM-DD, or null.
export function parseDateValue(value, selectedDate = null) {
  const s = cleanName(value);
  if (!s || /^(null|none|unknown|unclear|n\/a|-|\?+)$/i.test(s)) return null;

  let y = null;
  let m = null;
  let d = null;

  const iso = s.match(/(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})/);
  if (iso) {
    y = Number(iso[1]);
    m = Number(iso[2]);
    d = Number(iso[3]);
  } else {
    const wordMonth = s.toLowerCase().match(new RegExp(`\\b(${MONTH_PATTERN})\\b`));
    if (wordMonth) {
      m = MONTHS[wordMonth[1].slice(0, 3)];
      const rest = s.replace(new RegExp(wordMonth[0], 'i'), ' ');
      const yearMatch = rest.match(/\b(19|20)\d{2}\b/);
      if (yearMatch) y = Number(yearMatch[0]);
      const daySource = rest.replace(/\b(19|20)\d{2}\b/, ' ');
      const dayMatch = daySource.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
      if (dayMatch) d = Number(dayMatch[1]);
      if (!y && selectedDate && isValidDateStr(selectedDate)) {
        y = Number(selectedDate.slice(0, 4));
        const selMonth = Number(selectedDate.slice(5, 7));
        // A December page scanned on January 2 is from last year.
        if (m - selMonth >= 6) y -= 1;
      }
    }
  }

  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (y < 2000 || y > 2100) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseCountValue(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const n = Math.trunc(value);
    return n === value && n >= 1 && n <= 99999 ? n : null;
  }
  const s = String(value).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 99999 ? n : null;
}

function parsePriceValue(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 && value <= 100000 ? round2(value) : null;
  }
  const s = String(value).trim();
  if (!s) return null;
  const match = s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 && n <= 100000 ? round2(n) : null;
}

function parseConfidence(value) {
  if (value == null || value === '') return 0.5;
  let n = Number(value);
  if (!Number.isFinite(n)) return 0.5;
  if (n > 1 && n <= 100) n /= 100;
  return Math.max(0, Math.min(1, n));
}

// Accepts the model text (JSON, maybe in code fences) or the parsed object.
export function parseAiResult(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    let text = raw.trim();
    const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fence) text = fence[1].trim();
    if (!text.startsWith('{')) {
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start >= 0 && end > start) text = text.slice(start, end + 1);
    }
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('The reader did not send a list. Try again.');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The reader did not send a list. Try again.');
  }

  const dateRaw = typeof data.date === 'string' ? data.date.trim() : '';
  const rawLines = Array.isArray(data.lines) ? data.lines : [];
  const lines = [];
  for (const row of rawLines) {
    if (!row || typeof row !== 'object') continue;
    const nameRaw = cleanName(row.name_raw ?? row.nameRaw ?? row.name ?? row.item ?? '');
    if (!nameRaw) continue;
    lines.push({
      nameRaw,
      count: parseCountValue(row.count),
      price: parsePriceValue(row.price),
      confidence: parseConfidence(row.confidence),
    });
  }
  return { dateRaw, lines };
}

// ---------- the scan session ----------

export function createScanSession({ aiResult, selectedDate, priceItems = [], aliases = [] }) {
  if (!isValidDateStr(selectedDate)) throw new Error('Pick the day first.');
  const parsed = parseAiResult(aiResult);

  // Working copy of the price list. Changes made during the scan are saved later.
  const prices = (priceItems || []).map((p) => ({
    id: p.id,
    name: cleanName(p.name),
    price: round2(Number(p.price) || 0),
    sample: !!p.sample,
  }));

  const aliasMap = new Map();
  for (const a of aliases || []) {
    if (a && a.key) aliasMap.set(a.key, { key: a.key, raw: a.raw || a.key, name: a.name || '', priceItemId: a.priceItemId || null });
  }

  // ----- date -----
  const aiDate = parseDateValue(parsed.dateRaw, selectedDate);
  let targetDate = selectedDate;
  let dateResolved = false;
  let dateQuestion = null;
  if (aiDate && aiDate === selectedDate) {
    dateResolved = true;
  } else if (aiDate) {
    dateQuestion = { type: 'date', kind: 'different', aiDate, selectedDate };
  } else {
    dateQuestion = { type: 'date', kind: 'missing', aiDate: null, selectedDate };
  }

  // ----- drafts -----
  let seq = 0;
  const drafts = parsed.lines.map((line) => {
    seq += 1;
    return {
      id: 'd' + seq,
      order: seq,
      rawName: line.nameRaw,
      rawKey: normalizeName(line.nameRaw),
      count: line.count,
      price: line.price,
      confidence: line.confidence,
      name: null,
      priceItemId: null,
      isNew: false,
      priceChanged: false,
      nameResolved: false,
      priceResolved: false,
      countResolved: false,
      removed: false,
      groupId: null,
      origSavedPrice: null,
    };
  });

  // ----- size families in the price list (Tide Bar 10, Tide Powder 20) -----
  const families = new Map();
  for (const item of prices) {
    const n = normalizeName(item.name);
    if (!n) continue;
    const { base, variant } = splitVariant(n);
    if (!base || !variant) continue;
    if (!families.has(base)) families.set(base, { base, items: [] });
    families.get(base).items.push({ ...item, variant, key: n });
  }
  for (const [base, fam] of [...families]) {
    for (const item of prices) {
      const n = normalizeName(item.name);
      if (n === base && !fam.items.some((x) => x.id === item.id)) {
        fam.items.push({ ...item, variant: null, key: n });
      }
    }
    if (fam.items.length < 2) families.delete(base);
    else fam.items.sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
  }

  const familiesByBase = new Map(families);

  // ----- groups: same bare name for a family, or same raw name with two prices -----
  const groups = [];
  const familyByBase = new Map();

  for (const [base, fam] of familiesByBase) {
    const members = drafts.filter((d) => d.rawKey === base && !aliasMap.has(d.rawKey));
    if (!members.length) continue;
    const group = { id: 'g' + (groups.length + 1), kind: 'family', base, family: fam, members, resolved: false };
    groups.push(group);
    familyByBase.set(base, group);
    for (const d of members) d.groupId = group.id;
  }

  const byRawKey = new Map();
  for (const d of drafts) {
    if (d.groupId || !d.rawKey || aliasMap.has(d.rawKey)) continue;
    // An exact saved item with two different prices on the page is handled by
    // price-change questions, not by the size question.
    if (prices.some((p) => normalizeName(p.name) === d.rawKey)) continue;
    if (!byRawKey.has(d.rawKey)) byRawKey.set(d.rawKey, []);
    byRawKey.get(d.rawKey).push(d);
  }
  for (const [key, members] of byRawKey) {
    const distinct = new Set(members.filter((d) => d.price != null).map((d) => d.price));
    if (distinct.size >= 2) {
      const group = { id: 'g' + (groups.length + 1), kind: 'split', base: key, family: null, members, resolved: false };
      groups.push(group);
      for (const d of members) d.groupId = group.id;
    }
  }

  // ----- session memory -----
  const priceDecisions = new Map(); // `${itemId}|${seenPrice}` -> final price
  const acceptedPrices = new Map(); // itemId -> newest accepted price
  const renames = new Map();        // itemId -> { id, name, price }
  const aliasesNew = new Map();     // rawKey -> alias record
  const sessionNew = new Map();     // normalized new item name -> display name
  const newItemPrices = new Map();  // normalized new item name -> price learned in this scan
  let removedCount = 0;
  let review = null;

  function resolveAliasItem(alias) {
    if (!alias) return null;
    if (alias.priceItemId) {
      const byId = prices.find((p) => p.id === alias.priceItemId);
      if (byId) return byId;
    }
    const nk = normalizeName(alias.name);
    return nk ? prices.find((p) => normalizeName(p.name) === nk) || null : null;
  }

  function addAlias(draft, name, priceItemId) {
    const nk = normalizeName(name);
    if (!draft.rawKey || !nk || draft.rawKey === nk) return;
    const record = { key: draft.rawKey, raw: draft.rawName, name, priceItemId: priceItemId || null };
    aliasesNew.set(draft.rawKey, record);
    aliasMap.set(draft.rawKey, record);
  }

  function toGuess(item) {
    return { name: item.name, priceItemId: item.id, price: item.price };
  }

  function matchList(ranked, excludeId) {
    const seen = new Set();
    const out = [];
    for (const row of ranked) {
      if (excludeId && row.item.id === excludeId) continue;
      if (seen.has(row.item.id)) continue;
      seen.add(row.item.id);
      out.push(toGuess(row.item));
      if (out.length === 3) break;
    }
    return out;
  }

  function assignKnown(draft, item, { alias = false } = {}) {
    draft.name = item.name;
    draft.priceItemId = item.id;
    draft.isNew = false;
    draft.origSavedPrice = item.price;
    draft.nameResolved = true;
    if (alias) addAlias(draft, item.name, item.id);
  }

  function assignNew(draft, name) {
    draft.name = name;
    draft.priceItemId = null;
    draft.isNew = true;
    draft.origSavedPrice = null;
    draft.nameResolved = true;
    const nk = normalizeName(name);
    sessionNew.set(nk, name);
    if (draft.price != null && !newItemPrices.has(nk)) newItemPrices.set(nk, draft.price);
  }

  // Decide the name for a line with no group, or return a question.
  function resolveNameOrQuestion(draft) {
    const key = draft.rawKey;
    const conf = draft.confidence ?? 0.5;

    if (!key) {
      return { type: 'name', draftId: draft.id, rawName: draft.rawName, count: draft.count, price: draft.price, guess: null, matches: [], isNew: true };
    }

    // 1. An alias means this exact raw text was already answered before.
    const alias = aliasMap.get(key);
    if (alias) {
      const item = resolveAliasItem(alias);
      if (item) {
        assignKnown(draft, item);
        return null;
      }
      const newName = alias.name || '';
      if (newName) {
        const sessionNamed = sessionNew.get(normalizeName(newName)) || (prices.some((p) => normalizeName(p.name) === normalizeName(newName)) ? newName : '');
        if (sessionNamed) {
          assignNew(draft, sessionNamed);
          return null;
        }
      }
    }

    // 2. Same new item already named in this scan.
    const sessionName = sessionNew.get(key);
    if (sessionName) {
      assignNew(draft, sessionName);
      return null;
    }

    const ranked = rankPriceMatches(key, prices);
    const top = ranked[0] || null;
    const second = ranked[1] || null;

    // 3. Exact saved name.
    const exact = prices.find((p) => normalizeName(p.name) === key);
    if (exact) {
      if (conf >= CONFIDENCE_MIN) {
        assignKnown(draft, exact);
        return null;
      }
      return {
        type: 'name', draftId: draft.id, rawName: draft.rawName, count: draft.count, price: draft.price, confidence: conf,
        guess: toGuess(exact), matches: matchList(ranked, exact.id), isNew: false,
      };
    }

    // 4. Close fuzzy match, sure read, clearly the best one.
    if (top && top.score >= AUTO_MATCH_SCORE && (top.score - (second ? second.score : 0)) >= AUTO_MATCH_MARGIN && conf >= CONFIDENCE_MIN) {
      assignKnown(draft, top.item, { alias: true });
      return null;
    }

    // 5. A likely match: ask, with the guess and up to 3 other close matches.
    // An unsure read with only a weak match gets no guess: just the close matches as choices.
    if (top && top.score >= ASK_MATCH_SCORE) {
      if (!(conf < CONFIDENCE_MIN && top.score < LOW_CONF_GUESS_SCORE)) {
        return {
          type: 'name', draftId: draft.id, rawName: draft.rawName, count: draft.count, price: draft.price, confidence: conf,
          guess: toGuess(top.item), matches: matchList(ranked, top.item.id), isNew: false,
        };
      }
      return {
        type: 'name', draftId: draft.id, rawName: draft.rawName, count: draft.count, price: draft.price, confidence: conf,
        guess: null, matches: matchList(ranked, null), isNew: true,
      };
    }

    // 6. Nothing close: ask the name. It is a new item, or the read was unsure.
    return {
      type: 'name', draftId: draft.id, rawName: draft.rawName, count: draft.count, price: draft.price, confidence: conf,
      guess: null, matches: matchList(ranked, null), isNew: true,
    };
  }

  function proposeForPrice(baseKey, price) {
    const candidates = prices.filter((p) => {
      const n = normalizeName(p.name);
      return n !== baseKey && n.startsWith(baseKey + ' ') && p.price === price;
    });
    return candidates.length === 1 ? candidates[0] : null;
  }

  // Returns a size-group question, or null (some sizes resolved without a question).
  function questionForGroup(group) {
    const active = group.members.filter((d) => !d.removed && !d.nameResolved);
    if (!active.length) {
      group.resolved = true;
      return null;
    }

    if (group.kind === 'family') {
      const priced = active.filter((d) => d.price != null);
      const distinct = [...new Set(priced.map((d) => d.price))].sort((a, b) => a - b);

      if (distinct.length === 1) {
        // One price on the page: no question if it picks exactly one clear saved item.
        const clear = group.family.items.filter((it) => it.price === distinct[0] && normalizeName(it.name) !== group.base);
        if (clear.length === 1) {
          for (const d of priced) assignKnown(d, clear[0]);
          group.resolved = group.members.every((d) => d.removed || d.nameResolved);
        }
        return null;
      }

      if (distinct.length >= 2) {
        const entries = distinct.map((price) => {
          const matches = group.family.items.filter((it) => it.price === price);
          const clear = matches.filter((it) => normalizeName(it.name) !== group.base);
          const item = clear.length === 1 ? clear[0] : null;
          return {
            price,
            name: item ? item.name : '',
            itemId: item ? item.id : null,
            draftIds: priced.filter((d) => d.price === price).map((d) => d.id),
          };
        });
        return {
          type: 'size-group', kind: 'family', groupId: group.id, rawName: cleanName(priced[0].rawName), base: group.base,
          entries, allNamed: entries.every((e) => e.name),
        };
      }
      return null; // no price at all: one size-choice question per line
    }

    // Same raw name, two prices, no saved family yet.
    const priced = active.filter((d) => d.price != null);
    const openPrices = [...new Set(priced.map((d) => d.price))].sort((a, b) => a - b);
    if (openPrices.length >= 2) {
      const entries = openPrices.map((price) => {
        const item = proposeForPrice(group.base, price);
        return {
          price,
          name: item ? item.name : '',
          itemId: item ? item.id : null,
          draftIds: priced.filter((d) => d.price === price).map((d) => d.id),
        };
      });
      return {
        type: 'size-group', kind: 'split', groupId: group.id, rawName: cleanName(priced[0].rawName), base: group.base,
        entries, allNamed: entries.every((e) => e.name),
      };
    }

    // Fewer than two prices left: the rest go through normal matching.
    for (const d of active) d.groupId = null;
    group.resolved = true;
    return null;
  }

  function sizeChoiceFor(draft, group) {
    const pricedMatches = group.family.items.filter((it) => draft.price != null && it.price === draft.price);
    const list = pricedMatches.length ? pricedMatches : group.family.items;
    return {
      type: 'size-choice', draftId: draft.id, rawName: draft.rawName, base: group.base, price: draft.price,
      options: list.map((it) => ({ id: it.id, name: it.name, price: it.price })),
    };
  }

  function resolvePriceOrQuestion(draft) {
    if (draft.priceResolved) return null;

    if (draft.isNew || !draft.priceItemId) {
      const nk = normalizeName(draft.name);
      if (draft.price == null) {
        if (newItemPrices.has(nk)) {
          draft.price = newItemPrices.get(nk);
          draft.priceResolved = true;
          return null;
        }
        return { type: 'new-price', draftId: draft.id, name: draft.name };
      }
      if (!newItemPrices.has(nk)) newItemPrices.set(nk, draft.price);
      draft.priceResolved = true;
      return null;
    }

    const item = prices.find((p) => p.id === draft.priceItemId);
    if (!item) {
      draft.isNew = true;
      draft.priceItemId = null;
      if (draft.price == null) return { type: 'new-price', draftId: draft.id, name: draft.name };
      draft.priceResolved = true;
      return null;
    }

    const seen = draft.price;
    if (seen == null) {
      draft.price = item.price;
      draft.priceResolved = true;
      return null;
    }

    const decisionKey = item.id + '|' + seen;
    if (priceDecisions.has(decisionKey)) {
      const finalPrice = priceDecisions.get(decisionKey);
      draft.price = finalPrice;
      draft.priceChanged = finalPrice !== item.price;
      draft.priceResolved = true;
      return null;
    }

    if (seen === item.price) {
      draft.price = seen;
      draft.priceResolved = true;
      return null;
    }

    const effective = acceptedPrices.has(item.id) ? acceptedPrices.get(item.id) : item.price;
    return {
      type: 'price-change', draftId: draft.id, name: item.name, priceItemId: item.id,
      savedPrice: effective, originalPrice: item.price, seenPrice: seen, count: draft.count,
    };
  }

  function nextQuestion() {
    if (review) return null;

    if (!dateResolved) return dateQuestion;

    for (const group of groups) {
      if (group.resolved) continue;
      const q = questionForGroup(group);
      if (q) return q;
    }

    for (const draft of drafts) {
      if (draft.removed) continue;

      if (!draft.nameResolved && draft.groupId) {
        const group = groups.find((g) => g.id === draft.groupId);
        if (group && !group.resolved) {
          const q = questionForGroup(group);
          if (q) return q;
        }
        if (!draft.nameResolved) {
          if (group && group.kind === 'family') {
            return sizeChoiceFor(draft, group);
          }
          draft.groupId = null;
        }
      }

      if (!draft.nameResolved) {
        const q = resolveNameOrQuestion(draft);
        if (q) return q;
      }
      if (!draft.nameResolved) continue;

      if (!draft.priceResolved) {
        const q = resolvePriceOrQuestion(draft);
        if (q) return q;
      }
      if (!draft.priceResolved) continue;

      if (!draft.countResolved) {
        if (draft.count == null) {
          return { type: 'count', draftId: draft.id, name: draft.name, price: round2(Number(draft.price) || 0) };
        }
        draft.countResolved = true;
      }
    }

    return null;
  }

  function findDraft(id) {
    return drafts.find((d) => d.id === id) || null;
  }

  function applyAnswer(question, answer) {
    if (!question) throw new Error('Nothing to answer.');
    const a = answer || {};

    switch (question.type) {
      case 'date': {
        if (a.accept) {
          targetDate = question.aiDate || selectedDate;
          dateResolved = true;
          return;
        }
        const date = String(a.date || '');
        if (!isValidDateStr(date)) throw new Error('Pick a date first.');
        targetDate = date;
        dateResolved = true;
        return;
      }

      case 'name': {
        const draft = findDraft(question.draftId);
        if (!draft) return;
        if (a.action === 'accept-guess') {
          if (!question.guess) throw new Error('Type the item name first.');
          const item = question.guess.priceItemId ? prices.find((p) => p.id === question.guess.priceItemId) : null;
          if (item) {
            assignKnown(draft, item, { alias: true });
          } else {
            assignNew(draft, question.guess.name);
            addAlias(draft, question.guess.name, null);
          }
          return;
        }
        if (a.action === 'pick') {
          const item = prices.find((p) => p.id === a.priceItemId);
          if (!item) throw new Error('That item is not in the price list now. Pick again.');
          assignKnown(draft, item, { alias: true });
          return;
        }
        if (a.action === 'new' || a.action === 'keep-raw') {
          const name = cleanName(a.action === 'keep-raw' ? draft.rawName : a.name);
          if (!name) throw new Error('Type the item name first.');
          const nk = normalizeName(name);
          const existing = prices.find((p) => normalizeName(p.name) === nk);
          if (existing) {
            assignKnown(draft, existing, { alias: true });
            return;
          }
          assignNew(draft, name);
          if (draft.rawKey && draft.rawKey !== nk) addAlias(draft, name, null);
          return;
        }
        throw new Error('Answer the question to continue.');
      }

      case 'size-group': {
        const group = groups.find((g) => g.id === question.groupId);
        if (!group) return;
        const names = Array.isArray(a.names) ? a.names : [];
        const cleaned = [];
        const seenKeys = new Set();
        for (const entry of question.entries) {
          const picked = names.find((n) => Number(n.price) === entry.price);
          const name = cleanName(picked ? picked.name : entry.name);
          if (!name) throw new Error('Type a name for each price.');
          const nk = normalizeName(name);
          if (!nk) throw new Error('Type a name for each price.');
          if (seenKeys.has(nk)) throw new Error('Use a different name for each price.');
          seenKeys.add(nk);
          cleaned.push({ price: entry.price, name, itemId: entry.itemId || null });
        }

        let generic = prices.find((p) => normalizeName(p.name) === group.base) || null;
        let genericUsed = false;

        for (const entry of cleaned) {
          const nk = normalizeName(entry.name);
          let existing = prices.find((p) => normalizeName(p.name) === nk) || null;
          if (!existing && entry.itemId) existing = prices.find((p) => p.id === entry.itemId) || null;

          const draftIds = (question.entries.find((e) => e.price === entry.price) || {}).draftIds || [];
          const targets = draftIds.map(findDraft).filter(Boolean);

          if (existing) {
            for (const d of targets) assignKnown(d, existing);
            continue;
          }

          if (generic && !genericUsed && normalizeName(generic.name) === group.base) {
            // The saved item only had the bare name ("Tide"). Give it a clear name ("Tide Bar").
            genericUsed = true;
            const oldId = generic.id;
            const updated = { ...generic, name: entry.name, price: entry.price };
            renames.set(oldId, { id: oldId, name: entry.name, price: entry.price });
            const idx = prices.findIndex((p) => p.id === oldId);
            if (idx >= 0) prices[idx] = updated;
            generic = updated;
            for (const d of targets) {
              d.name = updated.name;
              d.priceItemId = updated.id;
              d.isNew = false;
              d.origSavedPrice = updated.price;
              d.nameResolved = true;
              d.price = entry.price;
            }
            continue;
          }

          for (const d of targets) {
            d.price = entry.price;
            assignNew(d, entry.name);
          }
        }

        if (group.kind === 'split') {
          for (const m of group.members) {
            if (!m.removed && !m.nameResolved) m.groupId = null;
          }
          group.resolved = true;
        } else {
          group.resolved = group.members.every((d) => d.removed || d.nameResolved);
        }
        return;
      }

      case 'size-choice': {
        const draft = findDraft(question.draftId);
        if (!draft) return;
        if (a.priceItemId) {
          const item = prices.find((p) => p.id === a.priceItemId);
          if (!item) throw new Error('That item is not in the price list now. Pick again.');
          assignKnown(draft, item);
          return;
        }
        const name = cleanName(a.name);
        if (!name) throw new Error('Type the item name first.');
        const nk = normalizeName(name);
        const existing = prices.find((p) => normalizeName(p.name) === nk);
        if (existing) {
          assignKnown(draft, existing);
          return;
        }
        assignNew(draft, name);
        return;
      }

      case 'price-change': {
        const draft = findDraft(question.draftId);
        if (!draft) return;
        const price = typeof a.price === 'number' ? round2(a.price) : NaN;
        if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new Error('Enter a price of 0 or more.');
        const item = prices.find((p) => p.id === question.priceItemId);
        const original = item ? item.price : question.originalPrice;
        priceDecisions.set(question.priceItemId + '|' + question.seenPrice, price);
        for (const other of drafts) {
          if (other.priceItemId === question.priceItemId && other.price === question.seenPrice && !other.priceResolved) {
            other.price = price;
            other.priceResolved = true;
            if (price !== original) {
              other.priceChanged = true;
              acceptedPrices.set(question.priceItemId, price);
            } else {
              other.priceChanged = false;
            }
          }
        }
        return;
      }

      case 'new-price': {
        const draft = findDraft(question.draftId);
        if (!draft) return;
        const price = parsePrice(a.price);
        if (Number.isNaN(price)) throw new Error('Enter a price of 0 or more.');
        draft.price = price;
        draft.priceResolved = true;
        newItemPrices.set(normalizeName(draft.name), price);
        return;
      }

      case 'count': {
        const draft = findDraft(question.draftId);
        if (!draft) return;
        if (a.remove) {
          draft.removed = true;
          draft.countResolved = true;
          removedCount += 1;
          return;
        }
        const count = parseCount(a.count);
        if (Number.isNaN(count)) throw new Error('Enter how many were sold (1 or more).');
        draft.count = count;
        draft.countResolved = true;
        return;
      }

      default:
        throw new Error('Unknown question.');
    }
  }

  function buildReview() {
    const lines = [];
    for (const d of drafts) {
      if (d.removed) continue;
      const key = normalizeName(d.name);
      let line = lines.find((l) => l.key === key);
      if (!line) {
        line = {
          id: 'r' + (lines.length + 1),
          key,
          name: d.name,
          price: round2(Number(d.price) || 0),
          count: d.count,
          priceItemId: d.priceItemId || null,
          isNew: !!d.isNew,
          priceChanged: !!d.priceChanged,
          sourceRaw: d.rawName,
        };
        lines.push(line);
      } else {
        line.count += d.count;
        if (d.priceItemId && !line.priceItemId) line.priceItemId = d.priceItemId;
        if (d.priceChanged) {
          line.priceChanged = true;
          line.price = round2(Number(d.price) || 0);
        }
        if (!d.isNew) line.isNew = false;
      }
    }
    return {
      date: targetDate,
      aiDate,
      lines,
      renames: [...renames.values()],
      priceUpdates: [...acceptedPrices.entries()].map(([id, price]) => ({ id, price: round2(price) })),
      aliases: [...aliasesNew.values()],
      removedCount,
    };
  }

  function getReview() {
    const pending = drafts.filter((d) => !d.removed && !(d.nameResolved && d.priceResolved && d.countResolved));
    if (pending.length) throw new Error('Answer all the questions first.');
    if (!review) review = buildReview();
    review.removedCount = removedCount;
    return review;
  }

  function updateReviewLine(id, patch = {}) {
    const data = getReview();
    const line = data.lines.find((l) => l.id === id);
    if (!line) throw new Error('That line is not in the list.');
    if ('name' in patch) {
      const name = cleanName(patch.name);
      if (!name) throw new Error('Enter an item name.');
      line.name = name;
      line.key = normalizeName(name);
    }
    if ('price' in patch) {
      const price = parsePrice(patch.price);
      if (Number.isNaN(price)) throw new Error('Enter a price of 0 or more.');
      line.price = price;
      if (line.priceChanged && line.priceItemId) {
        acceptedPrices.set(line.priceItemId, price);
        const upd = data.priceUpdates.find((u) => u.id === line.priceItemId);
        if (upd) upd.price = price;
        else data.priceUpdates.push({ id: line.priceItemId, price });
      }
    }
    if ('count' in patch) {
      const count = parseCount(patch.count);
      if (Number.isNaN(count)) throw new Error('Enter how many were sold (1 or more).');
      line.count = count;
    }
    return line;
  }

  function removeReviewLine(id) {
    const data = getReview();
    const idx = data.lines.findIndex((l) => l.id === id);
    if (idx >= 0) {
      data.lines.splice(idx, 1);
      removedCount += 1;
    }
    return data.lines.length;
  }

  return {
    selectedDate,
    empty: drafts.length === 0,
    lineCount: drafts.length,
    nextQuestion,
    applyAnswer,
    getReview,
    updateReviewLine,
    removeReviewLine,
  };
}
