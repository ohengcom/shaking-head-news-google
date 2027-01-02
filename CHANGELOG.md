# Changelog

All notable changes to **Shaking Head News (Google Cloud Edition)** will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) with Calendar Versioning (`YYYY.MM.DD`), aligned with the Vercel and Cloudflare editions.

## [2027.1.2] - 2027-01-02 (All 4 Stages Photorealistic Studio Form Demos)

### Added

- **4 Photorealistic Studio WebP Filmstrips (`public/media/demos/`, 457 KB total)**: Synced all 14 compiled `480×270` 16:9 24-frame WebP filmstrips, posters, peak stills, and right/avoid form thumbnails for Stage 1 (`neck-rotation`), Stage 2 (`chin-tuck`), Stage 3 (`scapular`), and Stage 4 (`lateral-tilt`), served with `Cache-Control: public, max-age=31536000, immutable` via `next.config.ts`.
- **Breath-Synced & Transition Studio Players (`src/lib/motion-demos.ts`, `src/components/lab/motion-demo-player.tsx`, `src/components/lab/transition-motion-demo.tsx`)**: Replaced vector silhouettes in Stage 2 (`ChinTuckDemoPlayer`) and Stage 3 (`ScapularRetractionDemoPlayer`) with photorealistic canvas scrubbing + calibrated translucent biomechanical HUDs + right/avoid photo cards; added mirrored front-view transition demos (4s cue / 3s return) and calm static peak-hold companions during 10s settled reading for Stage 1 and Stage 4, with lazy routine-start preloading and `tests/motion-demos.test.ts` coverage.

## [2026.12.29] - 2026-12-29

### Changed & Released

- **Desktop Neck Lab v2 Production Release (`2026.12.29`)**: Promoted the Desktop Neck Lab v2 release (`/` fixed-reference micro-break stage, `/guide` bilingual Science Guide, `GET /api/brief?lang=zh|en`, Web Audio gentle chimes, Document Picture-in-Picture companion) to standard CalVer `2026.12.29`.
- **Zen Editorial 100dvh Full-Viewport Distillation & Multi-Item Reading Cards**: Distilled `/` into a zero-scroll `100dvh` warm editorial paper canvas (light `#F8F7F3` / dark `#121417`) with a single 48px top bar (brand + brief drawer + `/guide` + hairline 5-segment progress + Settings dialog + True Fullscreen `F` mode + language/theme), eliminating stacked Hero/control chrome and occupied ghost-slot double borders; expanded each settled reading card into a spacious multi-item digest (3–4 Chinese 60s items or 2 BBC stories with summaries, plus one-click `换一批 / Next`) with symmetric rotated bounding-box geometry up to `20°` and zero text clipping.
- **Documentation & Operations Alignment**: Updated `README.md`, `CHANGELOG.md`, `scripts/prepare-standalone.mjs`, and `docs/GOOGLE_BEST_PRACTICES.md` with verified `tensile-bindery-s4flp` / `shn-google` (`us-east1`, `nodejs24`) Cloud Run & `shn-google-db` Firestore operational details.

## [2026.12.28+v2] - 2026-12-28 (Desktop Neck Lab v2)

### Added

- **Desktop Neck Lab v2 Fixed-Reference Stage (`/`)**: Redesigned the primary experience into an evidence-based 3-minute desktop micro-break workflow (`prep` → gentle left/right neck turns → Chin Tuck & scapular retraction with extended-exhale breathing halo → swappable lateral release with one-click `Replace` → 20-second text-free eyes-off-screen far gaze → local Feel Check micro-vote).
- **Hard Safety Invariant & Rotated Zero-Clip Geometry (`src/lib/routine-engine.ts`)**: Pure deterministic state machine guarantees `showReadingText === false` and `cardTiltDeg === 0` during all transitions/movements; rotated bounding-box math keeps the card strictly inside stage bounds across desktop resolutions (`1280×720`–`3440×1440`) and `10°–20°` Classic Tilt comparison mode, paired with 3-preset display EOR calibration (`laptop` / `desktop` / `ultrawide` OSHA `<35°` clamp).
- **Bilingual Authority Library & Science Guide (`/guide`, `src/data/authority-exercises.ts`)**: Full `zh`/`en` exercise dataset (7 drills, 4 excluded high-risk movements, 5 red-flag warnings, OSHA/AOA desk ergonomics checklist, and 20 deduplicated strict-HTTPS verified clinical references) plus in-stage clickable citation modals (`SourceCitationDialog`) and dual-view vector posture illustrations (`PostureFigureSvg`).
- **Bilingual Brief API (`GET /api/brief?lang=zh|en`)**: Serves Chinese daily 60s brief (self-hosted `60s` Worker + static mirror fallback) and English BBC Top Stories RSS with silent NPR Top News RSS fallback through `safeFetchRssXml` SSRF protection, 15-minute memory cache, and rate-limited refresh cooldown.
- **Zero-Asset Web Audio Chimes & Document PiP Companion**: Added synthesized singing-bowl chimes (`src/lib/sound-cues.ts`, default on with 1-click mute) so users keep eyes off-screen during the 20s far gaze, and an opt-in Document Picture-in-Picture floating micro-break timer (`src/lib/pip-companion.ts`) with graceful `document.title` fallback.
- **Streamlined Navigation & Browser-Language Auto-Detection**: Focused top navigation on `Start Break /`, `Science Guide /guide`, and `About /about` while preserving legacy routes and Firestore foundations intact; expanded Vitest suite to **9 suites / 61 tests** (`tests/routine-engine.test.ts`, `tests/brief-api.test.ts`).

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
