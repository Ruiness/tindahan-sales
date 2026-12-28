// Tindahan Sales: screens, buttons and sheets.
// Data logic lives in store.js. The photo reader screens live in scan-ui.js.
import * as store from './store.js';
import * as aiReader from './ai-reader.js';
import { testGeminiKey, GEMINI_MODEL, KEY_PAGE_URL } from './gemini.js';
import { createScanUi } from './scan-ui.js';

const { money, esc } = { money: store.money, esc: escapeHtml };

// ---------- icons (inline SVG, decorative) ----------

const ICON_PATHS = {
  'chevron-left': '<path d="m15 5-7 7 7 7"/>',
  'chevron-right': '<path d="m9 5 7 7-7 7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  camera: '<path d="M4 8h3l1.8-2.6A1 1 0 0 1 9.6 5h4.8a1 1 0 0 1 .8.4L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  chart: '<path d="M5 20v-9M11 20V4M17 20v-6M3 20h18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="3"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`;
}

// ---------- shared helpers ----------

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function sampleChip() {
  return '<span class="chip chip-sample">Sample</span>';
}

function emptyHtml(iconName, title, text) {
  return `<div class="empty"><span class="empty-icon">${icon(iconName)}</span><strong>${esc(title)}</strong><span>${esc(text)}</span></div>`;
}

function monthShort(dateStr) {
  try {
    return new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(store.parseDateStr(dateStr));
  } catch {
    return '';
  }
}

function showFormError(el, message) {
  el.textContent = message;
  el.hidden = false;
}

// ---------- app state ----------

const state = {
  view: 'day',
  settingsReturn: 'day',
  date: store.todayStr(),
  dashPeriod: 'month',
  priceQuery: '',
};

let todayCache = store.todayStr();

// Cached copies of the data, refreshed after every change.
const data = { days: [], prices: [], day: null, hasSample: false, apiKey: '', hasApiKey: false };

const els = {
  main: document.getElementById('main'),
  views: {
    day: document.getElementById('view-day'),
    prices: document.getElementById('view-prices'),
    dashboard: document.getElementById('view-dashboard'),
    settings: document.getElementById('view-settings'),
  },
  tabs: [...document.querySelectorAll('.tab')],
  modalRoot: document.getElementById('modal-root'),
  toast: document.getElementById('toast'),
};

// All writes run one at a time, so fast taps on + and - never lose a count.
let chain = Promise.resolve();
function enqueue(task) {
  chain = chain.then(task).catch((err) => {
    console.error(err);
    showToast(err?.message || 'Something went wrong. Try again.');
  });
  return chain;
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-on'), 2400);
}

// Small check-mark card with a burst of dots. It never blocks taps.
let celebrateTimer = null;
function showCelebration({ title = 'Day saved!', sub = '' } = {}) {
  const old = document.querySelector('.celebrate');
  if (old) old.remove();
  clearTimeout(celebrateTimer);
  const node = document.createElement('div');
  node.className = 'celebrate';
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  const dots = Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
  node.innerHTML = `<div class="celebrate-card">
      <div class="confetti" aria-hidden="true">${dots}</div>
      <div class="celebrate-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS.check}</svg></div>
      <strong class="celebrate-title">${esc(title)}</strong>
      ${sub ? `<span class="celebrate-sub">${esc(sub)}</span>` : ''}
    </div>`;
  document.body.appendChild(node);
  celebrateTimer = setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 420);
  }, 1700);
}

// ---------- load + render ----------

async function loadData() {
  const [days, prices, apiKey] = await Promise.all([store.listDays(), store.listPriceItems(), store.getApiKey()]);
  data.days = days;
  data.prices = prices;
  data.apiKey = apiKey || '';
  data.hasApiKey = !!data.apiKey;
  data.day = days.find((d) => d.date === state.date) || { date: state.date, items: [], sample: false, confirmed: true };
  data.hasSample = days.some((d) => d.sample) || prices.some((p) => p.sample);
}

async function refresh({ top = false } = {}) {
  const y = window.scrollY;
  await loadData();
  render();
  window.scrollTo(0, top ? 0 : y);
}

function render() {
  for (const [name, el] of Object.entries(els.views)) el.hidden = name !== state.view;
  document.body.classList.toggle('is-settings', state.view === 'settings');
  for (const tab of els.tabs) {
    const on = tab.dataset.view === state.view;
    tab.classList.toggle('is-active', on);
    if (on) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (state.view === 'settings') renderSettings();
  else if (state.view === 'day') renderDay();
  else if (state.view === 'prices') renderPrices();
  else renderDashboard();
}

function switchView(view) {
  if (!els.views[view] || state.view === view) return;
  state.view = view;
  refresh({ top: true });
}

function openSettings() {
  if (state.view !== 'settings') state.settingsReturn = state.view;
  state.view = 'settings';
  refresh({ top: true });
}

function closeSettings() {
  state.view = state.settingsReturn || 'day';
  refresh({ top: true });
}

// ---------- Settings screen (API key) ----------

function renderSettings() {
  const keyHelp = data.hasApiKey ? 'A key is saved on this phone.' : 'No key saved yet.';
  els.views.settings.innerHTML = `
    <header class="view-head settings-head">
      <button type="button" class="btn btn-ghost btn-sm settings-back" data-action="settings-back">${icon('chevron-left')}<span>Back</span></button>
      <h2 class="view-title">Settings</h2>
      <p class="view-sub">Photo reader setup for this phone.</p>
    </header>

    <section class="card settings-card" aria-label="Photo reader key">
      <h3 class="section-title">Photo reader key</h3>
      <p class="settings-text">The photo reader uses Google Gemini. <strong>The app calls Google directly from this phone with your key.</strong> There is no Tindahan server. The key stays on this phone.</p>
      <div class="field">
        <label class="field-label" for="api-key-input">Google Gemini API key</label>
        <div class="key-row">
          <input type="password" id="api-key-input" class="input" value="${esc(data.apiKey)}" placeholder="Paste your key here" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="api-key-help">
          <button type="button" class="btn btn-outline key-toggle" id="api-key-toggle" aria-label="Show key" aria-pressed="false">Show</button>
        </div>
        <p class="sheet-note" id="api-key-help">${esc(keyHelp)}</p>
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" id="api-key-save">Save key</button>
        <button type="button" class="btn btn-outline btn-big btn-block" id="api-key-test">Test key</button>
        <button type="button" class="btn btn-danger-outline btn-big btn-block" id="api-key-remove" ${data.hasApiKey ? '' : 'disabled'}>Remove key</button>
      </div>
      <p class="settings-status" id="api-key-status" role="status" aria-live="polite" hidden></p>
    </section>

    <section class="card settings-card" aria-label="Get a free key">
      <h3 class="section-title">Get a free key</h3>
      <p class="settings-text">Make a free key in Google AI Studio. Copy it, then paste it above.</p>
      <a class="btn btn-outline btn-big btn-block" href="${KEY_PAGE_URL}" target="_blank" rel="noopener noreferrer">Open Google AI Studio</a>
      <p class="sheet-note">Model: ${esc(GEMINI_MODEL)}. The key is not in the app files. It is only sent to Google with the photo you scan.</p>
    </section>
  `;
  bindSettings();
}

function bindSettings() {
  const root = els.views.settings;
  const input = root.querySelector('#api-key-input');
  const toggle = root.querySelector('#api-key-toggle');
  const saveBtn = root.querySelector('#api-key-save');
  const testBtn = root.querySelector('#api-key-test');
  const removeBtn = root.querySelector('#api-key-remove');
  const status = root.querySelector('#api-key-status');
  const help = root.querySelector('#api-key-help');

  function setStatus(message, kind = '') {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle('is-ok', kind === 'ok');
    status.classList.toggle('is-error', kind === 'error');
  }

  toggle.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', show ? 'Hide key' : 'Show key');
    toggle.setAttribute('aria-pressed', String(show));
  });

  saveBtn.addEventListener('click', () => {
    Promise.resolve()
      .then(() => store.saveApiKey(input.value))
      .then((saved) => {
        data.apiKey = saved;
        data.hasApiKey = true;
        help.textContent = 'A key is saved on this phone.';
        removeBtn.disabled = false;
        setStatus('Key saved on this phone.', 'ok');
        showToast('Key saved.');
      })
      .catch((err) => setStatus(err?.message || 'Could not save the key.', 'error'));
  });

  testBtn.addEventListener('click', () => {
    const typed = input.value.trim();
    const key = typed || data.apiKey;
    if (!key) {
      setStatus('Enter your key first.', 'error');
      input.focus();
      return;
    }
    testBtn.disabled = true;
    setStatus('Testing the key…');
    Promise.resolve()
      .then(() => testGeminiKey(key))
      .then((res) => setStatus(res.message, res.ok ? 'ok' : 'error'))
      .catch(() => setStatus('Could not test the key. Try again.', 'error'))
      .finally(() => { testBtn.disabled = false; });
  });

  removeBtn.addEventListener('click', () => {
    if (!data.hasApiKey) return;
    openConfirm({
      title: 'Remove key?',
      message: 'The photo reader will not work until you add a key again. Your saved days stay on this phone.',
      confirmLabel: 'Remove key',
      danger: true,
      onConfirm: async () => {
        await store.removeApiKey();
        data.apiKey = '';
        data.hasApiKey = false;
        await refresh();
        showToast('Key removed.');
      },
    });
  });
}

// ---------- shared pieces ----------

function sampleBannerHtml() {
  if (!data.hasSample) return '';
  return `<div class="sample-banner" role="note">
    <span><strong>Sample data.</strong> Not real sales.</span>
    <button type="button" class="btn btn-outline btn-sm" data-action="clear-sample">Clear sample</button>
  </div>`;
}

function dayActionsHtml() {
  return `<div class="day-actions">
    <button type="button" class="action-card action-scan" data-action="scan">
      <span class="action-icon" aria-hidden="true">${icon('camera')}</span>
      <span class="action-text"><strong>Scan photo</strong><small>Snap the notebook page</small></span>
      <span class="action-go" aria-hidden="true">${icon('chevron-right')}</span>
    </button>
    <button type="button" class="action-card action-add" data-action="add-item">
      <span class="action-icon" aria-hidden="true">${icon('plus')}</span>
      <span class="action-text"><strong>Add item</strong><small>Type an item and price</small></span>
      <span class="action-go" aria-hidden="true">${icon('chevron-right')}</span>
    </button>
  </div>`;
}

// ---------- Day screen ----------

function dayDateLine() {
  const word = store.dayWord(state.date, todayCache);
  return word === store.formatDateLong(state.date) ? word : `${word} · ${store.formatDateLong(state.date)}`;
}

function lineCard(line) {
  const name = esc(line.name);
  return `<li class="line-card${line.sample ? ' is-sample' : ''}">
    <div class="line-main">
      <div class="line-info">
        <span class="line-name">${name}${line.sample ? ' ' + sampleChip() : ''}</span>
        <span class="line-calc">${money(line.price)} each × ${line.count} sold</span>
      </div>
      <span class="line-total">${money(store.lineTotal(line))}</span>
    </div>
    <div class="line-actions">
      <div class="stepper" role="group" aria-label="Count for ${name}: ${line.count}">
        <button type="button" class="step-btn step-minus" data-action="dec" data-line="${esc(line.id)}" aria-label="One less ${name}" ${line.count <= 1 ? 'disabled' : ''}>−</button>
        <span class="step-count" aria-hidden="true">${line.count}</span>
        <button type="button" class="step-btn step-plus" data-action="inc" data-line="${esc(line.id)}" aria-label="One more ${name}">+</button>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="edit-line" data-line="${esc(line.id)}" aria-label="Edit ${name}">Edit</button>
    </div>
  </li>`;
}

function renderDay() {
  const day = data.day;
  const items = day.items || [];
  const isToday = state.date === todayCache;
  const listHtml = items.length
    ? `<ul class="line-list">${items.map(lineCard).join('')}</ul>`
    : emptyHtml('calendar', 'No items for this day yet', 'Tap Add item to start the list.');

  els.views.day.innerHTML = `
    <div class="date-bar">
      <button type="button" class="icon-btn" data-action="prev-day" aria-label="Previous day">${icon('chevron-left')}</button>
      <label class="date-field">
        <span class="sr-only">Date</span>
        <input type="date" id="day-date" value="${state.date}" aria-label="Sales date">
      </label>
      <button type="button" class="icon-btn" data-action="next-day" aria-label="Next day" ${state.date >= todayCache ? 'disabled' : ''}>${icon('chevron-right')}</button>
    </div>
    <div class="date-meta">
      <span class="date-long">${esc(dayDateLine())}</span>
      ${isToday ? '' : '<button type="button" class="link-btn" data-action="go-today">Back to today</button>'}
    </div>
    ${sampleBannerHtml()}
    <section class="total-card" aria-label="Total for this day">
      <div class="total-top">
        <span class="total-label">${icon('cash')}<span>Total sales</span></span>
        ${day.sample ? sampleChip() : ''}
      </div>
      <div class="total-amount">${money(store.dayTotal(day))}</div>
      <div class="total-sub">${items.length} ${items.length === 1 ? 'item' : 'items'} · ${store.dayQty(day)} sold</div>
    </section>
    ${dayActionsHtml()}
    <h2 class="section-title">Items sold</h2>
    ${listHtml}
  `;
}

// ---------- Prices screen ----------

function priceRowsHtml() {
  const q = state.priceQuery.trim().toLowerCase();
  const items = q ? data.prices.filter((p) => p.name.toLowerCase().includes(q)) : data.prices;
  if (!data.prices.length) {
    return emptyHtml('tag', 'The price list is empty', 'Tap Add item to save your first item and price.');
  }
  if (!items.length) {
    return emptyHtml('tag', 'No item found', `Nothing in the price list matches "${state.priceQuery.trim()}".`);
  }
  return `<ul class="price-list">${items.map((p) => `<li class="price-card${p.sample ? ' is-sample' : ''}">
      <div class="price-info">
        <span class="price-name">${esc(p.name)}${p.sample ? ' ' + sampleChip() : ''}</span>
        <span class="price-value">${money(p.price)}</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="edit-price-item" data-price-id="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button>
    </li>`).join('')}</ul>`;
}

function renderPrices() {
  els.views.prices.innerHTML = `
    <header class="view-head">
      <h2 class="view-title">Price list</h2>
      <p class="view-sub">One saved price for each item. It is used again on later days.</p>
    </header>
    ${sampleBannerHtml()}
    <div class="search-row">
      <label class="sr-only" for="price-search">Search items</label>
      <input type="search" id="price-search" class="input input-search" placeholder="Search items" value="${esc(state.priceQuery)}" autocomplete="off">
    </div>
    <button type="button" class="btn btn-primary btn-big btn-block" data-action="new-price-item">${icon('plus')}<span>Add item</span></button>
    <div id="price-rows" class="price-rows">${priceRowsHtml()}</div>
  `;
}

// ---------- Dashboard screen ----------

function renderDashboard() {
  const today = todayCache;
  const todayDay = data.days.find((d) => d.date === today) || { date: today, items: [], sample: false };
  const monthKey = today.slice(0, 7);

  let periodDays;
  let periodLabel;
  if (state.dashPeriod === 'today') {
    periodDays = data.days.filter((d) => d.date === today);
    periodLabel = 'Today';
  } else if (state.dashPeriod === 'month') {
    periodDays = data.days.filter((d) => d.date.slice(0, 7) === monthKey);
    periodLabel = store.formatMonth(today);
  } else {
    periodDays = data.days;
    periodLabel = 'All saved days';
  }
  const sum = store.summarizeDays(periodDays);

  const periodButtons = [
    ['today', 'Today'],
    ['month', 'This month'],
    ['all', 'All time'],
  ].map(([value, label]) => {
    const on = state.dashPeriod === value;
    return `<button type="button" data-action="dash-period" data-period="${value}" class="${on ? 'is-active' : ''}" aria-pressed="${on}">${label}</button>`;
  }).join('');

  const bestHtml = sum.bestSellers.length
    ? `<ol class="dash-card">${sum.bestSellers.map((x, idx) => `<li class="best-row">
        <span class="best-rank" aria-hidden="true">${idx + 1}</span>
        <span class="best-info">
          <span class="best-name">${esc(x.name)}</span>
          <span class="best-qty"><span class="sr-only">Number ${idx + 1}. </span>${x.qty} sold</span>
        </span>
        <span class="best-amount">${money(x.amount)}</span>
      </li>`).join('')}</ol>`
    : emptyHtml('chart', 'No best sellers yet', 'Add sales on the Day screen to see them here.');

  const perHtml = sum.perItem.length
    ? `<ul class="dash-card">${sum.perItem.map((x) => `<li class="per-row">
        <span class="per-info">
          <span class="per-name">${esc(x.name)}</span>
          <span class="per-qty">${x.qty} sold</span>
        </span>
        <span class="per-amount">${money(x.amount)}</span>
      </li>`).join('')}</ul>`
    : emptyHtml('chart', 'No sales in this period', 'Pick another period, or add sales on the Day screen.');

  const historyHtml = data.days.length
    ? `<ul class="history-list">${data.days.map((d) => `<li>
        <button type="button" class="history-row" data-action="open-day" data-date="${d.date}">
          <span class="history-badge" aria-hidden="true"><span class="hb-mon">${esc(monthShort(d.date))}</span><span class="hb-day">${esc(d.date.slice(8, 10))}</span></span>
          <span class="history-left">
            <span class="history-day">${esc(store.dayWord(d.date, today))}${d.sample ? ' ' + sampleChip() : ''}</span>
            <span class="history-date">${esc(store.formatDateLong(d.date))} · ${d.items.length} ${d.items.length === 1 ? 'item' : 'items'}</span>
          </span>
          <span class="history-total">${money(store.dayTotal(d))}</span>
          ${icon('chevron-right')}
        </button>
      </li>`).join('')}</ul>`
    : emptyHtml('calendar', 'No saved days yet', 'Add items on the Day screen. Each day is saved on this phone.');

  const todayCount = todayDay.items.length;
  els.views.dashboard.innerHTML = `
    <header class="view-head">
      <h2 class="view-title">Dashboard</h2>
      <p class="view-sub">Your sales at a glance.</p>
    </header>
    ${sampleBannerHtml()}
    <section class="total-card hero-card" aria-label="Today's total sales">
      <div class="total-top">
        <span class="total-label">${icon('cash')}<span>Today's total sales</span></span>
        ${todayDay.sample ? sampleChip() : ''}
      </div>
      <div class="total-amount">${money(store.dayTotal(todayDay))}</div>
      <div class="total-sub">${esc(store.formatDateLong(today))} · ${todayCount} ${todayCount === 1 ? 'item' : 'items'} · ${store.dayQty(todayDay)} sold</div>
      <button type="button" class="link-btn hero-link" data-action="open-today">Open today's list</button>
    </section>

    <div class="seg" role="group" aria-label="Choose a period">${periodButtons}</div>

    <section class="dash-section" aria-label="Best sellers">
      <h3 class="section-title">Best sellers</h3>
      <p class="section-sub">${esc(periodLabel)} · by how many were sold</p>
      ${bestHtml}
    </section>

    <section class="dash-section" aria-label="Total per item">
      <h3 class="section-title">Total per item</h3>
      <p class="section-sub">${esc(periodLabel)} · by sales amount</p>
      ${perHtml}
    </section>

    <section class="dash-section" aria-label="History of saved days">
      <h3 class="section-title">History of saved days</h3>
      <p class="section-sub">Tap a day to open it.</p>
      ${historyHtml}
    </section>
  `;
}

// ---------- modals ----------

let lastFocus = null;

function openModal(html, onMount, opts = {}) {
  const active = document.activeElement;
  if (active instanceof HTMLElement && !els.modalRoot.contains(active)) lastFocus = active;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true">${html}</div>`;
  if (typeof opts.onRequestClose === 'function') overlay._onRequestClose = opts.onRequestClose;
  els.modalRoot.appendChild(overlay);
  document.body.classList.add('modal-open');

  overlay.addEventListener('mousedown', (e) => {
    if (e.target !== overlay) return;
    if (overlay._onRequestClose) overlay._onRequestClose();
    else closeModal(overlay);
  });
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeModal(overlay);
  });

  const sheet = overlay.querySelector('.modal-sheet');
  if (onMount) onMount(sheet, overlay);

  const target = overlay.querySelector('[data-autofocus]')
    || overlay.querySelector('input:not([type="hidden"]):not([disabled]), button:not([disabled])');
  if (target) {
    try {
      target.focus({ preventScroll: true });
      if (target.tagName === 'INPUT' && target.type !== 'checkbox') target.select();
    } catch { /* focus is a nicety */ }
  }
  return overlay;
}

