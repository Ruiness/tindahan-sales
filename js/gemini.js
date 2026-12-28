// Google Gemini REST calls for the photo reader.
// The browser calls Google directly with the key the user saved in Settings.
// This file never logs the key and never puts it in a URL.
// The key travels only in the x-goog-api-key request header.

export const GEMINI_MODEL = 'gemini-3.8-flash';
export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const KEY_PAGE_URL = 'https://aistudio.google.com/apikey';

// What the reader is asked to do. Keep the JSON shape fixed:
// { date, lines: [ { name_raw, count, price, confidence } ] }
export const SCAN_PROMPT = `You read one photo of a sari-sari store handwritten sales notebook page from the Philippines. The page has items written in two columns. Each item is followed by tally marks. Some notes are in Filipino.

Read the page and return the JSON only.

How to read:
- Go down the left column from top to bottom, then down the right column from top to bottom.
- Tally marks: a group of 5 is written as four strokes crossed by a fifth stroke ("IIII" with a slash across, or "IIII-"). Count each group of 5 and add the leftover strokes. A plain number like 9 means 9. If an item has no count marks you can see, set count to null. Never guess a missing count.
- Copy each item name as written, in normal letters. Keep sizes and brands: "8oz coke", "Sprite 1.5", "Nescafe 3in1 (S)", "M. pula", "C2", "Tide bar".
- If a name is hard to read, write your best guess in name_raw and lower the confidence. Do not leave a line out because it is hard to read.
- price: a price in pesos written next to the item (for example 8, 10, 12.50). If there is no price next to the item, set price to null.
- Keep the same item on two separate lines as two separate lines.
- Ignore page totals, headings, notes and signatures.
- date: the date written at the top of the page as YYYY-MM-DD. If the page shows only the month and day, use the year written on the page. If no date is visible or it is unreadable, set date to null.
- confidence: a number from 0 to 1 for how sure you are of the item name. 1 = clear, 0.7 = fairly sure, 0.5 = unsure guess, 0.2 = mostly unreadable.

Return this exact JSON shape:
{ "date": "YYYY-MM-DD or null", "lines": [ { "name_raw": "string", "count": number or null, "price": number or null, "confidence": number } ] }`;

export const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: {
      type: 'STRING',
      nullable: true,
      description: 'Date at the top of the page as YYYY-MM-DD, or null when missing or unclear.',
    },
    lines: {
      type: 'ARRAY',
      description: 'One entry for each item line on the page, left column first.',
      items: {
        type: 'OBJECT',
        properties: {
          name_raw: { type: 'STRING', description: 'Item name as written on the page.' },
          count: { type: 'INTEGER', nullable: true, description: 'Number sold from the tally marks, or null when no count is visible.' },
          price: { type: 'NUMBER', nullable: true, description: 'Price in pesos written next to the item, or null when no price is written.' },
          confidence: { type: 'NUMBER', description: 'How sure you are of the item name, from 0 to 1.' },
        },
        required: ['name_raw', 'count', 'price', 'confidence'],
        propertyOrdering: ['name_raw', 'count', 'price', 'confidence'],
      },
    },
  },
  required: ['date', 'lines'],
  propertyOrdering: ['date', 'lines'],
};

export class ReaderError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ReaderError';
    this.code = code;
  }
}

