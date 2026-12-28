# Tindahan Sales

A simple sales log for a small sari-sari store. It is a small web app for a phone. You can add it to the Android home screen. It works without internet after the first open. All data stays on the phone.

This is **step 2**: the app core plus the online AI photo reader. You take a photo of the day's notebook page. An online AI (Google Gemini) reads the items, counts and prices. You answer a few short questions, check the list, and tap **Save day**. Nothing is saved until you tap **Save day**.

Settings also saves one month of sales to a spreadsheet (CSV) and backs up all data on the phone to one JSON file, with a restore.

On a new phone, a short 3-step guide shows how to start. Settings also has a short Help card, and the Day screen has a quiet **Send today's total** button. The Dashboard has a read-only **This month so far** report card. A delete can be undone for a few seconds.

## Open the app

The app is static files. It has no build step and no server.

**On this computer** (for a quick look):

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> in Chrome. To try the phone size, open the browser developer tools and set the width to 375 px.

**On the phone (Android, Chrome):**

1. Open the web address where the app is hosted (Rui deploys it).
2. Tap the menu (three dots) and tap **Add to Home screen** or **Install app**.
3. Open **Tindahan** from the home screen. Use it like a normal app.

### Install on Mom's phone

Do this once on her phone, while it is online.

1. Open the Vercel link in **Chrome** (not inside Messenger or the Files app).
2. Tap the menu (three dots) and tap **Add to Home screen**, then **Install** (or **Add**).
3. Open **Tindahan** from the home screen once while online. The app saves its files for offline use.
4. Check the orange shop icon on the home screen. The app opens full screen, without the browser bar.

After that it opens without internet. Only **Scan photo** needs internet.

The first open needs internet to save the app files. After that the app opens offline. The photo reader itself needs internet and a saved API key.

> Note: the service worker and the install button need HTTPS or `localhost`. A plain `file://` page does not install and does not save data.

## Use the app

There are three tabs at the bottom: **Day**, **Prices** and **Dashboard**. A small gear at the top right opens **Settings**.

### First time on a new phone

The first time the app opens with no saved data and no key, a short guide shows. It has 3 cards, one per screen:

1. **Add your Google key**: one sentence on where to get it, and a big **Open Settings** button.
2. **Scan the notebook page**: tap **Scan photo** on the Day screen.
3. **Answer and save the day**: answer the questions, check the list, tap **Save day**.

Each card has **Next** and **Skip**. **Done** on the last card closes it. The guide is saved as seen on this phone, so it does not show again. Sample days and sample prices do not count as saved data. To see the guide again, open **Settings → Help** and tap **Show this again**.

### Day

This is the daily sales list.

- The date is at the top. Use the arrows or tap the date to open another day. Use **Back to today** to return.
- The **Total sales** for the day is in the big card at the top.
- **Send today's total**: a small quiet button under the total card (only when the day has items). It opens the phone's share sheet with a ready message like `Tindahan sales for Dec 28: ₱1,284.50, 23 items`. If the phone has no share sheet, the app copies the text and says it was copied. On another day the button says **Send this day's total**, and the message has that date.
- **Scan photo**: read a photo of the notebook page (see below).
- **Add item**: pick an item from your price list and set how many were sold. Or type a new name to add a new item. The price is saved in the price list for later days.
- On each item: **−** and **+** change how many were sold. **Edit** changes the name, price or count, or deletes the item from that day.
- **Undo a delete**: when you delete an item from a day, a small **Deleted. Undo** toast shows at the bottom for about 6 seconds. Tap **Undo** to put the item back exactly as it was (same count, same total, same photo if the day had one). If the item was the last one on that day, the day is removed and **Undo** puts the whole day back. There is one undo at a time. If the toast goes away, the delete stays.
- Every change is saved at once on the phone. A day with items is a saved day. A day with no items is not saved.

### Scan photo (the AI reader)

Tap **Scan photo** on the Day screen for the day you want.