function closeModal(overlay) {
  const node = overlay || els.modalRoot.lastElementChild;
  if (!node) return;
  node.remove();
  if (!els.modalRoot.firstElementChild) {
    document.body.classList.remove('modal-open');
    if (lastFocus && document.contains(lastFocus)) {
      try { lastFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    lastFocus = null;
  }
}

function closeAllModals() {
  while (els.modalRoot.firstElementChild) els.modalRoot.firstElementChild.remove();
  document.body.classList.remove('modal-open');
  if (lastFocus && document.contains(lastFocus)) {
    try { lastFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  lastFocus = null;
}

function openConfirm({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, onConfirm }) {
  let overlay = null;
  const html = `
    <div class="sheet-head">
      <h2 class="sheet-title">${esc(title)}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <p class="confirm-text">${esc(message)}</p>
    <div class="sheet-actions">
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-big btn-block" data-confirm>${esc(confirmLabel)}</button>
      <button type="button" class="btn btn-ghost btn-big btn-block" data-close data-autofocus>${esc(cancelLabel)}</button>
    </div>`;
  overlay = openModal(html, (sheet) => {
    sheet.querySelector('[data-confirm]').addEventListener('click', () => {
      closeModal(overlay);
      Promise.resolve()
        .then(onConfirm)
        .catch((err) => {
          console.error(err);
          showToast(err?.message || 'Something went wrong. Try again.');
        });
    });
  });
}

// ---------- Scan photo (AI reader) ----------

function handleScanClick() {
  if (!aiReader.isReaderAvailable()) {
    showToast('The photo reader is not ready.');
    return;
  }
  scanUi.start();
}

const scanUi = createScanUi({
  getSelectedDate: () => state.date,
  getDay: (date) => data.days.find((d) => d.date === date) || null,
  getApiKey: () => store.getApiKey(),
  refresh,
  openDay: async (date) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) state.date = date;
    state.view = 'day';
    await refresh({ top: true });
  },
  openSettings,
  openModal,
  closeModal,
  closeAllModals,
  openConfirm,
  showToast,
  showCelebration,
  icon,
});

// ---------- Add item sheet (day screen) ----------

function openAddSheet() {
  const draft = { mode: null, priceItemId: null, sample: false, name: '', originalPrice: null };

  const html = `
    <div class="sheet-head">
      <h2 class="sheet-title">Add item</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <p class="sheet-sub">Pick an item from your price list, or type a new one.</p>
    <label class="field">
      <span class="field-label">Find or type an item</span>
      <input type="search" id="add-search" class="input input-search" placeholder="Example: Skyflakes" autocomplete="off">
    </label>
    <ul class="pick-list" id="add-pick" aria-label="Price list"></ul>
    <form id="add-form" class="form" novalidate hidden>
      <p class="chosen-line" id="add-chosen" hidden></p>
      <p class="pick-note" id="add-note" hidden></p>
      <label class="field" id="add-name-field">
        <span class="field-label">Item name</span>
        <input type="text" id="add-name" class="input" placeholder="Example: Skyflakes" autocomplete="off" maxlength="60">
      </label>
      <div class="field-row">
        <label class="field">
          <span class="field-label">Price each (₱)</span>
          <input type="number" id="add-price" class="input" inputmode="decimal" step="0.01" min="0" placeholder="0.00">
        </label>
        <div class="field">
          <span class="field-label" id="add-count-label">How many sold</span>
          <div class="stepper stepper-lg" role="group" aria-labelledby="add-count-label">
            <button type="button" class="step-btn step-minus" id="add-dec" aria-label="One less">−</button>
            <input type="number" id="add-count" class="step-input" inputmode="numeric" min="1" step="1" value="1" aria-label="How many sold">
            <button type="button" class="step-btn step-plus" id="add-inc" aria-label="One more">+</button>
          </div>
        </div>
      </div>
      <label class="check" id="add-save-wrap">
        <input type="checkbox" id="add-save" checked>
        <span id="add-save-label">Save this price in the price list</span>
      </label>
      <p class="form-error" id="add-error" role="alert" hidden></p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary btn-big btn-block" id="add-submit">Add to day</button>
      </div>
    </form>
  `;

  openModal(html, (sheet, overlay) => {
    const search = sheet.querySelector('#add-search');
    const pick = sheet.querySelector('#add-pick');
    const form = sheet.querySelector('#add-form');
    const chosen = sheet.querySelector('#add-chosen');
    const note = sheet.querySelector('#add-note');
    const nameField = sheet.querySelector('#add-name-field');
    const nameInput = sheet.querySelector('#add-name');
    const priceInput = sheet.querySelector('#add-price');
    const countInput = sheet.querySelector('#add-count');
    const saveWrap = sheet.querySelector('#add-save-wrap');
    const saveInput = sheet.querySelector('#add-save');
    const saveLabel = sheet.querySelector('#add-save-label');
    const errorEl = sheet.querySelector('#add-error');

    const countOf = () => {
      const n = store.parseCount(countInput.value);
      return Number.isNaN(n) ? 1 : n;
    };

    function renderPick() {
      const q = search.value.trim();
      const ql = q.toLowerCase();
      const matches = data.prices.filter((p) => p.name.toLowerCase().includes(ql));
      const exact = q !== '' && data.prices.some((p) => p.name.trim().toLowerCase() === ql);
      let rows = '';
      for (const p of matches) {
        const sel = draft.mode === 'saved' && draft.priceItemId === p.id;
        rows += `<li><button type="button" class="pick-row${sel ? ' is-selected' : ''}" data-pick="${esc(p.id)}" aria-pressed="${sel}">
          <span class="pick-name">${esc(p.name)}${p.sample ? ' ' + sampleChip() : ''}</span>
          <span class="pick-price">${money(p.price)}</span>
        </button></li>`;
      }
      if (!exact) {
        const label = q ? `+ Add new item “${esc(q)}”` : '+ Add new item';
        rows += `<li><button type="button" class="pick-row pick-new" data-pick="new">${label}</button></li>`;
      }
      if (!matches.length && !q) {
        rows = '<li class="pick-empty">Your price list is empty. Add your first item below.</li>' + rows;
      }
      pick.innerHTML = rows;
    }

    function selectSaved(p) {
      draft.mode = 'saved';
      draft.priceItemId = p.id;
      draft.name = p.name;
      draft.sample = !!p.sample;
      draft.originalPrice = p.price;
      chosen.hidden = false;
      chosen.innerHTML = `<span>${esc(p.name)}</span>${p.sample ? ' ' + sampleChip() : ''}`;
      nameField.hidden = true;
      priceInput.value = String(p.price);
      countInput.value = '1';
      saveWrap.hidden = false;
      saveInput.checked = true;
      saveLabel.textContent = 'Use this price from now on';
      const inDay = (data.day.items || []).some((i) => i.name.trim().toLowerCase() === p.name.trim().toLowerCase());
      note.hidden = !inDay;
      note.textContent = inDay ? 'Already on this day. The counts will be added together.' : '';
      errorEl.hidden = true;
      form.hidden = false;
      renderPick();
      priceInput.focus();
      priceInput.select();
    }

    function selectNew(prefillName) {
      draft.mode = 'new';
      draft.priceItemId = null;
      draft.sample = false;
      draft.originalPrice = null;
      chosen.hidden = true;
      nameField.hidden = false;
      nameInput.value = prefillName || '';
      priceInput.value = '';
      countInput.value = '1';
      saveWrap.hidden = false;
      saveInput.checked = true;
      saveLabel.textContent = 'Save this price in the price list';
      note.hidden = true;
      errorEl.hidden = true;
      form.hidden = false;
      renderPick();
      if (prefillName) {
        priceInput.focus();
      } else {
        nameInput.focus();
      }
    }

    search.addEventListener('input', renderPick);

    pick.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick]');
      if (!btn) return;
      const picked = btn.dataset.pick;
      if (picked === 'new') {
        selectNew(search.value.trim());
        return;
      }
      const p = data.prices.find((x) => x.id === picked);
      if (p) selectSaved(p);
    });

    sheet.querySelector('#add-dec').addEventListener('click', () => {
      countInput.value = String(Math.max(1, countOf() - 1));
    });
    sheet.querySelector('#add-inc').addEventListener('click', () => {
      countInput.value = String(Math.min(99999, countOf() + 1));
    });
    countInput.addEventListener('change', () => {
      countInput.value = String(countOf());
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!draft.mode) return;

      const mode = draft.mode;
      const name = mode === 'new' ? nameInput.value.trim().replace(/\s+/g, ' ') : draft.name;
      const price = store.parsePrice(priceInput.value);
      const count = store.parseCount(countInput.value);

      if (!name) {
        showFormError(errorEl, 'Enter an item name.');
        nameInput.focus();
        return;
      }
      if (Number.isNaN(price)) {
        showFormError(errorEl, 'Enter a price of 0 or more.');
        priceInput.focus();
        return;
      }
      if (Number.isNaN(count)) {
        showFormError(errorEl, 'Enter how many sold (1 or more).');
        countInput.focus();
        return;
      }

      const saveToPrices = saveInput.checked;
      const priceItemId = draft.priceItemId;
      const originalPrice = draft.originalPrice;
      const sample = draft.sample;
      const firstOnDay = !(data.day.items || []).length;

      closeModal(overlay);
      enqueue(async () => {
        if (mode === 'new') {
          let item = null;
          if (saveToPrices) item = await store.savePriceItem({ name, price });
          await store.addLineToDay(state.date, {
            name, price, count, priceItemId: item ? item.id : null, sample: false,
          });
        } else {
          let lineSample = sample;
          if (saveToPrices && price !== originalPrice) {
            const updated = await store.savePriceItem({ id: priceItemId, name, price });
            lineSample = updated.sample;
          }
          await store.addLineToDay(state.date, { name, price, count, priceItemId, sample: lineSample });
        }
        await refresh();
        if (firstOnDay) {
          showCelebration({ title: 'First item saved!', sub: `${name} · ${money(store.dayTotal(data.day))}` });
        } else {
          showToast(`Added: ${name} × ${count}`);
        }
      });
    });

    renderPick();
  });
}

