# What changed: 28 December 2026

Tonight's work on Tindahan Sales is in `main`, commits `55f9d80` to `affc999`. No stored data shapes changed. The offline cache is now **v10**.

## Design (`55f9d80` to `babd907`)

- One warm look on every screen and sheet: cream background, orange total card, white rounded cards, dark brown text.
- The day total is the biggest number on the screen. One main button on Day: **Scan photo** (orange) with **Add item** under it.
- The bottom tab bar floats in a rounded white bar and is hidden in Settings.
- Saved days in History get a small calendar badge. Empty lists show a friendly icon and a short hint.
- The waiting sheet for the photo reader has a turning orange ring and a progress bar. When a day is saved, a small check card with dots shows for about 2 seconds. If Reduce motion is on, the motion is off.

## Spreadsheet and backup (`9102c05` to `605a38e`)

- Settings has a new **Backup and export** section.
- **Save to spreadsheet**: pick a month and save a CSV file with one row for each item on each saved day (Date, Item, Qty, Price, Total, Note). It opens in Excel, Google Sheets and WPS with the peso sign shown. Sample days are left out.
- **Back up everything**: save all data on the phone to one JSON file. The Google key is not in the file.
- **Restore from backup**: the app checks the file, shows what is inside, and asks first. Restore replaces all data on the phone, but the saved Google key stays.
- Add, edit and price sheets moved to `js/day-sheets.js`. Tests for the CSV and the backup were added.

## Guide, Help and share (`a3122a5` to `62a0384`)

- First open on a new phone shows a 3-step guide: add your Google key, scan the notebook page, answer and save the day. Each card has **Next** and **Skip**.
- Settings has a short **Help** card with answers to common questions and a **Show this again** button.
- The Day screen has a small **Send today's total** button. It opens the phone's share sheet with a ready message. If there is no share sheet, it copies the text.
- The guide shows on a new phone only. It does not show again after it is seen.

## Offline and install (`c563387` to `190e2ec`)

- After the first open, the app works without internet: saved days, prices, Dashboard, History, add, edit, share, backup and spreadsheet. Only **Scan photo** needs internet.
- Offline **Scan photo** shows: "No internet. Connect to Wi-Fi or data to read the photo." If a photo was picked before the connection dropped, the phone keeps the photo so **Try again** can read it again.
- A scan that hits a busy or dropped connection still retries twice, as before.
- New `css/install.css`: the header, main area, floating tab bar and toast stay inside the safe areas of a phone (notch, rounded corners, home bar) in standalone mode.
- The manifest already had the right name, short name, start link, standalone display, colours, 192 and 512 icons, a maskable icon and an apple-touch-icon. No change was needed.
- README has new parts: **Install on Mom's phone**, **Offline**, and a **Before you deploy** checklist.

## Month card on the Dashboard (`33713dd` to `72fc986`)

- A new read-only **This month so far** card under the Today total: total sales and items sold for the month, best day (date and amount), average per open day, and the top 5 items by amount with how many were sold, the amount and a short bar.
- On a month with no saved days it shows the existing empty state. No chart library and no canvas. No new settings and no new data.

## Undo for a delete (`c4cd347` to `affc999`)

- Deleting an item from a day shows a small **Deleted. Undo** toast at the bottom for about 6 seconds.
- Tap **Undo** to put the item back exactly as it was: same count, same total, same photo if the day had one.
- If the item was the last one on that day, the day is removed. **Undo** puts the whole day back.
- There is one undo at a time. If the toast goes away, the delete stays. Nothing new is stored.

## Tests and checks

- 77 Node tests pass (`node --test tests/*.test.mjs`): scan logic, Gemini calls, CSV export, backup, guide and Help, offline and install, month report, undo.
- The app was checked in real Chromium at 320, 375 and 1280 px. The Gemini call was mocked for the scan checks. Screenshots are in `qa/` on Rui's computer only; they are not in the repo.
- The offline cache is `tindahan-sales-v10` with 30 files. Every app file is in the list.

## For Rui in the morning

1. Deploy `main` on Vercel.
2. On Mom's phone: open the link in Chrome, use **Add to Home screen**, open **Tindahan** once while online so the cache fills.
3. Do the **Before you deploy** list in the README: guide, one scan with the real key, one backup, one spreadsheet, one share, and one check with airplane mode on.