export function buildScanRequest(photo) {
  return {
    contents: [
      {
        role: 'user',
        parts: [
          { inline_data: { mime_type: photo.mimeType || 'image/jpeg', data: photo.base64 } },
          { text: SCAN_PROMPT },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0,
      // Gemini 3.8 Flash thinks at "medium" by default. "low" gives a faster answer.
      thinkingConfig: { thinkingLevel: 'low' },
    },
  };
}

function messageForStatus(status, apiMessage = '') {
  const text = String(apiMessage || '');
  if (/api key not valid|api_key_invalid|invalid api key/i.test(text)) {
    return new ReaderError('bad-key', 'The API key is not valid. Check it in Settings.');
  }
  if (status === 400 && /api key|credential/i.test(text)) {
    return new ReaderError('bad-key', 'The API key is not valid. Check it in Settings.');
  }
  if (status === 401 || status === 403) {
    return new ReaderError('bad-key', 'This key is not allowed to read photos. Check it in Settings.');
  }
  if (status === 429) {
    return new ReaderError('quota', 'Google says the free limit is full now. Wait a minute and try again.');
  }
  if (status === 404) {
    return new ReaderError('model', 'This key cannot use the photo reader. Get a new key from Google AI Studio.');
  }
  if (status >= 500) {
    return new ReaderError('server', 'Google had a problem. Try again in a moment.');
  }
  return new ReaderError('api', 'The photo reader could not read this photo. Try again.');
}

async function readApiError(res) {
  try {
    const data = await res.json();
    return data?.error?.message || '';
  } catch {
    return '';
  }
}

// Pull the JSON text out of a Gemini response. Thinking parts are skipped.
export function parseGeminiResponse(data) {
  if (data?.promptFeedback?.blockReason) {
    throw new ReaderError('blocked', 'Google could not read this photo. Try another photo.');
  }
  const candidate = data?.candidates?.[0];
  if (!candidate) throw new ReaderError('empty', 'The reader sent nothing back. Try again.');
  const finish = candidate.finishReason;
  if (finish && finish !== 'STOP' && finish !== 'MAX_TOKENS') {
    throw new ReaderError('blocked', 'Google could not read this photo. Try another photo.');
  }
  const parts = candidate.content?.parts || [];
  const text = parts
    .filter((p) => p && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  if (!text) throw new ReaderError('empty', 'The reader sent nothing back. Try again.');
  return text;
}

// Google can be busy for a moment (5xx) or the phone connection can drop.
// Wait a little, then send the same request again. Bad keys and quota errors are not retried.
const RETRY_DELAYS_MS = [1500, 3000];

function isAbort(err) {
  return Boolean(err) && err.name === 'AbortError';
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function sendWithRetry(doFetch, { retryDelays = RETRY_DELAYS_MS, onRetry, signal } = {}) {
  const delays = Array.isArray(retryDelays) ? retryDelays : RETRY_DELAYS_MS;
  let tries = 0;
  for (;;) {
    let res = null;
    let failure = null;
    try {
      res = await doFetch();
    } catch (err) {
      if (isAbort(err)) throw new ReaderError('timeout', 'The reader took too long. Try again.');
      failure = new ReaderError('network', 'No internet connection. Connect and try again.');
    }
    const busy = !failure && res.status >= 500;
    if ((!failure && !busy) || tries >= delays.length) {
      if (failure) throw failure;
      return res;
    }
    tries += 1;
    if (typeof onRetry === 'function') {
      try { onRetry(tries, delays.length); } catch { /* the callback must not stop the retry */ }
    }
    try {
      await wait(delays[tries - 1], signal);
    } catch {
      throw new ReaderError('timeout', 'The reader took too long. Try again.');
    }
  }
}

// Send one photo and get the raw JSON text that the model wrote.
export async function requestPageRead({ apiKey, photo, fetchImpl = fetch, signal = undefined, retryDelays = RETRY_DELAYS_MS, onRetry = undefined }) {
  const key = String(apiKey || '').trim();
  if (!key) throw new ReaderError('no-key', 'Add your key in Settings first.');

  const res = await sendWithRetry(() => fetchImpl(`${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify(buildScanRequest(photo)),
    signal,
  }), { retryDelays, onRetry, signal });

  if (!res.ok) {
    throw messageForStatus(res.status, await readApiError(res));
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new ReaderError('empty', 'The reader sent a broken answer. Try again.');
  }
  return parseGeminiResponse(data);
}

// Check a key with a free read-only call. Returns { ok, message }.
export async function testGeminiKey(apiKey, fetchImpl = fetch, { retryDelays = RETRY_DELAYS_MS } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) return { ok: false, message: 'Add your key first.' };
  let res;
  try {
    res = await sendWithRetry(() => fetchImpl(`${GEMINI_BASE}/models/${GEMINI_MODEL}`, {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
    }), { retryDelays });
  } catch {
    return { ok: false, message: 'No internet connection. Connect and try again.' };
  }
  if (res.ok) return { ok: true, message: 'The key works.' };
  let msg = '';
  try {
    const data = await res.json();
    msg = data?.error?.message || '';
  } catch {
    msg = '';
  }
  const err = messageForStatus(res.status, msg);
  if (err.code === 'quota') return { ok: true, message: 'The key works. The free limit is full right now.' };
  if (err.code === 'server') return { ok: false, message: 'Google had a problem. Try again in a moment.' };
  return { ok: false, message: err.message };
}