1. **Pick a photo**: **Take photo** (camera) or **Choose from gallery**.
2. The photo is shrunk on the phone and sent to Google Gemini with your key. A short **Reading the photo…** sheet is shown. If Google is busy, the app waits and tries again by itself (2 more tries). You can stop the read at any time.
3. **Answer the questions**, one at a time, with big **Yes** / **Change** buttons. **Change** opens the small form or the list of close matches.
   - **Date**: the date at the top of the page is read. If it is missing or unclear, the day you picked is kept and you are asked once. If the page shows a different date, you are asked once.
   - **Same item twice** on the page adds into one row.
   - **Known item, same saved price**: no question.
   - **Known item, new price**: “Price of Skyflakes changed? ₱8.00 → ₱10.00”. **Yes** saves the new price; **Change** lets you type the right one.
   - **Unsure name**: the guess and up to 3 close items from your price list are shown, with the saved price as a hint. Your answer is saved as an alias, so the same writing is not asked again.
   - **Two prices for one name** (for example Tide at 10 and 20) or a saved item that only makes sense with a size: you are asked once and the clear names (Tide Bar, Tide Powder) are saved to the price list.
   - **New item**: you type the name, then the price if the photo has none. It is saved to the price list.
   - **Missing count**: the count is asked. **Not on the page** drops that line.
4. **Check the list**: the photo, the date, each line (price × count = amount) and the total. Tap **Edit** to change a line or remove it. If the day already has items, the same items are added together.
5. **Save day** saves the day, the photo, the confirmed lines, the learned names and the price list changes. **Cancel** discards the scan.

The photo (as the shrunk JPEG) and the confirmed lines are saved together on the phone. That is the start of the offline training set.

### Settings (key, export and backup)

The gear at the top right opens Settings. It is not part of the daily flow.

#### Photo reader key

- The app is a static web app. **The browser calls Google directly with your own API key.** There is no Tindahan server. Your key and the photo go from this phone to Google, and nowhere else.
- **Google Gemini API key**: a secure field (dots). Tap **Show** / **Hide** to see it.
- **Save key** saves the key on this phone (IndexedDB). It is never hard-coded in the app files, never committed, and never logged.
- **Test key** checks the key with a free read-only call to the model. It uses the typed key, or the saved key if the field is empty.
- **Remove key** deletes the key after a confirm. The saved days stay.
- **Open Google AI Studio** opens <https://aistudio.google.com/apikey> to make a free key.
- Model used: `gemini-3.8-flash` (image input and JSON output on the free tier). The request sets `thinkingLevel: "low"` (the default is `medium`) for a faster answer, and asks for the fixed JSON shape `{ date, lines: [ { name_raw, count, price, confidence } ] }`. The answer is checked carefully before use.
- With no saved key, **Scan photo** shows a friendly **Add your key in Settings** sheet with an **Open Settings** button. No error.

#### Save to spreadsheet

The **Backup and export** section in Settings has a **Save to spreadsheet** card.

- Pick a **Month**. The current month is picked by default; other months with saved days are listed too.
- Tap **Save to spreadsheet**. The app saves a CSV file named like `tindahan-sales-2026-12.csv`, with one row for each item on each saved day.
- A green note shows the file name and says to look in the phone's **Downloads** folder (or the Files app). The browser chooses the folder.
- Columns: **Date**, **Item**, **Qty**, **Price (₱)**, **Total (₱)**, **Note**. Dates are `YYYY-MM-DD`. Prices and totals are plain numbers, so Excel, Google Sheets and WPS can add them up. The headers keep the peso sign.
- The file starts with a UTF-8 BOM (`EF BB BF`) and uses Windows (CRLF) line endings, so Excel shows ₱ correctly.
- Sample days are not in the file. A month with no real saved days disables the button and says so.
- Item names with a comma, a quote or a line break are quoted. Text that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet does not run it as a formula.
- A line that has no count (a missing count, or a line flagged `noCount: true`) gets its own row with blank **Qty** and **Total**, and `No count` in the **Note** column. A normal save always has a count because the scan asks for it, so this only shows for imported or hand-edited data.

#### Back up everything

