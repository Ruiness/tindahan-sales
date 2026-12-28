# Tindahan Sales

A simple sales log for a small sari-sari store. It is a small web app for a phone. You can add it to the Android home screen. It works without internet after the first open. All data stays on the phone.

This is **step 1**: the app core. There is no AI yet. The "Scan photo" button is visible and marked "Coming soon".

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

The first open needs internet to save the app files. After that the app opens offline.

> Note: the service worker and the install button need HTTPS or `localhost`. A plain `file://` page does not install and does not save data.

## Use the app

There are three tabs at the bottom: **Day**, **Prices** and **Dashboard**.

### Day

This is the daily sales list.

- The date is at the top. Use the arrows or tap the date to open another day. Use **Back to today** to return.
- The **Total sales** for the day is in the big card at the top.
- **Add item**: pick an item from your price list and set how many were sold. Or type a new name to add a new item. The price is saved in the price list for later days.
- On each item: **−** and **+** change how many were sold. **Edit** changes the name, price or count, or deletes the item from that day.
- Every change is saved at once on the phone. A day with items is a saved day. A day with no items is not saved.
- **Scan photo** shows a short note. The AI photo reader will attach here in the next step.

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

### Sample data

On the first open, the app loads example items and three example days. They have a blue **Sample** label and a blue notice at the top.

To remove all sample data, tap **Clear sample data** on the notice. Your own items and days stay. The sample data does not come back.

### Where is my data?

All data is in the browser's IndexedDB on this phone. There is no account and no server. Data is not sent anywhere. If you clear the browser data for this site, or uninstall the app and clear its data, the sales data is lost.

## Files

```
index.html              Page shell, bottom tab bar
css/styles.css          All styles (mobile-first)
js/app.js               Screens, sheets and buttons
js/store.js             Rules for days, prices, totals and sample data
js/db.js                Small IndexedDB wrapper (stores: days, priceItems, meta)
js/ai-reader.js         Photo reader stub for step 2 (no AI yet)
js/export.js            Training-data builder for later (no button yet)
sw.js                   Service worker (offline cache of the app files)
manifest.webmanifest    PWA manifest (name, icons, colors)
icons/                  App icons (made with tools/make-icons.py)
tools/make-icons.py     Draws the icons with plain Python
```

### Saved data shape

- Price item: `{ id, name, price, sample, createdAt }` in the `priceItems` store.
- Day: `{ date: "YYYY-MM-DD", items: [{ id, name, price, count, priceItemId, sample }], sample, confirmed, createdAt, updatedAt }` in the `days` store.
  - `confirmed` is `true` when the day has only user-entered items. Later, scanned days become confirmed after the user confirms the lines.
- Meta: `{ key: "seeded", value: true }` in the `meta` store.

### Where the next step attaches

- **AI photo reader**: `js/ai-reader.js`. Keep `isReaderAvailable()` and `readPagePhoto(file)`. When `isReaderAvailable()` returns `true`, the Day screen calls `handleScanClick()` in `js/app.js`. That is where the photo picker, the AI call and the confirm questions go.
- **Confirm questions**: scanned days can be saved as normal days with `confirmed: false`, then flipped to `true` after the user confirms. The confirm dialog already exists in `js/app.js` (`openConfirm`).
- **Training-data export**: `buildTrainingData()` in `js/export.js` returns confirmed, non-sample days and the user price list as JSON. A download button can call it.
- **Cache version**: change `CACHE_VERSION` in `sw.js` when you change app files, so phones get the new version.

## Rebuild the icons

```bash
python3 tools/make-icons.py icons
```
