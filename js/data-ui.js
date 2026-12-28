// Settings section for spreadsheet export, backup and restore.
// The CSV and backup rules live in export.js and backup.js.
import * as store from './store.js';
import * as backup from './backup.js';
import { buildSalesCsv, listExportMonths } from './export.js';

let selectedMonth = '';

// ---------- small helpers ----------

// Save a file from a button. The browser puts it in Downloads (or the Files app).
function downloadFile(fileName, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function setCardStatus(el, message, kind = '') {
  if (!el) return;
  el.textContent = message || '';
  el.hidden = !message;
  el.classList.toggle('is-ok', kind === 'ok');
  el.classList.toggle('is-error', kind === 'error');
}

function shortDate(dateStr) {
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(store.parseDateStr(dateStr));
  } catch {
    return String(dateStr);
  }
}

function backupSummaryRows(summary) {
  let daysText = `${summary.days} ${summary.days === 1 ? 'day' : 'days'}`;
  if (summary.firstDate && summary.lastDate) {
    if (summary.firstDate === summary.lastDate) {
      daysText += ` (${store.formatDateLong(summary.firstDate)})`;
    } else {
      const y1 = summary.firstDate.slice(0, 4);
      const y2 = summary.lastDate.slice(0, 4);
      daysText += y1 === y2
        ? ` (${shortDate(summary.firstDate)} – ${shortDate(summary.lastDate)} ${y1})`
        : ` (${shortDate(summary.firstDate)} ${y1} – ${shortDate(summary.lastDate)} ${y2})`;
    }
  }
  return [
    ['Saved days', daysText],
    ['Items sold', `${summary.items} ${summary.items === 1 ? 'row' : 'rows'}`],
    ['Photos', String(summary.photos)],
    ['Price list', `${summary.priceItems} ${summary.priceItems === 1 ? 'item' : 'items'}`],
    ['Learned names', String(summary.aliases)],
  ];
}

function restoreListHtml(rows, esc) {
  return `<ul class="restore-list">${rows.map(([label, value]) => `<li><span>${esc(label)}</span><strong>${esc(value)}</strong></li>`).join('')}</ul>`;
}

// ---------- section markup ----------

export function dataSectionHtml(data, esc) {
  const todayMonth = store.todayStr().slice(0, 7);
  const months = listExportMonths(data.days, todayMonth);
  const chosen = months.some((m) => m.key === selectedMonth) ? selectedMonth : todayMonth;
  const monthOptions = months
    .map((m) => `<option value="${esc(m.key)}"${m.key === chosen ? ' selected' : ''}>${esc(m.label)}</option>`)
    .join('');
  return `
    <section class="data-section" aria-label="Backup and export">
      <h3 class="section-title">Backup and export</h3>
      <p class="data-warning"><strong>Your saved days live only in this browser on this phone.</strong> If you clear this site's data, the saved data is lost. A backup file is your safe copy. Keep it in Google Drive or send it to Rui.</p>

      <section class="card settings-card" aria-label="Save to spreadsheet">
        <h4 class="card-title">Save to spreadsheet</h4>
        <p class="settings-text">One row for each item on each day: date, item, qty, price, total. Open the file in Excel, Google Sheets, or WPS.</p>
        <div class="field">
          <label class="field-label" for="export-month">Month</label>
          <select id="export-month" class="input select">${monthOptions}</select>
        </div>
        <button type="button" class="btn btn-primary btn-big btn-block" id="export-csv">Save to spreadsheet</button>
        <p class="sheet-note" id="export-note"></p>
        <p class="settings-status" id="export-status" role="status" aria-live="polite" hidden></p>
      </section>

      <section class="card settings-card" aria-label="Back up everything">
        <h4 class="card-title">Back up everything</h4>
        <p class="settings-text">One file with all saved days, items, photos, the price list, and learned names. <strong>Your Google key is not in the file.</strong></p>
        <button type="button" class="btn btn-outline btn-big btn-block" id="backup-save">Back up everything</button>
        <p class="settings-status" id="backup-status" role="status" aria-live="polite" hidden></p>
      </section>

      <section class="card settings-card" aria-label="Restore from backup">
        <h4 class="card-title">Restore from backup</h4>
        <p class="settings-text">Pick a Tindahan backup file. You will see what is inside, and you must confirm before anything changes.</p>
        <button type="button" class="btn btn-outline btn-big btn-block" id="backup-restore">Restore from backup</button>
        <input type="file" id="restore-input" class="file-hidden" accept=".json,application/json" tabindex="-1" aria-hidden="true">
        <p class="settings-status" id="restore-status" role="status" aria-live="polite" hidden></p>
      </section>
    </section>`;
}

// ---------- restore sheets ----------

