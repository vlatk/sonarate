# Sonarate

Bilingual web studio for time-weighted reactions to music. Alpha 0.1.0, AGPL-3.0-only.

## Quick start

Use Node.js 24 and the system ZIP utility (tar.exe on Windows). No npm dependencies are needed for local use. Run `node scripts/build.mjs`, then `npm test` and `npm start`. Visit http://127.0.0.1:4188. On macOS, double-click Start.command. On Windows, use Start.cmd. Close the terminal to stop the server. Keep sonarate.sqlite private and back it up before updating. For an offline, single-browser studio, open Sonarate.html directly. It does not expose accounts or social features.

Choose Add track to import authorized audio files or time an external listening session manually. The included fictional demos run silently. The waveform strip is a stylized seek control. Drag the score or use the arrow keys on its slider. Press Space to start or pause. Replaying a section replaces it, seeking skips it, and the clock on a local audio file follows playback. Publishing requires at least 80% coverage and explicit confirmation. The server validates ranges and computes the weighted score but cannot prove actual listening. Ratings for a recording are unique per account. Hot songs are ranked by recent unique raters, while the mean is shown separately. Compatibility is 100 minus ten times the mean absolute score difference for common recordings.

Local files, ID3 cover art, embedded USLT text, imported lyrics and session drafts are stored in the browser. Shared browser profiles share the library. Timed text accepts LRC, enhanced LRC or TTML with absolute times. Plain text scrolls manually. Import text from the lyric pane, adjust seconds to align, and click a line to seek. Do not share protected material. Search uses MusicBrainz directly on submission. YouTube and Spotify buttons are outbound search links. There is no third-party music download, automatic streaming, external lyrics scraping or external playback tracking. Search metadata is user-selected and a given local file can be attached to a catalog entry via its menu.

## Hosting

For Cloudflare Pages Direct Upload run `node scripts/build.mjs` then `node scripts/pages.mjs` on macOS/Linux. Upload Sonarate-Pages.zip in the Pages dashboard. Create a fresh D1 database and bind it as DB in production, then redeploy the same ZIP to activate the binding. The worker initializes empty tables on first API access. Check /api/me and /api/state, then run a test account through registration, login and deletion. Source is served at /source.zip. The Worker + Static Assets alternative uses `npx wrangler@4 login` followed by `npm run deploy` in an authorized account with no conflicting sonarate worker. It uses wrangler.json and schema.sql. Use only one deployment route per environment.

The public contact form stores requests in the private D1 notices table. Review it regularly using D1 Studio. No email delivery is configured. A public contact can be added via SONARATE_CONTACT at build time. Do not include secrets or database copies in distributable files.

## Limitations

This is an alpha with a small-community data model. The public feed loads up to 101 pages of 150 posts. The local API uses Node SQLite and tests use an in-memory adapter. D1 performance, the CPU cost of password hashing, mail handling and real browser support need validation before broad rollout. The RU/EN policy text is a draft. Review operator identification, retention and jurisdiction before opening registration at scale. No provider approvals have been obtained. No royalty or third-party rights are granted. The album view shows known tracks only. Demo artwork is generated locally. See public/icons-license.txt for Lucide notices.