// ---------- Edit line sheet (day screen) ----------

function openEditLineSheet(line) {
  const key = line.name.trim().toLowerCase();
  const priceMatch = data.prices.find((p) => (line.priceItemId && p.id === line.priceItemId))
    || data.prices.find((p) => p.name.trim().toLowerCase() === key);
  const canSavePrice = !!priceMatch || !line.sample;
  const inPriceList = !!priceMatch;

  const html = `
    <div class="sheet-head">
      <h2 class="sheet-title">Edit item</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <form id="edit-form" class="form" novalidate>
      <label class="field">
        <span class="field-label">Item name</span>
        <input type="text" id="edit-name" class="input" value="${esc(line.name)}" autocomplete="off" maxlength="60">
      </label>
      <div class="field-row">
        <label class="field">
          <span class="field-label">Price each (₱)</span>
          <input type="number" id="edit-price" class="input" inputmode="decimal" step="0.01" min="0" value="${line.price}">
        </label>
        <div class="field">
          <span class="field-label" id="edit-count-label">How many sold</span>
          <div class="stepper stepper-lg" role="group" aria-labelledby="edit-count-label">
            <button type="button" class="step-btn step-minus" id="edit-dec" aria-label="One less">−</button>
            <input type="number" id="edit-count" class="step-input" inputmode="numeric" min="1" step="1" value="${line.count}" aria-label="How many sold">
            <button type="button" class="step-btn step-plus" id="edit-inc" aria-label="One more">+</button>
          </div>
        </div>
      </div>
      <label class="check" id="edit-save-wrap" ${canSavePrice ? '' : 'hidden'}>
        <input type="checkbox" id="edit-save" ${inPriceList ? 'checked' : ''}>
        <span>Save this price in the price list too</span>
      </label>
      <p class="form-error" id="edit-error" role="alert" hidden></p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary btn-big btn-block">Save changes</button>
        <button type="button" class="btn btn-danger-outline btn-big btn-block" id="edit-delete">Delete from this day</button>
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Cancel</button>
      </div>
    </form>
  `;

  openModal(html, (sheet, overlay) => {
    const form = sheet.querySelector('#edit-form');
    const nameInput = sheet.querySelector('#edit-name');
    const priceInput = sheet.querySelector('#edit-price');
    const countInput = sheet.querySelector('#edit-count');
    const saveInput = sheet.querySelector('#edit-save');
    const errorEl = sheet.querySelector('#edit-error');

    const countOf = () => {
      const n = store.parseCount(countInput.value);
      return Number.isNaN(n) ? 1 : n;
    };
    sheet.querySelector('#edit-dec').addEventListener('click', () => {
      countInput.value = String(Math.max(1, countOf() - 1));
    });
    sheet.querySelector('#edit-inc').addEventListener('click', () => {
      countInput.value = String(Math.min(99999, countOf() + 1));
    });
    countInput.addEventListener('change', () => {
      countInput.value = String(countOf());
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim().replace(/\s+/g, ' ');
      const price = store.parsePrice(priceInput.value);
      const count = store.parseCount(countInput.value);
      if (!name) {
        showFormError(errorEl, 'Enter an item name.');
        nameInput.focus();
        return;
      }
      if (Number.isNaN(price)) {
        showFormError(errorEl, 'Enter a price of 0 or more.');
        priceInput.focus();
        return;
      }
      if (Number.isNaN(count)) {
        showFormError(errorEl, 'Enter how many sold (1 or more).');
        countInput.focus();
        return;
      }
      const updatePriceList = canSavePrice && saveInput.checked;
      closeModal(overlay);
      enqueue(async () => {
        await store.updateLine(state.date, line.id, { name, price, count, updatePriceList });
        await refresh();
        showToast('Changes saved.');
      });
    });

    sheet.querySelector('#edit-delete').addEventListener('click', () => {
      const shownName = nameInput.value.trim() || line.name;
      const shownCount = countOf();
      openConfirm({
        title: 'Delete item?',
        message: `Remove "${shownName}" (${shownCount} sold) from this day?`,
        confirmLabel: 'Delete item',
        danger: true,
        onConfirm: async () => {
          closeModal();
          await store.deleteLine(state.date, line.id);
          await refresh();
          showToast('Item deleted.');
        },
      });
    });
  });
}

