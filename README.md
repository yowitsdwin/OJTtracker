# OJT Hours Tracker

A minimalist, offline-first **Progressive Web App (PWA)** for students to track On-the-Job Training (OJT) hours, log daily IN/OUT shifts with swipe gestures, and monitor progress with a contribution heatmap.

## Features

- **Offline-First & Installable:** Works without internet once installed on Android (Chrome/Brave) or iOS (Safari).
- **Swipe & Tap Logging:** Swipe right (`→`) to log **Time IN**, swipe left (`←`) to log **Time OUT**, or long-press a shift card to edit/delete.
- **Live Countdown & Projection:** Tracks remaining `HHH:MM` hours, daily max-hour caps, and estimated completion date based on your active OJT work week.
- **Dark Monthly Calendar:** 6-week calendar with ISO week numbers, logged-day indicators, and month navigation.
- **Gestures & App Guide:** Built-in quick reference inside the `✦` Menu.
- **Student Exports & Backups:** Export your timesheet as **CSV** (for DTR/school submission) or **JSON** backup/restore.

---

## Backup & Restoration (Upgrading from Earlier Versions)

If you already have an earlier version of **OJT Hours Tracker** installed on your phone, back up your hours before clearing app data or reinstalling:

### 1. Back Up Your Current Data
1. Open the installed app on your phone.
2. Tap the **4-point star (`✦`)** icon in the top-right corner to open **Menu & Configuration**.
3. Under **Export & Backup**, tap **Backup JSON** (or **Export JSON** in older versions).
4. Save the downloaded `.json` file (e.g., `ojt-tracker-backup-YYYY-MM-DD.json`) to your phone's **Downloads** or **Files** app.

> **Tip:** You can also tap **Export CSV** to save a spreadsheet copy of your logged shifts for your school DTR.

### 2. Restore Your Data
1. Open the updated app (or after reinstalling).
2. Tap the **4-point star (`✦`)** icon in the top-right corner.
3. Tap **Restore JSON** (or **Import JSON**).
4. Select your saved `.json` backup file.
5. Your required hours, work-week schedule, and all logged shifts will be restored immediately.

> **Note:** Upgrading from the earlier PWA (`ojt_tracker_pwa_v1`) on the same URL automatically migrates your existing data if you have already completed onboarding. Keeping a JSON backup is still recommended before updating.

---

## Deploy to GitHub Pages (Free HTTPS)

GitHub Pages serves your app over `https://`, which is required for Android Chrome/Brave and iOS Safari to install the PWA.

### Option 1: Using GitHub Web UI (No Git CLI needed)

1. Create a new repository on [GitHub](https://github.com/new) (e.g., `ojt-tracker`).
2. Click **uploading an existing file** and upload all files from this folder:
   - `index.html`
   - `styles.css`
   - `app.js`
   - `manifest.webmanifest`
   - `sw.js`
   - `icons/` (`icon-192.png`, `icon-512.png`, `icon.svg`)
3. Commit the files to the `main` branch.
4. Go to your repository **Settings** → **Pages**.
5. Under **Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)`
6. Click **Save**. After ~1–2 minutes, your app will be live at:
   ```text
   https://<your-username>.github.io/ojt-tracker/
   ```

### Option 2: Using Git CLI

```bash
cd /home/aldwin/Desktop/OJTTracker
git init
git add index.html styles.css app.js manifest.webmanifest sw.js icons README.md
git commit -m "Initial OJT Hours Tracker PWA"
git branch -M main
git remote add origin https://github.com/<your-username>/ojt-tracker.git
git push -u origin main
```

Then enable GitHub Pages in **Settings → Pages → Deploy from a branch (`main` / `/ (root)`)**.

---

## Installing on Your Phone

Once your GitHub Pages URL (`https://...`) is live:

- **Android (Chrome / Brave):** Open the link and tap **Install** in the header (or browser menu `⋮` → **Install App** / **Add to Home screen**).
- **iOS (Safari):** Open the link, tap **Share** (`↑`), and select **Add to Home Screen**.

---

## Updating the Installed App (Android & iOS)

### Android (Chrome / Brave)
1. Open the app while connected to the internet.
2. Wait a few seconds for the new Service Worker (`ojt-tracker-v3`) to download in the background, then **close and reopen** the app.
3. If it still shows the old version, open **Chrome/Brave** → visit the app URL → pull down to refresh (or clear site cache in **Site settings → Storage**), then reopen the installed app. *(Always back up your JSON first if clearing storage!)*

### iOS (Safari)
1. Open the installed app from your Home Screen while connected to the internet.
2. Fully **swipe away / force-close** the app from the App Switcher and reopen it.
3. If iOS keeps showing the cached version:
   - First, open the app and tap **✦ → Backup JSON** to save your data.
   - Open the app URL in **Safari**, tap **Reload** (`↻`), then remove the old Home Screen icon and **Add to Home Screen** again.
   - Open the new icon and tap **✦ → Restore JSON** if needed.

---

## Local Testing

```bash
npx serve /home/aldwin/Desktop/OJTTracker -l 3000
```

Open `http://localhost:3000` in your browser.