- **Back up everything** saves one file named like `tindahan-backup-2026-12-28.json`. It holds every store from the phone: all days (sample days too), the price list, learned names, photos and settings.
- **The Google key is not in the file.** The backup note says so. Keep the backup file safe and do not share it with your key.
- A green note shows the file name and where it went (Downloads, or the Files app).
- Your saved days live only in this browser on this phone. If you clear this site's data, or uninstall the app, the saved days and photos are lost. The backup file is the safe copy. Keep it in Google Drive or send it to Rui. Settings shows this warning in plain words.

#### Restore from backup

- Tap **Restore from backup** and pick a `tindahan-backup-*.json` file.
- The app checks the file first. A wrong or damaged file shows a plain message and changes nothing.
- If the file is good, a sheet titled **Restore this backup?** shows what is inside (saved days with the date range, items sold, photos, price list items, learned names), the file name and the backup date. It also says that the backup **replaces everything** on this phone and that the Google key stays on this phone.
- **Yes, restore** replaces the five stores in one IndexedDB step, so a failure changes nothing. The Google key saved on this phone is put back and is never overwritten. **Cancel** closes the sheet and changes nothing.
- After the restore, a **Backup restored** sheet shows the same summary. Tap **Done** to close it.
- A backup from a newer app version is refused with a message to update the app first.

#### Help card

The **Help** card at the bottom of Settings has short answers (2 lines each) for the common questions: the photo is blurry, Google says it is busy, the count is wrong, a price changed, what if the app data is cleared, and how to send the spreadsheet to Rui.

- **Show this again** opens the 3-step guide again.
- The answers about cleared data and sending the spreadsheet have buttons that use the same **Back up everything**, **Restore from backup** and **Save to spreadsheet** buttons above.

### Prices

The price list. Each item has one saved price that is used again on later days.

- **Add item** adds a new item and price.
- **Edit** changes the name or price, or deletes the item from the price list.
- Old saved days keep their own prices. A price change only affects new entries.

### Dashboard

- **Today's total sales** is at the top.
- Choose **Today**, **This month** or **All time** to see:
  - **Best sellers**: the top 5 items by how many were sold.
  - **Total per item**: sales for each item, highest amount first.
- **This month so far**: a read-only card for the current month. It shows the total sales and how many items were sold, the best day (date and amount), the average per open day (a day with at least one sale), and the top 5 items by amount with how many were sold, the amount and a short bar. On a month with no saved days it shows the empty state.
- **History of saved days**: tap a day to open it on the Day screen.

### Look and feel

The app has one warm, friendly look on every screen and sheet.

- **Colours**: warm cream background, deep orange for the main buttons and the total card, white cards with soft shadows, dark brown text. Text contrast is strong, so it is easy to read in a dim shop at closing time. The font is the phone's own font, so nothing is loaded from another site.
- **Numbers first**: the day total is the biggest number on the screen. The same orange total card is used on the Day screen and the Dashboard.
- **One main action per screen**: on Day, **Scan photo** is the big orange card with the camera icon. **Add item** is the white card below it.
- **Cards**: items, prices, best sellers and saved days are rounded cards with clear names and bold amounts. Saved days in History get a small calendar badge (month and day).
- **Tabs**: the bottom tab bar floats in a rounded white bar. The active tab is filled orange with white text and icon, so it is clear where you are. The tab bar is hidden in Settings.
- **Buttons**: every button is at least 44 px tall and most are 48 to 66 px. On each item, **−** and **+** are 48 px round buttons; **+** has a soft orange tint because it adds. Empty lists show a friendly icon badge and a short hint.
- **Sheets**: sheets slide up from the bottom on the phone and sit in the middle on a wide screen. **Yes** / **Change** answers are big side-by-side buttons.
- **Reading the photo**: the waiting sheet shows a camera in a turning orange ring and a moving progress bar. When Google is busy, the note says it is trying again.
- **Small celebration**: a white card with a green check and a few dots pops up for about 2 seconds when a day is saved (after **Save day** in the scan review, or when the first item is added to an empty day). It never blocks taps.
- **Motion**: all motion is short and subtle. If **Reduce motion** is on in the phone settings, animations are turned off, the dots are hidden, and the check card just fades.

### Sample data