// ---------- Price list sheet ----------

function openPriceSheet(item) {
  const editing = !!item;
  const html = `
    <div class="sheet-head">
      <h2 class="sheet-title">${editing ? 'Edit price' : 'New item'}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <form id="price-form" class="form" novalidate>
      <label class="field">
        <span class="field-label">Item name</span>
        <input type="text" id="price-name" class="input" value="${esc(item?.name || '')}" placeholder="Example: Skyflakes" autocomplete="off" maxlength="60">
      </label>
      <label class="field">
        <span class="field-label">Price each (₱)</span>
        <input type="number" id="price-value" class="input" inputmode="decimal" step="0.01" min="0" placeholder="0.00" value="${item ? item.price : ''}">
      </label>
      <p class="sheet-note">This price is used on new days. Old days keep their own prices.</p>
      <p class="form-error" id="price-error" role="alert" hidden></p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary btn-big btn-block">${editing ? 'Save changes' : 'Save item'}</button>
        ${editing ? '<button type="button" class="btn btn-danger-outline btn-big btn-block" id="price-delete">Delete from price list</button>' : ''}
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Cancel</button>
      </div>
    </form>
  `;

  openModal(html, (sheet, overlay) => {
    const form = sheet.querySelector('#price-form');
    const nameInput = sheet.querySelector('#price-name');
    const priceInput = sheet.querySelector('#price-value');
    const errorEl = sheet.querySelector('#price-error');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim().replace(/\s+/g, ' ');
      const price = store.parsePrice(priceInput.value);
      if (!name) {
        showFormError(errorEl, 'Enter an item name.');
        nameInput.focus();
        return;
      }
      if (Number.isNaN(price)) {
        showFormError(errorEl, 'Enter a price of 0 or more.');
        priceInput.focus();
        return;
      }
      closeModal(overlay);
      enqueue(async () => {
        await store.savePriceItem({ id: editing ? item.id : null, name, price });
        await refresh();
        showToast(editing ? 'Price saved.' : `Saved: ${name}`);
      });
    });

    const deleteBtn = sheet.querySelector('#price-delete');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        openConfirm({
          title: 'Delete from price list?',
          message: `Remove "${item.name}" from the price list? Saved days will not change.`,
          confirmLabel: 'Delete item',
          danger: true,
          onConfirm: async () => {
            closeModal();
            await store.deletePriceItem(item.id);
            await refresh();
            showToast('Removed from price list.');
          },
        });
      });
    }
  });
}

