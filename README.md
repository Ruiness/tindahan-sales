# Tindahan Sales

A simple sales log for a small sari-sari store. It is a small web app for a phone. You can add it to the Android home screen. It works without internet after the first open. All data stays on the phone.

This is **step 2**: the app core plus the online AI photo reader. You take a photo of the day's notebook page. An online AI (Google Gemini) reads the items, counts and prices. You answer a few short questions, check the list, and tap **Save day**. Nothing is saved until you tap **Save day**.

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

The first open needs internet to save the app files. After that the app opens offline. The photo reader itself needs internet and a saved API key.

> Note: the service worker and the install button need HTTPS or `localhost`. A plain `file://` page does not install and does not save data.

## Use the app

There are three tabs at the bottom: **Day**, **Prices** and **Dashboard**. A small gear at the top right opens **Settings**.

### Day

This is the daily sales list.

- The date is at the top. Use the arrows or tap the date to open another day. Use **Back to today** to return.
- The **Total sales** for the day is in the big card at the top.
- **Scan photo**: read a photo of the notebook page (see below).
- **Add item**: pick an item from your price list and set how many were sold. Or type a new name to add a new item. The price is saved in the price list for later days.
- On each item: **−** and **+** change how many were sold. **Edit** changes the name, price or count, or deletes the item from that day.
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

### Settings (the API key)

The gear at the top right opens Settings. It is not part of the daily flow.

- The app is a static web app. **The browser calls Google directly with your own API key.** There is no Tindahan server. Your key and the photo go from this phone to Google, and nowhere else.
- **Google Gemini API key**: a secure field (dots). Tap **Show** / **Hide** to see it.
- **Save key** saves the key on this phone (IndexedDB). It is never hard-coded in the app files, never committed, and never logged.
- **Test key** checks the key with a free read-only call to the model. It uses the typed key, or the saved key if the field is empty.
- **Remove key** deletes the key after a confirm. The saved days stay.
- **Open Google AI Studio** opens <https://aistudio.google.com/apikey> to make a free key.
- Model used: `gemini-3.8-flash` (image input and JSON output on the free tier). The request sets `thinkingLevel: "low"` (the default is `medium`) for a faster answer, and asks for the fixed JSON shape `{ date, lines: [ { name_raw, count, price, confidence } ] }`. The answer is checked carefully before use.
- With no saved key, **Scan photo** shows a friendly **Add your key in Settings** sheet with an **Open Settings** button. No error.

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

### Where is my data?

All data is in the browser's IndexedDB on this phone: days, price list, the API key, learned names (aliases) and scanned photos. The only thing sent to another company is the shrunk photo and your key, sent to Google when you scan. If you clear the browser data for this site, or uninstall the app and clear its data, the data is lost.

## Tests

The parsing, matching and question logic and the Gemini request/response handling are plain JavaScript. They are tested in Node with fake AI answers and a fake `fetch`. No network, no key needed:

```bash
npm test
# or
node --test tests/*.test.mjs
```

- `tests/scan.test.mjs`: reading the model answer, dates, names, matching, each rule (same price, price change, unsure name with guess and price hint, alias reuse, size question for two prices, new item name and price, same item on two lines, missing count), review edits, and the Dec 28 2026 page from `test-cases.md`.
- `tests/gemini.test.mjs`: the request shape (inline image, JSON schema), the key only in the `x-goog-api-key` header (never in the URL or body), thinking parts skipped, the retry on busy (5xx) or dropped connections, and the friendly errors for a bad key, quota, server and network problems.

The screens and sheets (Day, Prices, Dashboard, Settings, Add item, Edit item, New item, confirm, no-key, picker, reading, questions, review, and the day-saved celebration) were also checked in a real browser (Chromium) at 320 px, 375 px and 1280 px, with the Gemini call mocked. The mocked scan flow was run from photo pick to **Save day**: busy retry, questions, review, save and the check card. Reduced motion was checked too. Screenshots are in `qa/design-*.png` (not part of this repository).

## Files

```
index.html              Page shell, header gear, bottom tab bar
css/styles.css          All styles (mobile-first)
js/app.js               Screens, sheets and buttons (Day, Prices, Dashboard, Settings)
js/scan-ui.js           Scan photo sheets: picker, reading, questions, review, save
js/scan.js              Pure logic: parsing the AI answer, matching, questions, review
js/gemini.js            Gemini REST call, prompt, JSON schema, errors, key test
js/photo.js             Shrinks the photo on a canvas and makes a JPEG
js/ai-reader.js         Facade: readPagePhoto(file) -> photo + answer text
js/store.js             Rules for days, prices, settings, aliases, photos, totals, sample data
js/db.js                Small IndexedDB wrapper (stores: days, priceItems, meta, aliases, photos)
js/export.js            Training-data builder (version 2: days, price list, aliases, photos)
sw.js                   Service worker (offline cache of the app files)
manifest.webmanifest    PWA manifest (name, icons, colors)
icons/                  App icons (made with tools/make-icons.py)
tools/make-icons.py     Draws the icons with plain Python
tests/                  Node tests for scan logic and Gemini calls
```

### Saved data shape

- Price item: `{ id, name, price, sample, createdAt }` in the `priceItems` store.
- Day: `{ date: "YYYY-MM-DD", items: [{ id, name, price, count, priceItemId, sample }], sample, confirmed, source, photoId, createdAt, updatedAt }` in the `days` store.
  - `source`: `"manual"`, `"sample"` or `"scan"`.
  - `photoId`: the photo saved for this day, or `null`.
  - `confirmed` is `true` when the day has only user-entered or user-confirmed items.
- Alias (learned name): `{ key, raw, name, priceItemId, createdAt }` in the `aliases` store. `key` is the normalized text as written on the page (for example `m pula`).
- Photo: `{ id, date, dataUrl, mimeType, width, height, createdAt }` in the `photos` store. `dataUrl` is a shrunk JPEG (longest edge 1800 px).
- Meta: `{ key: "geminiKey", value: "<your key>" }` and `{ key: "seeded", value: true }` in the `meta` store.

`buildTrainingData()` in `js/export.js` returns version 2: confirmed non-sample days (with `source` and `photoId`), the user price list, aliases and the photos used by those days (with `dataUrl`). A download button can call it later.

### Cache version

Change `CACHE_VERSION` in `sw.js` when you change app files, so phones get the new version.

## Rebuild the icons

```bash
python3 tools/make-icons.py icons
```
