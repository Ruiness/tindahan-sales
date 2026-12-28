// Help content for Tindahan Sales: the first-run guide, the Help card and the share text.
// No DOM here, so the Node tests can check all of it.
import { money } from './store.js';

// Meta key in IndexedDB: set to true when the guide is finished or skipped.
export const GUIDE_SEEN_KEY = 'guideSeen';

// The 3-step first-run guide. One card per screen. Plain words only.
export const GUIDE_STEPS = [
  {
    key: 'key',
    icon: 'settings',
    title: 'Add your Google key',
    text: 'The photo reader needs a free Google key. Make one at Google AI Studio on the web, then paste it in Settings.',
  },
  {
    key: 'scan',
    icon: 'camera',
    title: 'Scan the notebook page',
    text: 'On the Day screen, tap Scan photo. Take a photo of the notebook page, or pick one from your gallery.',
  },
  {
    key: 'save',
    icon: 'check',
    title: 'Answer and save the day',
    text: 'Answer the short questions. Check the list, then tap Save day. Your sales stay on this phone.',
  },
];

// Short answers for the Help card in Settings. Each answer fits in 2 lines on a small phone.
// action: null (text only), 'backup' (links to Back up everything and Restore), 'spreadsheet' (links to Save to spreadsheet).
export const HELP_ITEMS = [
  { key: 'blurry', q: 'The photo is blurry', a: 'Use good light. Hold the phone flat over the page.', action: null },
  { key: 'busy', q: 'Google says it is busy', a: 'Wait, then tap Scan photo again. It retries by itself.', action: null },
  { key: 'count', q: 'The count is wrong', a: 'Tap Edit on that item. Change the count, then save.', action: null },
  { key: 'price', q: 'A price changed', a: 'Change it when the app asks, or tap Edit on the item.', action: null },
  { key: 'cleared', q: 'What if the app data is cleared?', a: 'Saved days are lost. A backup file brings them back.', action: 'backup' },
  { key: 'send', q: 'How do I send the spreadsheet to Rui?', a: 'Save the month, then attach the file in Messenger or email.', action: 'spreadsheet' },
];

// The guide shows only on a new phone: no real saved data (sample data does not count),
// no saved key, and the guide was not seen or skipped before.
export function shouldShowGuide({ days = [], prices = [], hasKey = false, seen = false } = {}) {
  if (seen || hasKey) return false;
  const hasRealDay = (days || []).some((d) => d && d.sample !== true && Array.isArray(d.items) && d.items.length > 0);
  const hasRealPrice = (prices || []).some((p) => p && p.sample !== true);
  return !hasRealDay && !hasRealPrice;
}

export function guideCounterText(index, total = GUIDE_STEPS.length) {
  return `Step ${index + 1} of ${total}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Dec 28". Adds the year when the day is not in this year.
export function shareDateLabel(dateStr, today = '') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return '';
  const month = MONTHS_SHORT[Number(m[2]) - 1];
  const day = Number(m[3]);
  if (!month || day < 1 || day > 31) return '';
  const sameYear = !today || String(today).slice(0, 4) === m[1];
  return `${month} ${day}${sameYear ? '' : `, ${m[1]}`}`;
}

// Ready text for the phone's share sheet: "Tindahan sales for Dec 28: ₱1,284.50, 23 items".
// qty is how many pieces were sold on that day.
export function todayShareText({ date, total = 0, qty = 0, today = '' } = {}) {
  const label = shareDateLabel(date, today) || 'today';
  const pieces = Number(qty) || 0;
  return `Tindahan sales for ${label}: ${money(total)}, ${pieces} ${pieces === 1 ? 'item' : 'items'}`;
}
