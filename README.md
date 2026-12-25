# ClipStack — iPhone Clipboard Manager (PWA)

A fast, private, offline-ready **Progressive Web App (PWA)** for keeping multiple copied items on your iPhone — no Mac or Xcode required.

## Features
- **One-tap Copy & Paste**: Tap any clip card to copy immediately; tap **Paste Clip** to save your current clipboard (with a smooth iOS paste fallback if Safari blocks direct reading).
- **Search, Pin & Organize**: Full-text + `#tag` search, pinned favorites section, built-in smart folders (`Links`, `Code`, `Contacts`, `Notes`), and custom folders.
- **Auto-detection**: Automatically tags URLs, emails, phone numbers, hex colors (with swatch), and code snippets.
- **iOS Shortcut URL Importer**: Supports `/?add=<url-encoded-text>` (plus optional `&folder=Work&pin=1&tags=tag1,tag2`) so Apple Shortcuts **Back Tap** or **Share Sheet** can send copied items directly into ClipStack.
- **100% Local & Private**: Stored strictly in `localStorage` on your device with JSON backup export/import and Undo delete.
- **Offline Support**: Service Worker caches the full app shell so ClipStack opens instantly without internet.

## How to Install on Your iPhone

### 1. Host the folder on HTTPS (takes ~1 minute, free)
Safari requires HTTPS for Service Workers, Clipboard API, and standalone Home Screen apps. Pick any free option:
- **Netlify Drop**: Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `clipstack` folder onto the page.
- **Cloudflare Pages** or **Vercel**: Upload the `clipstack` folder or deploy from GitHub.
- **GitHub Pages**: Push the folder to a repository and enable **Settings → Pages**.

### 2. Add to iPhone Home Screen
1. Open your hosted `https://...` URL in **Safari** on your iPhone.
2. Tap the **Share** button (square with upward arrow).
3. Tap **Add to Home Screen** → **Add**.

### 3. Optional: Set up the "Back Tap" iOS Shortcut
Since iOS blocks apps from reading the clipboard silently in the background, an Apple Shortcut makes capturing effortless:
1. Open the **Shortcuts** app → tap **+** → name it **Save to ClipStack**.
2. Add three actions:
   - **Get Clipboard**
   - **URL Encode** (`Clipboard`)
   - **Open URLs** → `https://your-site-url/?add=[URL Encoded Text]`
3. Go to **Settings → Accessibility → Touch → Back Tap → Double Tap** and choose **Save to ClipStack**.

Now double-tapping the back of your iPhone saves whatever you just copied straight into ClipStack!

## Local Preview
```bash
cd clipstack
python3 -m http.server 8080
```
Open `http://localhost:8080` in your browser.
