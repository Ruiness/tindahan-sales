// First-run guide, Help card in Settings, and the "Send today's total" button on the Day screen.
// The guide steps, help answers and share text live in help.js.
import * as store from './store.js';
import { GUIDE_STEPS, GUIDE_SEEN_KEY, HELP_ITEMS, guideCounterText, todayShareText } from './help.js';

// Copy text on older phones where navigator.clipboard is not there.
async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* try the older way */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    area.remove();
    return !!ok;
  } catch {
    return false;
  }
}

export function createHelpUi(ctx) {
  const { openModal, closeModal, openSettings, showToast, icon, esc } = ctx;

  // Remember that the guide was seen, so it does not show again on this phone.
  function markSeen() {
    Promise.resolve()
      .then(() => store.setSetting(GUIDE_SEEN_KEY, true))
      .catch(() => {});
  }

  // ---------- first-run guide (3 cards, one per screen) ----------

  function openGuide() {
    let step = 0;
    let overlay = null;
    const total = GUIDE_STEPS.length;

    function finish() {
      markSeen();
      const node = overlay;
      overlay = null;
      if (node) closeModal(node);
    }

    function openSettingsFromGuide() {
      markSeen();
      const node = overlay;
      overlay = null;
      if (node) closeModal(node);
      openSettings();
    }

    openModal('<div class="guide-body" id="guide-body"></div>', (sheet, ov) => {
      overlay = ov;
      const body = sheet.querySelector('#guide-body');
      sheet.setAttribute('aria-labelledby', 'guide-title');

      function paint() {
        const s = GUIDE_STEPS[step];
        const last = step === total - 1;
        const dots = GUIDE_STEPS
          .map((_, i) => `<span class="guide-dot${i === step ? ' is-on' : ''}${i < step ? ' is-done' : ''}"></span>`)
          .join('');
        body.innerHTML = `
          <div class="guide-top">
            <span class="guide-step">${esc(guideCounterText(step, total))}</span>
            <span class="guide-dots" aria-hidden="true">${dots}</span>
          </div>
          <div class="guide-hero" aria-hidden="true">${icon(s.icon)}</div>
          <h2 class="guide-title" id="guide-title">${esc(s.title)}</h2>
          <p class="guide-text">${esc(s.text)}</p>
          <div class="sheet-actions">
            ${step === 0 ? '<button type="button" class="btn btn-outline btn-big btn-block" data-guide-action="settings">Open Settings</button>' : ''}
            <button type="button" class="btn btn-primary btn-big btn-block" data-guide-action="next">${last ? 'Done' : 'Next'}</button>
            <button type="button" class="btn btn-ghost btn-big btn-block" data-guide-action="skip">Skip</button>
          </div>`;

        body.querySelector('[data-guide-action="next"]').addEventListener('click', () => {
          if (last) {
            finish();
            return;
          }
          step += 1;
          paint();
          const next = body.querySelector('[data-guide-action="next"]');
          if (next) {
            try { next.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
          }
        });
        body.querySelector('[data-guide-action="skip"]').addEventListener('click', finish);
        const settingsBtn = body.querySelector('[data-guide-action="settings"]');
        if (settingsBtn) settingsBtn.addEventListener('click', openSettingsFromGuide);
      }

      paint();
    }, { onRequestClose: finish });
  }

  // ---------- Help card (Settings) ----------

  function helpActionsHtml(item) {
    if (item.action === 'backup') {
      return `<div class="help-actions">
          <button type="button" class="btn btn-outline btn-sm" data-help-action="backup">Back up now</button>
          <button type="button" class="btn btn-outline btn-sm" data-help-action="restore">Restore a backup</button>
        </div>`;
    }
    if (item.action === 'spreadsheet') {
      return `<div class="help-actions">
          <button type="button" class="btn btn-outline btn-sm" data-help-action="spreadsheet">Save a spreadsheet</button>
        </div>`;
    }
    return '';
  }

  function helpSectionHtml() {
    const items = HELP_ITEMS.map((it) => `<li class="help-item">
        <span class="help-q">${esc(it.q)}</span>
        <span class="help-a">${esc(it.a)}</span>
        ${helpActionsHtml(it)}
      </li>`).join('');
    return `
    <section class="card settings-card help-card" id="help-card" aria-label="Help">
      <div class="help-head">
        <h3 class="card-title">Help</h3>
        <button type="button" class="btn btn-outline btn-sm help-guide-btn" data-help-action="guide" aria-label="Show the 3-step guide again">Show this again</button>
      </div>
      <p class="sheet-note">Short answers for the phone. The guide has 3 short steps for a new phone.</p>
      <ul class="help-list">${items}</ul>
    </section>`;
  }

  // The Help card links to the real buttons above it, so the answer uses the same code.
  function bindHelp(root) {
    const card = root.querySelector('#help-card');
    if (!card) return;
    card.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-help-action]');
      if (!btn) return;
      const act = btn.dataset.helpAction;
      if (act === 'guide') {
        openGuide();
        return;
      }
      const target = root.querySelector(
        act === 'backup' ? '#backup-save' : act === 'restore' ? '#backup-restore' : '#export-csv',
      );
      if (!target) return;
      const targetCard = target.closest('.settings-card');
      if (targetCard) targetCard.scrollIntoView({ block: 'center' });
      if (target.disabled) {
        showToast(act === 'spreadsheet' ? 'No saved sales in this month yet. Pick another month.' : 'This is not ready yet.');
        return;
      }
      target.click();
    });
  }

  // ---------- "Send today's total" (Day screen) ----------

  function shareRowHtml(isToday, hasItems) {
    if (!hasItems) return '';
    return `<div class="day-share-row">
      <button type="button" class="share-day-btn" data-action="share-day">${icon('share')}<span>${isToday ? "Send today's total" : "Send this day's total"}</span></button>
    </div>`;
  }

  async function shareDay() {
    const day = ctx.getDay() || { items: [] };
    const text = todayShareText({
      date: ctx.getDate(),
      total: store.dayTotal(day),
      qty: store.dayQty(day),
      today: ctx.today(),
    });

    // Phones with a share sheet: hand the ready message to it.
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Share failed: copy the text instead.
      }
    }

    const copied = await copyText(text);
    if (copied) showToast('Copied. Paste it in a message.');
    else showToast('Could not copy. Try again.');
  }

  return { openGuide, helpSectionHtml, bindHelp, shareRowHtml, shareDay };
}
