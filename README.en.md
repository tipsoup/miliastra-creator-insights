<div align="center">
  <img src="public/icons/128.png" alt="Miliastra Creator Insights" width="76" height="76" />
  <h1>Miliastra Creator Insights · 千星奇域数据助手</h1>
  <p>A browser extension for <em>Genshin Impact: Miliastra Wonderland</em> creators. Save data locally, track trends, estimate subscriber counts and organize player reviews.</p>

  <p>
    <a href="README.md">简体中文</a> | <strong>English</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4f46e5?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/License-MIT-059669?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Storage-100%25_Local-2563eb?style=flat-square" alt="100% Local Storage" />
    <img src="https://img.shields.io/badge/i18n-10_Languages-7c3aed?style=flat-square" alt="10 Languages" />
  </p>
</div>

---

## Screenshots

> Screenshots show sample data in light mode. You can also choose dark mode or follow your system theme.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/en/overview-light.png" alt="Overview Dashboard (Light)" />
      <br /><sub><b>Overview</b> · Interactive charts, version bands and date comparisons</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/en/subscribers-light.png" alt="Subscriber Estimates (Light)" />
      <br /><sub><b>Subscriber Estimates</b> · Calibration and daily estimates</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/en/stage-detail-light.png" alt="Stage Reviews & Bookmarks" />
      <br /><sub><b>Review Archive & Bookmarks</b> · Incremental sync, nested replies & To-Do / Done tracking</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/en/popup-light.png" alt="Popup Quick View" width="280" />
      <br /><sub><b>Popup Quick View</b> · Instant summary from the toolbar with one-click full panel jump</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Subscriber estimates** — Track daily changes based on the Creator Center chart (supporting spans up to 10,000 and cross-window joint disambiguation). If you know the count on a particular date, use it to calibrate the totals. Multiple counts can fit the same curve, so check the confidence label.
- **Long-term trends** — From the first sync, the extension saves available daily creator and stage metrics in this browser. Archived data stays available beyond 30 days and supports overlaying stage update markers onto stage trend charts. Gaps cannot be filled once the data is unavailable in both Creator Center and your archive.
- **Reviews and bookmarks** — Sync up to 500 pages (10,000 top-level reviews), resume interrupted syncs, compare positive review rates across stage updates, and filter repetitive reviews. Add notes, mark reviews for follow-up or reference, and review all pending items in one place on the Stages page.
- **Minimal & Full Modes**: Starts in Minimal Mode focused on unique local analytics (subscribers, creator tier rights, archive, settings) and lets you switch to the Full Panel anytime, with drag-and-drop pinned stages in the sidebar and a lightweight pure-SVG popup sparkline.
- **Multi-Region & 10-Language Localization**: Works on both CN (`mihoyo.com` / `miyoushe.com`) and Global (`hoyoverse.com` / `hoyolab.com`) creator portals across `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `ru`, `fr`, `de`, `es`, and `pt`, with custom local font loading (`.ttf`/`.otf`/`.woff`/`.woff2`) and `11px–17px` UI font scaling.
- **Zero Intrusive Overlays**: Keeps the official Creator Center clean with only a subtle optional quick-link next to Basic Data (localized across all 10 languages).

---

## Architecture

```mermaid
flowchart LR
  A["Creator Portal Tab<br/>(MAIN / ISOLATED Bridge)"] -->|Read-only capture & fingerprint diff| B["Background Service Worker<br/>(Cooldowns & Incremental Sync)"]
  B --> C[("Local IndexedDB &<br/>chrome.storage.local")]
  C --> D["Toolbar Popup"]
  C --> E["Full Dashboard"]
```

---

## Storage and privacy

> **Keep exported files private.** JSON backups and CSV reports are unencrypted. Depending on your selection, they may contain account and stage IDs, reviews, player details, and personal notes. SHA-256 checks backup integrity. Import only trusted backups and redact personal data before sharing bug reports.

- **Local storage** — Metrics, estimates, reviews, bookmarks and custom fonts stay in this browser. The extension collects no telemetry and sends no creator data to third parties.
- **Verified Backups**: Exports SHA-256 verified JSON backups and formula-safe CSV spreadsheets with pre-import diff previews.
- **Sync** — The extension requests data from official services in sequence, backs off when rate-limited and skips unnecessary requests when nothing has changed. You can adjust the request interval in Settings.
- **Images** — Avatars, stage covers and benefit icons load over HTTPS as needed. The image host can see your IP address.

---

## Installation and updates

1. Download `miliastra-creator-insights-vX.Y.Z.zip` from [GitHub Releases](https://github.com/tipsoup/miliastra-creator-insights/releases) and extract it to a permanent folder. GitHub's automatic source archives require a separate build.
2. Open `chrome://extensions/` or `edge://extensions/`, enable Developer mode, choose **Load unpacked** and select the folder containing `manifest.json`.
3. **Export a backup before upgrading. Keep the extension installed.** Extract the new ZIP into the same folder, replace the old files, reload the extension and refresh open Creator Center tabs. Changing the folder or browser profile may make existing archives inaccessible.

In **Settings & Privacy → Extension updates**, you can disable automatic checks, check manually or skip a version. Opening the popup or dashboard triggers at most one automatic request per 24 hours by default, including failed attempts. Manual checks bypass this interval. A red dot signals a new version. You choose when to download and install it.

The extension gets the latest stable version information from GitHub and compares versions locally. It sends no cookies, tokens, installed version, account details or creator data. GitHub can see network information such as your IP address. Preferences, results and skipped versions stay on this device and are excluded from backups. If the check fails, you can keep using the current version and select **Check for updates** again later.

## Build from source

1. **Install dependencies and build**:
   ```bash
   pnpm install
   pnpm run build
   ```
2. **Load into Chromium / Edge**:
   - Open `chrome://extensions/` (or `edge://extensions/`).
   - Enable **Developer mode**, click **Load unpacked**, and select the generated `dist` directory.

---

## Verification

```bash
pnpm test            # Run all unit tests
pnpm run typecheck   # Run TypeScript type checking
pnpm run build       # Build MV3 extension into dist/
```

---

## License

Released under the [MIT License](LICENSE).