On the first open, the app loads example items and three example days. They have a blue **Sample** label and a blue notice at the top.

To remove all sample data, tap **Clear sample data** on the notice. Your own items and days stay. The sample data does not come back.

### Offline

After the first open, the app works without internet. Saved days, the price list, the Dashboard, History, **Add item**, **Edit**, **Send this day's total**, backups and spreadsheets all work on the phone. Only **Scan photo** needs internet (Google Gemini).

- With no connection, **Scan photo** shows a plain sheet: "No internet. Connect to Wi-Fi or data to read the photo." Your saved days still work. **Try again** checks the connection again, and **Close** goes back to the Day screen.
- If a photo was picked and the connection drops, the app retries twice as before ("Google is busy. Trying again…"). If it still fails, the same **No internet** sheet shows, and **the photo is kept**.
- **Try again** reads the kept photo again without picking it. **Choose another photo** drops the kept photo and opens the picker. If you close the sheet, the next **Scan photo** tap (while online) reads the kept photo.

### Where is my data?

All data is in the browser's IndexedDB on this phone: days, price list, the API key, learned names (aliases) and scanned photos. The only thing sent to another company is the shrunk photo and your key, sent to Google when you scan. **If you clear this site's data in the browser, or uninstall the app, the saved days and photos are lost.** The backup file from **Settings → Back up everything** is the safe copy. The backup file does not include the Google key.

## Before you deploy

Use this list before each deploy that Rui does.

1. Push `main` to GitHub.
2. Redeploy on Vercel from `main`.
3. Open the live link on the phone in Chrome. On a new phone, install it on the home screen and open it once while online so the cache fills.
4. Check the guide: it shows 3 cards on a new phone, and does not show on a phone that already has data. **Settings → Help → Show this again** opens it again.
5. Run one scan with the real Google key: photo, questions, **Save day**.
6. Tap **Back up everything** once and keep the file safe.
7. Tap **Save to spreadsheet** once and open the file.
8. Tap **Send today's total** once and check the share sheet or the "Copied" note.
9. Turn on airplane mode and open the app again: Day, Prices and Dashboard must work, adding an item must work, and **Scan photo** must show the **No internet** message.

## Tests

The parsing, matching and question logic and the Gemini request/response handling are plain JavaScript. They are tested in Node with fake AI answers and a fake `fetch`. No network, no key needed:

```bash
npm test
# or
node --test tests/*.test.mjs
```

- `tests/scan.test.mjs`: reading the model answer, dates, names, matching, each rule (same price, price change, unsure name with guess and price hint, alias reuse, size question for two prices, new item name and price, same item on two lines, missing count), review edits, and the Dec 28 2026 page from `test-cases.md`.
- `tests/gemini.test.mjs`: the request shape (inline image, JSON schema), the key only in the `x-goog-api-key` header (never in the URL or body), thinking parts skipped, the retry on busy (5xx) or dropped connections, and the friendly errors for a bad key, quota, server and network problems.
- `tests/export.test.mjs`: the CSV rows (date order, month filter, sample days left out, rounding, quoting, formula guard, no-count rows, BOM and CRLF), the file name and the month list.
- `tests/backup.test.mjs`: the backup file contents, the round trip (build → JSON → parse keeps every record the same), the Google key left out and stripped, the summary counts, and the plain errors for bad, damaged or newer files.
- `tests/help.test.mjs`: the 3 guide steps (plain words), when the guide shows (new phone only), the 6 Help answers (short, with the backup and spreadsheet links), and the share message text.
- `tests/install.test.mjs`: the offline message and offline check, the manifest (name, short name, start, standalone, colours, 192 and 512 icons plus maskable), the apple-touch-icon, the safe-area rules, and that the service worker cache lists every app file (cache version v10).
- `tests/month-report.test.mjs`: the month report maths (total, item count, open days, best day with ties, average per open day, top 5 order with ties, bar percent), the empty month, and the card text.
- `tests/undo.test.mjs`: the undo snapshot is a deep copy, a deleted line restores the day exactly (same ids, photo and timestamps), the last line restores the whole day, the 6 second limit, and bad day records are refused.