function openRestoreConfirm(parsed, fileName, ctx) {
  const { openModal, closeModal, enqueue, refresh, icon, esc } = ctx;
  const summary = backup.summarizeBackup(parsed);
  const madeDay = summary.exportedAt ? String(summary.exportedAt).slice(0, 10) : '';
  const made = /^\d{4}-\d{2}-\d{2}$/.test(madeDay) ? store.formatDateLong(madeDay) : '';
  let overlay = null;
  overlay = openModal(`
    <div class="sheet-head">
      <h2 class="sheet-title">Restore this backup?</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <p class="confirm-text">This <strong>replaces everything</strong> on this phone with the backup: saved days, price list, learned names, and photos.</p>
    ${restoreListHtml(backupSummaryRows(summary), esc)}
    ${fileName ? `<p class="file-name">${esc(fileName)}</p>` : ''}
    ${made ? `<p class="sheet-note">Backup made: ${esc(made)}.</p>` : ''}
    <p class="pick-note">Your Google key stays on this phone. It is not in the backup file.</p>
    <div class="sheet-actions">
      <button type="button" class="btn btn-danger btn-big btn-block" data-restore-confirm>Yes, restore</button>
      <button type="button" class="btn btn-ghost btn-big btn-block" data-close data-autofocus>Cancel</button>
    </div>`, (sheet) => {
    sheet.querySelector('[data-restore-confirm]').addEventListener('click', () => {
      closeModal(overlay);
      enqueue(async () => {
        await store.restoreAllData(parsed);
        await refresh();
        openRestoreDone(summary, ctx);
      });
    });
  });
}

function openRestoreDone(summary, ctx) {
  const { openModal, icon, esc } = ctx;
  openModal(`
    <div class="sheet-head">
      <h2 class="sheet-title">Backup restored</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <div class="restore-hero" aria-hidden="true">${icon('check')}</div>
    <p class="scan-lead">Everything from the backup is back.</p>
    ${restoreListHtml(backupSummaryRows(summary), esc)}
    <p class="sheet-note">Your Google key stayed on this phone. Check the Day screen to see your sales.</p>
    <div class="sheet-actions">
      <button type="button" class="btn btn-primary btn-big btn-block" data-close data-autofocus>Done</button>
    </div>`);
}

// ---------- wiring ----------

export function bindDataSection(root, ctx) {
  const { days, showToast } = ctx;

  // Save to spreadsheet
  const monthSel = root.querySelector('#export-month');
  const exportBtn = root.querySelector('#export-csv');
  const exportNote = root.querySelector('#export-note');
  const exportStatus = root.querySelector('#export-status');

  function updateExportInfo() {
    if (!monthSel || !exportBtn) return;
    const out = buildSalesCsv({ days, month: monthSel.value });
    exportBtn.disabled = out.rows === 0;
    if (exportNote) {
      const parts = [];
      if (out.rows) parts.push(`${out.days} ${out.days === 1 ? 'day' : 'days'} · ${out.rows} ${out.rows === 1 ? 'row' : 'rows'}.`);
      else parts.push('No saved sales in this month yet.');
      if (days.some((d) => d.sample)) parts.push('Sample days are not in the file.');
      exportNote.textContent = parts.join(' ');
    }
  }

  if (monthSel && exportBtn) {
    monthSel.addEventListener('change', () => {
      selectedMonth = monthSel.value;
      setCardStatus(exportStatus, '');
      updateExportInfo();
    });
    updateExportInfo();
    exportBtn.addEventListener('click', () => {
      const out = buildSalesCsv({ days, month: monthSel.value });
      if (!out.rows) return;
      try {
        downloadFile(out.fileName, out.csv, 'text/csv;charset=utf-8');
        setCardStatus(exportStatus, `Saved: ${out.fileName}. Look in your phone's Downloads folder (or the Files app).`, 'ok');
        showToast('Spreadsheet saved.');
      } catch {
        setCardStatus(exportStatus, 'The file could not be saved. Try again.', 'error');
      }
    });
  }

  // Back up everything
  const backupBtn = root.querySelector('#backup-save');
  const backupStatus = root.querySelector('#backup-status');
  if (backupBtn) {
    backupBtn.addEventListener('click', () => {
      backupBtn.disabled = true;
      setCardStatus(backupStatus, '');
      Promise.resolve()
        .then(() => store.exportAllData())
        .then((all) => {
          const now = new Date();
          const fileName = backup.backupFileName(now);
          downloadFile(fileName, JSON.stringify(backup.buildBackup(all, now)), 'application/json');
          setCardStatus(backupStatus, `Saved: ${fileName}. Look in your phone's Downloads folder (or the Files app). Keep it safe.`, 'ok');
          showToast('Backup saved.');
        })
        .catch(() => setCardStatus(backupStatus, 'The backup could not be saved. Try again.', 'error'))
        .finally(() => { backupBtn.disabled = false; });
    });
  }

  // Restore from backup
  const restoreBtn = root.querySelector('#backup-restore');
  const restoreInput = root.querySelector('#restore-input');
  const restoreStatus = root.querySelector('#restore-status');
  if (restoreBtn && restoreInput) {
    restoreBtn.addEventListener('click', () => restoreInput.click());
    restoreInput.addEventListener('change', () => {
      const file = restoreInput.files && restoreInput.files[0];
      restoreInput.value = '';
      if (!file) return;
      setCardStatus(restoreStatus, 'Reading the backup file…');
      Promise.resolve()
        .then(() => file.text())
        .then((text) => {
          const parsed = backup.parseBackup(text);
          setCardStatus(restoreStatus, '');
          openRestoreConfirm(parsed, file.name, ctx);
        })
        .catch((err) => setCardStatus(restoreStatus, err?.message || 'Could not read this file. Pick the file saved by Back up everything.', 'error'));
    });
  }
}