// ---------- events ----------

function findLine(lineId) {
  return (data.day.items || []).find((i) => i.id === lineId) || null;
}

function onMainClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;

  switch (action) {
    case 'prev-day':
      state.date = store.shiftDate(state.date, -1);
      refresh();
      break;
    case 'next-day':
      if (state.date < todayCache) {
        state.date = store.shiftDate(state.date, 1);
        refresh();
      }
      break;
    case 'go-today':
      state.date = todayCache;
      refresh();
      break;
    case 'scan':
      handleScanClick();
      break;
    case 'settings-back':
      closeSettings();
      break;
    case 'clear-sample':
      openConfirm({
        title: 'Clear sample data?',
        message: 'This removes the example items and example days. Your own items and days stay.',
        confirmLabel: 'Clear sample data',
        danger: true,
        onConfirm: async () => {
          await store.clearSampleData();
          await refresh();
          showToast('Sample data cleared.');
        },
      });
      break;
    case 'add-item':
      openAddSheet();
      break;
    case 'edit-line': {
      const line = findLine(btn.dataset.line);
      if (line) openEditLineSheet(line);
      break;
    }
    case 'inc': {
      const id = btn.dataset.line;
      enqueue(async () => {
        const line = (await store.getDay(state.date))?.items.find((i) => i.id === id);
        if (!line) return;
        await store.setLineCount(state.date, id, line.count + 1);
        await refresh();
      });
      break;
    }
    case 'dec': {
      const id = btn.dataset.line;
      enqueue(async () => {
        const line = (await store.getDay(state.date))?.items.find((i) => i.id === id);
        if (!line || line.count <= 1) return;
        await store.setLineCount(state.date, id, line.count - 1);
        await refresh();
      });
      break;
    }
    case 'new-price-item':
      openPriceSheet(null);
      break;
    case 'edit-price-item': {
      const item = data.prices.find((p) => p.id === btn.dataset.priceId);
      if (item) openPriceSheet(item);
      break;
    }
    case 'dash-period':
      state.dashPeriod = btn.dataset.period;
      render();
      break;
    case 'open-day': {
      const date = btn.dataset.date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) break;
      state.date = date;
      state.view = 'day';
      refresh({ top: true });
      break;
    }
    case 'open-today':
      state.date = todayCache;
      state.view = 'day';
      refresh({ top: true });
      break;
    default:
      break;
  }
}

