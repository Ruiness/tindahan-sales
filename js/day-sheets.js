// Sheets for the Day and Price list screens: add item, edit line, price item.
// The screens and modals come from app.js through the ctx object.
import * as store from './store.js';
import { cloneDay, restoreDeletedLine } from './undo.js';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function createDaySheets(ctx) {
  const {
    getDate, getDay, getPrices,
    openModal, closeModal, openConfirm, showToast, showUndoToast, showFormError, showCelebration, enqueue, refresh, icon,
  } = ctx;
  const esc = escapeHtml;
  const money = store.money;

  function sampleChip() {
    return '<span class="chip chip-sample">Sample</span>';
  }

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
        const matches = getPrices().filter((p) => p.name.toLowerCase().includes(ql));
        const exact = q !== '' && getPrices().some((p) => p.name.trim().toLowerCase() === ql);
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
        const inDay = (getDay().items || []).some((i) => i.name.trim().toLowerCase() === p.name.trim().toLowerCase());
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
        const p = getPrices().find((x) => x.id === picked);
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
        const date = getDate();
        const firstOnDay = !(getDay().items || []).length;

        closeModal(overlay);
        enqueue(async () => {
          if (mode === 'new') {
            let item = null;
            if (saveToPrices) item = await store.savePriceItem({ name, price });
            await store.addLineToDay(date, {
              name, price, count, priceItemId: item ? item.id : null, sample: false,
            });
          } else {
            let lineSample = sample;
            if (saveToPrices && price !== originalPrice) {
              const updated = await store.savePriceItem({ id: priceItemId, name, price });
              lineSample = updated.sample;
            }
            await store.addLineToDay(date, { name, price, count, priceItemId, sample: lineSample });
          }
          await refresh();
          if (firstOnDay) {
            showCelebration({ title: 'First item saved!', sub: `${name} · ${money(store.dayTotal(getDay()))}` });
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
    const priceMatch = getPrices().find((p) => (line.priceItemId && p.id === line.priceItemId))
      || getPrices().find((p) => p.name.trim().toLowerCase() === key);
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
        const date = getDate();
        closeModal(overlay);
        enqueue(async () => {
          await store.updateLine(date, line.id, { name, price, count, updatePriceList });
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
            const date = getDate();
            const before = cloneDay(getDay());
            closeModal();
            await enqueue(async () => {
              await store.deleteLine(date, line.id);
              await refresh();
            });
            showUndoToast(async () => {
              const record = restoreDeletedLine(before, line.id);
              if (!record) return;
              await enqueue(async () => {
                await store.restoreDay(record);
                await refresh();
              });
              showToast('Put back.');
            });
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

  return { openAddSheet, openEditLineSheet, openPriceSheet };
}
