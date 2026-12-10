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