function bindEvents() {
  els.main.addEventListener('click', onMainClick);

  els.main.addEventListener('change', (e) => {
    if (e.target.id === 'day-date') {
      const val = e.target.value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        state.date = val;
        refresh();
      } else {
        render();
      }
    }
  });

  els.main.addEventListener('input', (e) => {
    if (e.target.id === 'price-search') {
      state.priceQuery = e.target.value;
      const rows = document.getElementById('price-rows');
      if (rows) rows.innerHTML = priceRowsHtml();
    }
  });

  for (const tab of els.tabs) {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  }

  const gear = document.getElementById('settings-btn');
  if (gear) gear.addEventListener('click', openSettings);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const top = els.modalRoot.lastElementChild;
    if (!top) return;
    e.preventDefault();
    if (typeof top._onRequestClose === 'function') top._onRequestClose();
    else closeModal(top);
  });

  // If the app stays open past midnight, follow the new day.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = store.todayStr();
    if (now !== todayCache) {
      if (state.view === 'day' && state.date === todayCache) state.date = now;
      todayCache = now;
      refresh();
    }
  });
}

// ---------- start ----------

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service worker did not start. The app still works online.', err);
  }
}

async function init() {
  bindEvents();
  registerServiceWorker();
  try {
    await store.seedSampleData();
  } catch (err) {
    console.error('Sample data could not be loaded.', err);
  }
  try {
    await refresh({ top: true });
  } catch (err) {
    console.error(err);
    els.views.day.hidden = false;
    els.views.day.innerHTML = emptyHtml('calendar', 'Could not load your data', 'Reload the page. If this keeps happening, check that the browser allows storage for this site.');
  }
}

init();