The screens and sheets (Day, Prices, Dashboard, Settings, Add item, Edit item, New item, confirm, no-key, picker, reading, questions, review, and the day-saved celebration) were also checked in a real browser (Chromium) at 320 px, 375 px and 1280 px, with the Gemini call mocked. The mocked scan flow was run from photo pick to **Save day**: busy retry, questions, review, save and the check card. Reduced motion was checked too. Screenshots are in `qa/design-*.png` (not part of this repository).

The Settings backup and export screens (spreadsheet card, backup card, restore card, empty month, bad file, **Restore this backup?** and **Backup restored**) were checked in real Chromium at 320 px and 375 px, with no sideways scroll and all buttons at least 44 px tall. Real downloads were made from the buttons: the CSV was read back (BOM, CRLF, columns, rows), and the backup file had no key. A restore was run from the downloaded backup file: the confirm sheet, **Cancel** (nothing changed), then **Yes, restore** (days, photo, learned name and price list came back; a day added after the backup and an extra price were gone; the saved key stayed). Screenshots are in `qa/export-*.png` (not part of this repository).

The first-run guide (all 3 cards, **Next**, **Skip**, **Done**, **Open Settings**), the Help card (each answer in 2 lines) and **Send today's total** were checked in real Chromium at 320 px and 375 px. The share sheet path was checked with a stub for `navigator.share` (the ready message is passed as `text`); the copy fallback was checked with no share sheet (text copied, toast shown), and a cancelled share leaves the screen quiet. A mocked scan ran again from photo pick to **Save day** (busy retry, price change question, new item names, missing count, review, save), then the shared text used the real day total. Screenshots are in `qa/help-*.png` (not part of this repository).

The offline and standalone checks were run in real Chromium at 375 px with the service worker active (cache `tindahan-sales-v10`, 30 files). After one online load, the network was turned off and the page reloaded: the app opened from the cache, Day, Prices, Dashboard and History showed saved data, and adding an item, **+** and **Edit** worked offline. **Scan photo** offline showed the **No internet** sheet. A scan started online with the connection cut mid-request retried twice, then kept the photo; **Try again** while still offline showed the same sheet with no request, and **Try again** online read the kept photo (review and **Save day** worked). This Chromium cannot emulate phone safe-area insets, so the safe-area layout was checked by serving the same CSS with the `env()` values of a notched phone (portrait 47 px top, 34 px bottom; landscape 44 px sides, 21 px bottom): the header, main area, floating tab bar and toast stayed inside the safe area with no sideways scroll. Screenshots are in `qa/offline-*.png` and `qa/install-*.png` (not part of this repository).

The Dashboard **This month so far** card was checked in real Chromium at 320 px and 375 px with the sample data (3 days in December 2026: ₱527.00, 12 items, 53 sold, best day ₱226.00, average ₱175.67, top 5 with bars) and with an empty December (sample data cleared, and only a November day on the phone): the card showed the existing empty state, with no canvas, no sideways scroll and no console errors. Screenshots are in `qa/report-*.png` (not part of this repository).

The undo toast was checked in real Chromium at 375 px: deleting Skyflakes (3 sold, ₱24) from today showed **Deleted. Undo**; **Undo** put it back with the same count and total (₱102 to ₱126) and said **Put back.**. Deleting the only line of a day with a photo removed the whole day and showed the empty state; **Undo** put the day back with the same line id, the same photo and the same timestamps. After 6 seconds the toast closed and the deleted line stayed gone. No console errors. Screenshots are in `qa/undo-*.png` (not part of this repository).

## Files

