# Changelog

All notable changes to **Shaking Head News (Google Cloud Edition)** will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) with Calendar Versioning (`YYYY.MM.DD`), aligned with the Vercel and Cloudflare editions.

## [2026.12.28] - 2026-12-28

### Added

- **Full `60s.oheng.com/v3` Channel Parity**: Aligned all channels (`60s`, `ai-news?all=true`, `weibo`, `bili`, `zhihu`, `baidu/hot`, `toutiao`, `douyin`, `quark`, `history`, and new `it-news` board) to prioritize the self-hosted `60s` Worker with automatic silent fallback to public upstream sources; added Vercel/Cloudflare-compatible `HOT_LIST_API_BASE_URL` and `HOT_LIST_API_KEY` environment variable aliases.
- **Editorial Soft UI Evolution Redesign**: Upgraded Google edition UI building on the Vercel/Cloudflare `Soft UI Evolution` design system and Modern Web Guidance standards — floating rounded glass header, `#main-content` skip link, native modal `<dialog>` mobile navigation drawer with top-layer animation and scroll containment, pure CSS compositor page tilt, glassmorphic rotation control dock with `<kbd>Space</kbd>` hint, top-3 ranked board medals, gradient accessible SVG charts, `color-scheme` FOUC prevention, horizontal scroll fade hints, and below-the-fold `content-visibility: auto`.
- **Cloud Sync Reconciliation Tests**: Added `tests/cloud-sync.test.ts` and expanded `tests/aggregator.test.ts`, `tests/rate-limit.test.ts`, and `tests/ssrf-rss.test.ts` (7 suites, 51 tests).

### Security & Hardening

- **Cloud Run `X-Forwarded-For` Spoofing Defense**: Switched `getClientIpKey()` to read the rightmost forwarded IP appended by Google Front End so clients cannot bypass per-IP rate limits by spoofing leading `X-Forwarded-For` headers.
- **Local TUN Fake-IP DNS Compatibility**: Kept strict `198.18.0.0/15` blocking for literal IP URLs everywhere and for DNS lookups on Cloud Run (`K_SERVICE`) and CI (`CI`), while allowing local developer DNS lookups through TUN Fake-IP proxies (aligned with Vercel edition).

### Fixed

- **Rotation Disable Angle Reset**: Disabling gentle rotation in Settings now immediately levels `angle` back to `0°` and clears paused state instead of keeping the last tilted angle.
- **Redundant Firestore Sync Writes**: Added `shouldPushLocal()` so `syncNow()` skips writing `settings` and `rss_sources` when local and remote `updatedAt` timestamps already match, conserving Starter Tier shared write quota.
- **RSS Cache Non-Starvation & Default Feeds**: Cached up to 30+ parsed RSS items regardless of smaller aggregated slice limits so aggregated timeline warm-ups no longer starve single-feed reads; replaced HTML-gated `36氪` in `DEFAULT_RSS_SOURCES` with verified XML feeds (`IT之家`, `少数派`, plus optional `BBC News` and `新浪新闻`).
- **CI & Standalone Versioning**: Aligned `.github/workflows/ci.yml` with `pnpm` 11 (`pnpm-workspace.yaml` `allowBuilds` syntax) and made `scripts/prepare-standalone.mjs` read the app version dynamically from `package.json`.

## [2026.12.27] - 2026-12-27

### Added

- Initial **Google Cloud Native Edition** release (`Next.js 16.5.3` App Router standalone, `React 19.3.1`, `Tailwind CSS 4.3.5`, `Cloud Run Node 24`, `Firebase Authentication`, `Cloud Firestore` named database `shn-google-db` with per-UID schema rules).
- Initial self-hosted `60s.oheng.com` Worker primary upstream integration with public mirror fallbacks and footer clearance fix.
- Security & resilience pass: server-side in-memory sliding-window rate limits, refresh cooldowns, cross-site POST checks, stale-cache fallback, batched Firestore writes (`writeBatch`), runtime chunk recovery, `robots.txt` / `sitemap.xml` / `manifest.webmanifest`, and custom `error.tsx` / `not-found.tsx`.
