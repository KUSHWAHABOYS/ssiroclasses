# Security & Reliability Audit — 10 Dec 2026

Scope: Smart Studio Presenter Pro (web/PWA, used daily on PC + digital board). Verified: `tsc` clean, 199/199 unit tests, production build, real-browser smoke test (PDF open, zero external requests, zero console errors).

## Findings and fixes
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | High | `smart-studio-release.jks` (Android signing key) committed in a public repo via `git add .` | Untracked, `*.jks/*.keystore/.env/*.pem/...` added to `.gitignore`; `Update-To-GitHub.bat` now blocks secret files before commit |
| 2 | High | CI fallback keystore used a fixed public password (`smartstudio123`) | CI now generates a random, masked password per build |
| 3 | High | Dev/preview `/api/proxy` was an open proxy on the LAN (SSRF: could fetch internal IPs / cloud metadata) | Only loopback/home-LAN clients; private, loopback, link-local and `file:` targets blocked; redirects re-checked per hop (verified 403 for 127.0.0.1, 169.254.169.254, 10.x, localhost, ::1, file://) |
| 4 | Medium | PDF worker + CMaps loaded from jsDelivr CDN (privacy, offline failure, supply chain) | Served locally (`public/pdf.worker.min.mjs`, `public/cmaps`), precached |
| 5 | Medium | Google Fonts/Material Symbols loaded remotely (IP leak to Google; icons became text offline) | Self-hosted fonts in `public/fonts`, CSP no longer allows Google font hosts |
| 6 | Medium | `icons/ssiro-modern-logo.png` was actually a saved Google sign-in HTML page (broken logo) | Replaced with a valid PNG |
| 7 | Low | Service-worker cache version stale | v1.4.5, precache includes workers, fonts, cmaps |

## Verified OK (no change needed)
- No API keys / secrets anywhere in the tree or in the 79-commit history (Google, OpenAI, Groq, xAI, Anthropic, GitHub, private-key patterns).
- AI keys: AES-GCM 256, non-extractable CryptoKey in IndexedDB, sent only in `x-goog-api-key`/Authorization headers to the provider the user chose. Never in code or URLs.
- No analytics/telemetry; decks/library are stored on-device (IndexedDB). `npm audit`: 0 vulnerabilities.

## Remaining (not changed on purpose — daily-use stability)
- CSP still has `unsafe-eval`/`unsafe-inline` (needed by pdf.js/Tesseract; removing needs a full regression pass).
- Tesseract OCR fallback still loads from jsDelivr (needs self-hosting `hin`/`eng` traineddata ~15 MB).
- Old key stays in git history until history is rewritten (needs a force-push; owner decision).
- In-app browser iframe uses `allow-scripts allow-same-origin`; content is cross-origin so risk is low.

---

# Feature audit (teacher use) — 10 Dec 2026

Method: unit tests (204 pass), 51 Playwright end-to-end tests in real Chrome, manual real-browser checks.

## Result
- Core teaching features work: PDF/image decks, pen/marker/eraser, shapes, undo/redo, smart ink, zoom + magnifier lens, blackboard themes, media windows, timer/curtain/spotlight/split-screen, voice commands, AI assistant, library, offline PWA. 41/51 e2e pass.
- The 10 failing e2e tests are **stale tests, not product bugs** (UI was redesigned afterwards: header auto-hides in deck mode, toolbar content id changed, welcome headings are screen-reader-only, voice next/prev has an intentional 900 ms anti-double-fire debounce). They failed identically before this audit; no regression was introduced. They should be rewritten to match the current UI.

## Fake / misleading UI found and fixed
| What the UI claimed | Reality | Fix |
|---|---|---|
| "OBS WebSocket 5.0 Link — Linked" | no OBS code exists | removed |
| "Recording Storage Vault D:\SmartStudio_Recordings\2026_Lectures [Browse]" | no recording code | replaced by a real **Class Recorder** |
| "Maxhub Touch Driver v8.4.1 Active (20 touch points)", "4K 60FPS IFP / 86" D-LED / 0.8 ms" | hard-coded text | now shows real screen size and `navigator.maxTouchPoints` |
| "Smart Studio Pro v4.2 • 4K IFP Edition" | app is v1.4.5 | corrected |
| Render quality "Ultra 4K 60FPS" | the `3x` option was ignored by the renderer | `3x` is now really 3x supersampling (still capped at 8192 px / 64 MP); labels made honest |

## New feature
- **Class Recorder** (Settings → OBS & Stream Vault): records screen/tab + microphone to a local `.webm` (VP9/Opus, 6 Mbps) using the browser's MediaRecorder. Nothing is uploaded. Works on PC Chrome/Edge; disabled with an explanation where the browser lacks `getDisplayMedia` (Android WebView). Verified in real Chrome (valid VP9+Opus file) and unit-tested. Long (>1 h) recordings are held in memory — use OBS for very long sessions.

## Teacher feature gaps (not built yet — ideas ranked by classroom value)
1. Ruler / protractor / set-square / compass tools for maths & science.
2. Text box and sticky notes on slides/board.
3. Multi-page whiteboard saved with the lesson (and autosave/resume of the last session).
4. Laser pointer / highlight-follow mode.
5. Random student picker and attendance/quiz timer extras.
6. Export of annotated slides as PDF per slide set (exists via PdfNotesExporter; add one-click from toolbar).