```
index.html              Page shell, header gear, bottom tab bar
css/styles.css          All styles (mobile-first)
css/data.css            Styles for the backup and export cards and the restore sheets
css/help.css            Styles for the first-run guide, the Help card and the quiet share button
css/report.css          Styles for the Dashboard "This month so far" card
css/undo.css            Styles for the Deleted. Undo toast
css/install.css         Phone safe-area rules for standalone mode (notch, home bar)
js/app.js               Screens and buttons (Day, Prices, Dashboard, Settings)
js/scan-ui.js           Scan photo sheets: picker, reading, questions, review, save
js/scan.js              Pure logic: parsing the AI answer, matching, questions, review
js/gemini.js            Gemini REST call, prompt, JSON schema, errors, key test
js/photo.js             Shrinks the photo on a canvas and makes a JPEG
js/ai-reader.js         Facade: readPagePhoto(file) -> photo + answer text
js/store.js             Rules for days, prices, settings, aliases, photos, totals, sample data, backup read/replace
js/db.js                Small IndexedDB wrapper (stores: days, priceItems, meta, aliases, photos; one-step replace)
js/export.js            Monthly sales CSV export (and the training-data builder, version 2)
js/backup.js            Backup file build/check/summary and file name (pure, no DOM)
js/data-ui.js           Settings cards and sheets for spreadsheet export, backup and restore
js/day-sheets.js        Add item, edit line and price list sheets (built for app.js)
js/help.js              Guide steps, Help answers, share text, and when the guide shows (pure)
js/help-ui.js           Guide sheet, Help card and the share button wiring
js/month-report.js      Month report maths and card HTML for the Dashboard (pure)
js/undo.js              Undo snapshot and restore rules for a delete (pure)
js/offline.js           Offline message and offline check for the photo reader (pure)
sw.js                   Service worker (offline cache of the app files, cache v10)
manifest.webmanifest    PWA manifest (name, icons, colors)
icons/                  App icons (made with tools/make-icons.py)
tools/make-icons.py     Draws the icons with plain Python
tests/                  Node tests for scan logic, Gemini calls, CSV export, backup, help, install, offline, the month report and undo
```

### Saved data shape

- Price item: `{ id, name, price, sample, createdAt }` in the `priceItems` store.
- Day: `{ date: "YYYY-MM-DD", items: [{ id, name, price, count, priceItemId, sample }], sample, confirmed, source, photoId, createdAt, updatedAt }` in the `days` store.
  - `source`: `"manual"`, `"sample"` or `"scan"`.
  - `photoId`: the photo saved for this day, or `null`.
  - `confirmed` is `true` when the day has only user-entered or user-confirmed items.
- Alias (learned name): `{ key, raw, name, priceItemId, createdAt }` in the `aliases` store. `key` is the normalized text as written on the page (for example `m pula`).
- Photo: `{ id, date, dataUrl, mimeType, width, height, createdAt }` in the `photos` store. `dataUrl` is a shrunk JPEG (longest edge 1800 px).
- Meta: `{ key: "geminiKey", value: "<your key>" }`, `{ key: "seeded", value: true }` and `{ key: "guideSeen", value: true }` in the `meta` store.

The saved data shapes above are unchanged by the export, backup and help work. The only new record is the `guideSeen` meta flag. The month report card, the undo toast and the offline work add no stored data at all.

Backup file (one JSON file from **Back up everything**):

```json
{
  "app": "tindahan-sales",
  "kind": "backup",
  "version": 1,
  "exportedAt": "2026-12-28T17:30:33.547Z",
  "note": "Your Google Gemini key is not in this file.",
  "data": { "days": [], "priceItems": [], "aliases": [], "photos": [], "meta": [] }
}
```

- `data.meta` never has the `geminiKey` record. `parseBackup()` also removes a `geminiKey` from a hand-made file.
- On restore, the five stores are replaced in one transaction. The phone's saved `geminiKey` record is put back afterwards.
- The CSV from **Save to spreadsheet** has the header `Date,Item,Qty,Price (₱),Total (₱),Note` and one row per item line. The file starts with a UTF-8 BOM (`EF BB BF`) and uses CRLF line endings.

`buildTrainingData()` in `js/export.js` returns version 2: confirmed non-sample days (with `source` and `photoId`), the user price list, aliases and the photos used by those days (with `dataUrl`). A download button can call it later.

### Cache version

Change `CACHE_VERSION` in `sw.js` when you change app files, so phones get the new version. The current cache is `tindahan-sales-v10`.

## Rebuild the icons

```bash
python3 tools/make-icons.py icons
```
