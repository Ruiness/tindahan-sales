// Scan photo screens: picker, waiting, one question at a time, review and save.
// The decisions live in scan.js. This file only draws sheets and passes answers on.
import * as store from './store.js';
import { createScanSession } from './scan.js';
import { readPagePhoto } from './ai-reader.js';
import { OFFLINE_SCAN_MESSAGE, OFFLINE_PHOTO_KEPT, OFFLINE_SAVED_OK, isOffline } from './offline.js';

const money = store.money;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function capWords(value) {
  return String(value || '').split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

export function createScanUi(ctx) {
  const { icon } = ctx;

  let overlay = null;   // the sheet that is open now
  let current = null;   // { session, photo, token }
  let token = 0;        // older requests and stopped scans are ignored
  let editLineId = null;
  let keptFile = null;  // the picked photo, kept so a read that fails offline can be retried

  function openSheet(html, onMount, opts = {}) {
    const old = overlay;
    const ov = ctx.openModal(html, (sheet) => { if (onMount) onMount(sheet); }, opts);
    overlay = ov;
    if (old && old !== ov) ctx.closeModal(old);
    return ov;
  }

  function head(title) {
    return `<div class="sheet-head">
      <h2 class="sheet-title">${esc(title)}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>`;
  }

  // ---------- entry ----------

  async function start() {
    current = null;
    editLineId = null;
    let key = '';
    try { key = await store.getApiKey(); } catch { key = ''; }
    if (!key) {
      keptFile = null;
      showNoKey();
      return;
    }
    if (isOffline(typeof navigator !== 'undefined' ? navigator : null)) {
      showOffline();
      return;
    }
    // A photo picked before is retried without picking it again.
    if (keptFile) {
      handleFile(keptFile);
      return;
    }
    showPicker();
  }

  function showNoKey() {
    openSheet(`
      ${head('Add your key in Settings')}
      <div class="scan-hero">${icon('camera')}</div>
      <p class="scan-lead">The photo reader needs your free Google Gemini key.</p>
      <p class="sheet-sub">Enter it once in Settings. It stays on this phone.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" data-scan-open-settings data-autofocus>Open Settings</button>
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Not now</button>
      </div>
    `, (sheet) => {
      sheet.querySelector('[data-scan-open-settings]').addEventListener('click', () => {
        ctx.closeAllModals();
        ctx.openSettings();
      });
    });
  }

  function showPicker() {
    openSheet(`
      ${head('Scan photo')}
      <p class="sheet-sub">Take a photo of the page, or pick one from the gallery. You check the list before it is saved.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" data-scan-camera data-autofocus>${icon('camera')}<span>Take photo</span></button>
        <button type="button" class="btn btn-outline btn-big btn-block" data-scan-gallery>${icon('photo')}<span>Choose from gallery</span></button>
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Not now</button>
      </div>
      <input type="file" id="scan-camera-input" class="file-hidden" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true">
      <input type="file" id="scan-gallery-input" class="file-hidden" accept="image/*" tabindex="-1" aria-hidden="true">
    `, (sheet) => {
      const cam = sheet.querySelector('#scan-camera-input');
      const gal = sheet.querySelector('#scan-gallery-input');
      const onChange = (input) => () => {
        const file = input.files && input.files[0];
        input.value = '';
        if (file) handleFile(file);
      };
      cam.addEventListener('change', onChange(cam));
      gal.addEventListener('change', onChange(gal));
      sheet.querySelector('[data-scan-camera]').addEventListener('click', () => cam.click());
      sheet.querySelector('[data-scan-gallery]').addEventListener('click', () => gal.click());
    });
  }

  // No internet. The picked photo stays in keptFile, so nothing is lost.
  function showOffline() {
    const hasPhoto = !!keptFile;
    openSheet(`
      ${head('No internet')}
      <div class="scan-hero">${icon('camera')}</div>
      <p class="scan-lead">${esc(OFFLINE_SCAN_MESSAGE)}</p>
      <p class="sheet-sub">${esc(hasPhoto ? OFFLINE_PHOTO_KEPT : OFFLINE_SAVED_OK)}</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" data-scan-offline-retry data-autofocus>Try again</button>
        ${hasPhoto ? '<button type="button" class="btn btn-outline btn-big btn-block" data-scan-offline-new>Choose another photo</button>' : ''}
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Close</button>
      </div>
    `, (sheet) => {
      sheet.querySelector('[data-scan-offline-retry]').addEventListener('click', () => {
        if (keptFile) handleFile(keptFile);
        else start();
      });
      const newBtn = sheet.querySelector('[data-scan-offline-new]');
      if (newBtn) {
        newBtn.addEventListener('click', () => { keptFile = null; showPicker(); });
      }
    });
  }

  // ---------- reading the photo ----------

  function showProcessing(activeToken, controller) {
    return openSheet(`
      <div class="processing" role="status" aria-live="polite">
        <div class="reader-orbit" aria-hidden="true">
          <span class="orbit-ring"></span>
          <span class="orbit-ring ring-2"></span>
          <span class="orbit-icon">${icon('camera')}</span>
        </div>
        <strong class="processing-title">Reading the photo…</strong>
        <span class="processing-sub" data-wait-note>This can take a few seconds. Keep this screen open.</span>
        <span class="scan-progress" aria-hidden="true"><span></span></span>
      </div>
    `, null, {
      locked: true,
      onRequestClose: () => {
        ctx.openConfirm({
          title: 'Stop reading?',
          message: 'The photo will not be saved.',
          confirmLabel: 'Stop',
          cancelLabel: 'Keep waiting',
          danger: true,
          onConfirm: () => {
            if (activeToken === token) token += 1;
            current = null;
            keptFile = null;
            if (controller) { try { controller.abort(); } catch { /* ignore */ } }
            ctx.closeAllModals();
            ctx.showToast('Stopped.');
          },
        });
      },
    });
  }

  async function handleFile(file) {
    editLineId = null;
    keptFile = file;
    if (isOffline(typeof navigator !== 'undefined' ? navigator : null)) {
      current = null;
      showOffline();
      return;
    }
    const activeToken = ++token;
    let controller = null;
    try { controller = new AbortController(); } catch { controller = null; }
    const layer = showProcessing(activeToken, controller);

    try {
      const apiKey = await store.getApiKey();
      if (activeToken !== token) return;
      if (!apiKey) { showNoKey(); return; }

      const result = await readPagePhoto(file, {
        apiKey,
        signal: controller ? controller.signal : undefined,
        onRetry: (attempt, total) => {
          if (activeToken !== token) return;
          const note = layer ? layer.querySelector('[data-wait-note]') : null;
          if (note) note.textContent = `Google is busy. Trying again (${attempt} of ${total})…`;
        },
      });
      if (activeToken !== token) return;

      const [prices, aliases] = await Promise.all([store.listPriceItems(), store.listAliases()]);
      if (activeToken !== token) return;

      const session = createScanSession({
        aiResult: result.text,
        selectedDate: ctx.getSelectedDate(),
        priceItems: prices,
        aliases,
      });
      current = { session, photo: result.photo, token: activeToken };
      keptFile = null;
      if (session.empty) {
        showEmpty();
        return;
      }
      askNext();
    } catch (err) {
      if (activeToken !== token) return;
      if (err?.code === 'network') {
        // The connection dropped or the phone went offline. Keep the photo for Try again.
        current = null;
        showOffline();
        return;
      }
      keptFile = null;
      showError(err);
    }
  }

  function showEmpty() {
    openSheet(`
      ${head('No items found')}
      <p class="scan-lead">I could not find any items on this photo.</p>
      <p class="sheet-sub">Try again with the whole page in the photo, good light, and no blur.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" data-scan-retry data-autofocus>Try another photo</button>
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Close</button>
      </div>
    `, (sheet) => {
      sheet.querySelector('[data-scan-retry]').addEventListener('click', () => { current = null; showPicker(); });
    });
  }

  function showError(err) {
    const code = err?.code || '';
    const message = err?.message || 'The photo could not be read. Try again.';
    if (code === 'no-key') { showNoKey(); return; }
    const keyProblem = code === 'bad-key' || code === 'model';
    openSheet(`
      ${head(keyProblem ? 'Check your key' : 'Photo not read')}
      <p class="scan-lead">${esc(message)}</p>
      <div class="sheet-actions">
        ${keyProblem
          ? `<button type="button" class="btn btn-primary btn-big btn-block" data-scan-open-settings data-autofocus>Open Settings</button>
             <button type="button" class="btn btn-outline btn-big btn-block" data-scan-retry>Try another photo</button>`
          : `<button type="button" class="btn btn-primary btn-big btn-block" data-scan-retry data-autofocus>Try another photo</button>`}
        <button type="button" class="btn btn-ghost btn-big btn-block" data-close>Close</button>
      </div>
    `, (sheet) => {
      sheet.querySelector('[data-scan-retry]').addEventListener('click', () => { current = null; showPicker(); });
      const settingsBtn = sheet.querySelector('[data-scan-open-settings]');
      if (settingsBtn) {
        settingsBtn.addEventListener('click', () => { current = null; ctx.closeAllModals(); ctx.openSettings(); });
      }
    });
  }

  // ---------- questions ----------

  function askNext() {
    if (!current) return;
    let q = null;
    try {
      q = current.session.nextQuestion();
    } catch (err) {
      showError(err);
      return;
    }
    if (!q) { showReview(); return; }
    editLineId = null;
    showQuestion(q);
  }

  function submitAnswer(q, answer, errorEl) {
    try {
      current.session.applyAnswer(q, answer);
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.message || 'Try again.';
        errorEl.hidden = false;
      }
      return false;
    }
    askNext();
    return true;
  }

  function showQuestion(q) {
    switch (q.type) {
      case 'date': showDateQuestion(q); break;
      case 'name': showNameQuestion(q); break;
      case 'price-change': showPriceChangeQuestion(q); break;
      case 'size-group': showSizeGroupQuestion(q); break;
      case 'size-choice': showSizeChoiceQuestion(q); break;
      case 'new-price': showNewPriceQuestion(q); break;
      case 'count': showCountQuestion(q); break;
      default: showError(new Error('Unknown question.'));
    }
  }

  function showDateQuestion(q) {
    const different = q.kind === 'different' && q.aiDate;
    const target = different ? q.aiDate : q.selectedDate;
    const title = different ? `Is this page for ${store.formatDateLong(q.aiDate)}?` : `Use ${store.formatDateLong(q.selectedDate)}?`;
    const sub = different
      ? 'The date on the photo looks different from the day you picked.'
      : 'I could not read the date on the photo.';
    openSheet(`
      ${head(title)}
      <p class="sheet-sub">${esc(sub)}</p>
      <div class="scan-big-pair">
        <button type="button" class="btn btn-primary btn-big" data-ans-yes data-autofocus>Yes</button>
        <button type="button" class="btn btn-outline btn-big" data-ans-change>Change</button>
      </div>
      <form class="form" id="scan-date-form" hidden novalidate>
        <label class="field">
          <span class="field-label">Pick the day</span>
          <input type="date" id="scan-date-input" class="input" value="${esc(target)}">
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-big btn-block">Use this day</button>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-date-form');
      const input = sheet.querySelector('#scan-date-input');
      const errorEl = form.querySelector('.form-error');
      sheet.querySelector('[data-ans-yes]').addEventListener('click', () => submitAnswer(q, { accept: true }));
      sheet.querySelector('[data-ans-change]').addEventListener('click', () => {
        form.hidden = false;
        input.focus();
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { date: input.value }, errorEl);
      });
    });
  }

  function bindNameResultSheet(sheet, q) {
    const box = sheet.querySelector('.scan-change');
    const errorEl = box.querySelector('.form-error');
    const yes = sheet.querySelector('[data-ans-yes]');
    if (yes) yes.addEventListener('click', () => submitAnswer(q, { action: 'accept-guess' }));
    const change = sheet.querySelector('[data-ans-change]');
    if (change) {
      change.addEventListener('click', () => {
        box.hidden = false;
        const inp = box.querySelector('.scan-new-name');
        if (inp) { inp.focus(); inp.select(); }
      });
    }
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-id]');
      if (btn) submitAnswer(q, { action: 'pick', priceItemId: btn.dataset.pickId }, errorEl);
    });
    const form = box.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitAnswer(q, { action: 'new', name: form.querySelector('.scan-new-name').value }, errorEl);
    });
  }

  function showNameQuestion(q) {
    const raw = q.rawName || '';
    if (q.guess) {
      const g = q.guess;
      const hints = [];
      if (g.price != null) hints.push(`Saved price: ${money(g.price)} each.`);
      if (q.price != null && q.price !== g.price) hints.push(`Photo price: ${money(q.price)} each.`);
      openSheet(`
        ${head(`Is this ${g.name}?`)}
        <p class="scan-quote">Written on the page: <strong>“${esc(raw)}”</strong></p>
        ${hints.length ? `<p class="scan-meta">${esc(hints.join(' '))}</p>` : ''}
        <div class="scan-big-pair">
          <button type="button" class="btn btn-primary btn-big" data-ans-yes data-autofocus>Yes</button>
          <button type="button" class="btn btn-outline btn-big" data-ans-change>Change</button>
        </div>
        <div class="scan-change" hidden>
          ${q.matches.length ? `<p class="field-label">Other items in your price list</p>
          <ul class="pick-list scan-pick-list">${q.matches.map((m) => `<li><button type="button" class="pick-row" data-pick-id="${esc(m.priceItemId)}"><span class="pick-name">${esc(m.name)}</span><span class="pick-price">${money(m.price)}</span></button></li>`).join('')}</ul>` : ''}
          <form class="form" novalidate>
            <label class="field">
              <span class="field-label">Or type the correct name</span>
              <input type="text" class="input scan-new-name" value="${esc(raw)}" maxlength="60" autocomplete="off" placeholder="Item name">
            </label>
            <p class="form-error" role="alert" hidden></p>
            <button type="submit" class="btn btn-outline btn-big btn-block">Use this name</button>
          </form>
        </div>
      `, (sheet) => bindNameResultSheet(sheet, q));
      return;
    }

    // No close guess: ask for the name. It is a new item (or the read was unsure).
    const unsure = (q.confidence ?? 1) < 0.7;
    openSheet(`
      ${head(raw ? `What is “${raw}”?` : 'What is this item?')}
      <p class="sheet-sub">${unsure ? 'I am not sure of this name. Type it, or pick a saved item.' : 'It is not in your price list yet. Type its name to add it.'}</p>
      <div class="scan-change">
        ${q.matches.length ? `<p class="field-label">Is it one of these?</p>
        <ul class="pick-list scan-pick-list">${q.matches.map((m) => `<li><button type="button" class="pick-row" data-pick-id="${esc(m.priceItemId)}"><span class="pick-name">${esc(m.name)}</span><span class="pick-price">${money(m.price)}</span></button></li>`).join('')}</ul>
        <p class="field-label">Not on the list?</p>` : ''}
        <form class="form" novalidate>
          <label class="field">
            <span class="field-label">Item name</span>
            <input type="text" class="input scan-new-name" value="${esc(raw)}" maxlength="60" autocomplete="off" placeholder="Item name" data-autofocus>
          </label>
          <p class="form-error" role="alert" hidden></p>
          <button type="submit" class="btn btn-primary btn-big btn-block">Next</button>
        </form>
      </div>
    `, (sheet) => bindNameResultSheet(sheet, q));
  }

  function showPriceChangeQuestion(q) {
    openSheet(`
      ${head(`Price of ${q.name} changed?`)}
      <p class="scan-price-big">${money(q.savedPrice)} <span aria-hidden="true">→</span><span class="sr-only">to</span> ${money(q.seenPrice)}</p>
      <p class="sheet-sub">The saved price is ${money(q.savedPrice)}. The photo shows ${money(q.seenPrice)}.</p>
      <div class="scan-big-pair">
        <button type="button" class="btn btn-primary btn-big" data-ans-yes data-autofocus>Yes</button>
        <button type="button" class="btn btn-outline btn-big" data-ans-change>Change</button>
      </div>
      <form class="form" id="scan-price-form" hidden novalidate>
        <label class="field">
          <span class="field-label">Price each (₱)</span>
          <input type="number" id="scan-price-input" class="input" inputmode="decimal" step="0.01" min="0" value="${q.seenPrice}">
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-big btn-block">Use this price</button>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-price-form');
      const input = sheet.querySelector('#scan-price-input');
      const errorEl = form.querySelector('.form-error');
      sheet.querySelector('[data-ans-yes]').addEventListener('click', () => submitAnswer(q, { price: q.seenPrice }));
      sheet.querySelector('[data-ans-change]').addEventListener('click', () => {
        form.hidden = false;
        input.focus();
        input.select();
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { price: store.parsePrice(input.value) }, errorEl);
      });
    });
  }

  function showSizeGroupQuestion(q) {
    const baseDisp = capWords(q.base);
    const readNames = (sheet) => q.entries.map((entry) => ({
      price: entry.price,
      name: sheet.querySelector(`.scan-group-name[data-price="${String(entry.price)}"]`).value,
    }));

    if (q.allNamed) {
      const lines = q.entries.map((e) => `<span class="scan-size-line"><strong>${money(e.price)}</strong> = ${esc(e.name)}</span>`).join('');
      openSheet(`
        ${head('Are these the right ones?')}
        <p class="scan-quote">Written on the page: <strong>“${esc(q.rawName)}”</strong></p>
        <p class="scan-size-lines">${lines}</p>
        <p class="sheet-sub">The photo has more than one price for this name.</p>
        <div class="scan-big-pair">
          <button type="button" class="btn btn-primary btn-big" data-ans-yes data-autofocus>Yes</button>
          <button type="button" class="btn btn-outline btn-big" data-ans-change>Change</button>
        </div>
        <form class="form" id="scan-group-form" hidden novalidate>
          ${q.entries.map((e) => `<label class="field">
            <span class="field-label">${money(e.price)} name</span>
            <input type="text" class="input scan-group-name" data-price="${String(e.price)}" value="${esc(e.name)}" maxlength="60" autocomplete="off">
          </label>`).join('')}
          <p class="form-error" role="alert" hidden></p>
          <button type="submit" class="btn btn-primary btn-big btn-block">Use these names</button>
        </form>
      `, (sheet) => {
        const form = sheet.querySelector('#scan-group-form');
        const errorEl = form.querySelector('.form-error');
        sheet.querySelector('[data-ans-yes]').addEventListener('click', () => {
          submitAnswer(q, { names: q.entries.map((e) => ({ price: e.price, name: e.name })) });
        });
        sheet.querySelector('[data-ans-change]').addEventListener('click', () => {
          form.hidden = false;
          const first = form.querySelector('input');
          if (first) { first.focus(); first.select(); }
        });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          submitAnswer(q, { names: readNames(sheet) }, errorEl);
        });
      });
      return;
    }

    openSheet(`
      ${head('Name each price')}
      <p class="scan-quote">You wrote <strong>“${esc(q.rawName)}”</strong> with ${q.entries.length} prices.</p>
      <p class="sheet-sub">Type the full name for each price. For example: ${esc(baseDisp)} Bar, ${esc(baseDisp)} Powder.</p>
      <form class="form" id="scan-group-form" novalidate>
        ${q.entries.map((e, idx) => `<label class="field">
          <span class="field-label">${money(e.price)} each</span>
          <input type="text" class="input scan-group-name" data-price="${String(e.price)}" value="${esc(e.name)}" maxlength="60" autocomplete="off" placeholder="Example: ${esc(baseDisp)} ${idx === 0 ? 'Bar' : 'Powder'}" ${idx === 0 ? 'data-autofocus' : ''}>
        </label>`).join('')}
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-big btn-block">Next</button>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-group-form');
      const errorEl = form.querySelector('.form-error');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { names: readNames(sheet) }, errorEl);
      });
    });
  }

  function showSizeChoiceQuestion(q) {
    const baseDisp = capWords(q.base);
    openSheet(`
      ${head(`Which ${baseDisp} is this?`)}
      <p class="sheet-sub">${q.price != null ? `The photo shows ${money(q.price)}.` : 'The photo has no price for this line.'} Pick the one you sell.</p>
      <ul class="pick-list scan-pick-list">
        ${q.options.map((o) => `<li><button type="button" class="pick-row" data-size-pick="${esc(o.id)}"><span class="pick-name">${esc(o.name)}</span><span class="pick-price">${money(o.price)}</span></button></li>`).join('')}
      </ul>
      <form class="form" id="scan-size-form" novalidate>
        <label class="field">
          <span class="field-label">Or type another name</span>
          <input type="text" class="input" id="scan-size-name" maxlength="60" autocomplete="off" placeholder="Example: ${esc(baseDisp)} Powder">
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-outline btn-big btn-block">Use this name</button>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-size-form');
      const errorEl = form.querySelector('.form-error');
      sheet.querySelector('.scan-pick-list').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-size-pick]');
        if (btn) submitAnswer(q, { priceItemId: btn.dataset.sizePick }, errorEl);
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { name: sheet.querySelector('#scan-size-name').value }, errorEl);
      });
    });
  }

  function showNewPriceQuestion(q) {
    openSheet(`
      ${head(`Price of ${q.name}?`)}
      <p class="sheet-sub">The photo has no price for this item. Type the price so it is saved for next time.</p>
      <form class="form" id="scan-newprice-form" novalidate>
        <label class="field">
          <span class="field-label">Price each (₱)</span>
          <input type="number" id="scan-newprice-input" class="input" inputmode="decimal" step="0.01" min="0" placeholder="0.00" data-autofocus>
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-big btn-block">Next</button>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-newprice-form');
      const input = sheet.querySelector('#scan-newprice-input');
      const errorEl = form.querySelector('.form-error');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { price: input.value }, errorEl);
      });
    });
  }

  function showCountQuestion(q) {
    openSheet(`
      ${head(`How many ${q.name} sold?`)}
      <p class="sheet-sub">The count is not clear on the photo. Type how many were sold.</p>
      <form class="form" id="scan-count-form" novalidate>
        <label class="field">
          <span class="field-label">How many sold</span>
          <input type="number" id="scan-count-input" class="input" inputmode="numeric" min="1" step="1" placeholder="0" data-autofocus>
        </label>
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          <button type="submit" class="btn btn-primary btn-big btn-block">Next</button>
          <button type="button" class="btn btn-ghost btn-big btn-block" data-scan-remove>Not on the page</button>
        </div>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-count-form');
      const input = sheet.querySelector('#scan-count-input');
      const errorEl = form.querySelector('.form-error');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(q, { count: input.value }, errorEl);
      });
      sheet.querySelector('[data-scan-remove]').addEventListener('click', () => submitAnswer(q, { remove: true }));
    });
  }

  // ---------- review + save ----------

  function confirmDiscard() {
    ctx.openConfirm({
      title: 'Discard this scan?',
      message: 'Nothing will be saved. The photo and the list are dropped.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep looking',
      danger: true,
      onConfirm: () => {
        current = null;
        editLineId = null;
        keptFile = null;
        token += 1;
        ctx.closeAllModals();
      },
    });
  }

  function showReview() {
    if (!current) return;
    const review = current.session.getReview();
    const prevDay = ctx.getDay(review.date);
    const prevCount = prevDay && prevDay.items ? prevDay.items.length : 0;
    const total = review.lines.reduce((sum, l) => sum + store.lineTotal(l), 0);

    const listHtml = review.lines.length
      ? `<ul class="review-list">${review.lines.map((l) => `<li class="review-card" data-review-id="${esc(l.id)}">
          <div class="review-main">
            <span class="review-name">${esc(l.name)}</span>
            <span class="review-meta">${money(l.price)} each × ${l.count} = <strong>${money(store.lineTotal(l))}</strong></span>
            ${(l.isNew || l.priceChanged) ? `<span class="review-flags">${l.isNew ? '<span class="chip chip-new">New item</span>' : ''}${l.priceChanged ? '<span class="chip chip-change">New price</span>' : ''}</span>` : ''}
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-review-edit="${esc(l.id)}" aria-label="Edit ${esc(l.name)}">Edit</button>
        </li>`).join('')}</ul>`
      : `<div class="empty"><strong>No items left</strong><span>Close this list. Nothing will be saved.</span></div>`;

    openSheet(`
      <div class="sheet-head">
        <h2 class="sheet-title">Check the list</h2>
        <button type="button" class="icon-btn" data-review-close aria-label="Close">${icon('x')}</button>
      </div>
      ${current.photo?.dataUrl ? `<img class="review-photo" src="${current.photo.dataUrl}" alt="Photo of the notebook page">` : ''}
      <div class="review-head">
        <span class="review-date">${esc(store.formatDateLong(review.date))}</span>
        <span class="review-count">${review.lines.length} ${review.lines.length === 1 ? 'item' : 'items'}</span>
      </div>
      ${prevCount ? '<p class="pick-note">This day already has items. The same items are added together.</p>' : ''}
      <p class="sheet-sub">Check each line. Tap Edit to change it. Nothing is saved yet.</p>
      ${listHtml}
      ${review.lines.length ? `<div class="review-total"><span>Total</span><strong>${money(total)}</strong></div>` : ''}
      <div class="sheet-actions">
        ${review.lines.length ? '<button type="button" class="btn btn-primary btn-big btn-block" id="review-save" data-autofocus>Save day</button>' : ''}
        <button type="button" class="btn btn-ghost btn-big btn-block" data-review-cancel>${review.lines.length ? 'Cancel' : 'Close'}</button>
      </div>
      <p class="form-error" id="review-error" role="alert" hidden></p>
    `, (sheet) => {
      sheet.querySelector('[data-review-close]').addEventListener('click', confirmDiscard);
      sheet.querySelector('[data-review-cancel]').addEventListener('click', confirmDiscard);
      const saveBtn = sheet.querySelector('#review-save');
      if (saveBtn) saveBtn.addEventListener('click', () => saveReview(saveBtn, sheet.querySelector('#review-error')));
      const list = sheet.querySelector('.review-list');
      if (list) {
        list.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-review-edit]');
          if (!btn) return;
          editLineId = btn.dataset.reviewEdit;
          showReviewEdit();
        });
      }
    }, { onRequestClose: confirmDiscard });
  }

  function showReviewEdit() {
    if (!current) return;
    const review = current.session.getReview();
    const line = review.lines.find((l) => l.id === editLineId);
    if (!line) { editLineId = null; showReview(); return; }
    openSheet(`
      ${head('Edit line')}
      <form class="form" id="scan-edit-form" novalidate>
        <label class="field">
          <span class="field-label">Item name</span>
          <input type="text" id="scan-edit-name" class="input" value="${esc(line.name)}" maxlength="60" autocomplete="off" data-autofocus>
        </label>
        <div class="field-row">
          <label class="field">
            <span class="field-label">Price each (₱)</span>
            <input type="number" id="scan-edit-price" class="input" inputmode="decimal" step="0.01" min="0" value="${line.price}">
          </label>
          <label class="field">
            <span class="field-label">How many sold</span>
            <input type="number" id="scan-edit-count" class="input" inputmode="numeric" step="1" min="1" value="${line.count}">
          </label>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          <button type="submit" class="btn btn-primary btn-big btn-block">Save line</button>
          <button type="button" class="btn btn-danger-outline btn-big btn-block" data-scan-line-remove>Remove line</button>
          <button type="button" class="btn btn-ghost btn-big btn-block" data-scan-line-back>Back to list</button>
        </div>
      </form>
    `, (sheet) => {
      const form = sheet.querySelector('#scan-edit-form');
      const errorEl = form.querySelector('.form-error');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          current.session.updateReviewLine(line.id, {
            name: sheet.querySelector('#scan-edit-name').value,
            price: sheet.querySelector('#scan-edit-price').value,
            count: sheet.querySelector('#scan-edit-count').value,
          });
        } catch (err) {
          errorEl.textContent = err.message || 'Check the line.';
          errorEl.hidden = false;
          return;
        }
        editLineId = null;
        showReview();
      });
      sheet.querySelector('[data-scan-line-remove]').addEventListener('click', () => {
        current.session.removeReviewLine(line.id);
        editLineId = null;
        showReview();
      });
      sheet.querySelector('[data-scan-line-back]').addEventListener('click', () => {
        editLineId = null;
        showReview();
      });
    }, { onRequestClose: confirmDiscard });
  }

  async function saveReview(btn, errorEl) {
    if (!current || btn.disabled) return;
    const review = current.session.getReview();
    if (!review.lines.length) return;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await store.saveScanResult({
        date: review.date,
        lines: review.lines.map((l) => ({ name: l.name, price: l.price, count: l.count, priceItemId: l.priceItemId })),
        photo: current.photo,
        renames: review.renames,
        priceUpdates: review.priceUpdates,
        aliases: review.aliases,
      });
      const total = review.lines.reduce((sum, l) => sum + store.lineTotal(l), 0);
      current = null;
      editLineId = null;
      token += 1;
      ctx.closeAllModals();
      await ctx.openDay(review.date);
      if (typeof ctx.showCelebration === 'function') {
        ctx.showCelebration({ title: 'Day saved!', sub: `${store.formatDateLong(review.date)} · ${money(total)}` });
      } else {
        ctx.showToast(`Day saved: ${store.dayWord(review.date, store.todayStr())}`);
      }
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err?.message || 'Could not save. Try again.';
        errorEl.hidden = false;
      }
      btn.disabled = false;
      btn.textContent = 'Save day';
    }
  }

  return { start };
}
