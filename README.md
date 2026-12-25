# Sonarate

Bilingual web studio for time-weighted reactions to music. Alpha 0.3.0, AGPL-3.0-only.

## Quick start

Use Node.js 24 and the system ZIP utility (tar.exe on Windows). No npm dependencies are needed for local use. Run `node scripts/build.mjs`, then `npm test` and `npm start`. Visit http://127.0.0.1:4188. On macOS, double-click Start.command. On Windows, use Start.cmd. Close the terminal to stop the server. Keep sonarate.sqlite private and back it up before updating. For an offline, single-browser studio, open Sonarate.html directly. It does not expose accounts or social features.

Choose Add track to import authorized audio files or time an external listening session manually. The included fictional demos run silently. The ring reacts to bass transients in a local file. Waveform decoding is limited to 32 MiB and 30 minutes. Otherwise the strip is illustrative. For an external timer, tap BPM several times. Drag the score or use the arrow keys on its slider. Press Space to start or pause. Replaying a section replaces it, seeking skips it, and the clock on a local audio file follows playback. Publishing requires at least 80% coverage and explicit confirmation. The server validates ranges and computes the weighted score but cannot prove actual listening. Ratings for a recording are unique per account. Hot songs are ranked by recent unique raters, while the mean is shown separately. Compatibility is 100 minus ten times the mean absolute score difference for common recordings.

Files, embedded covers, USLT text, imported lyrics, video links and guest drafts stay in the browser. Signed-in score intervals, position, duration and recording ID also sync to private server drafts. Open the same recording to resume. Shared browser profiles share the library. Timed text accepts LRC, enhanced LRC or TTML with absolute times. Plain text scrolls manually. Import text from the lyric pane, adjust seconds to align, and click a line to seek. Do not share protected material. Search uses MusicBrainz directly on submission. The studio search accepts a YouTube title or URL. Select a result to open the visible YouTube player or add it to the queue. The player's actual playhead controls ratings, lyrics, pause and seeking. If autoplay is blocked, click Play in the player. No audio is extracted. Tap BPM controls the ring on YouTube. The manual timer is for external devices only.

For hosted YouTube search, enable YouTube Data API v3 and restrict a key to that API. Set YOUTUBE_API_KEY as a production secret on Cloudflare Pages or in the local server environment. Redeploy after changing secrets. The offline HTML has no server search. Searches use official search.list and videos.list requests, with a two-minute metadata cache and per-IP limits. URL lookups only use videos.list. Provider quotas and regional restrictions apply.

Artwork & lyrics offers a one-time lookup or opt-in automatic lookup. MusicBrainz and Cover Art Archive supply release metadata and artwork. Text adapters query Unison, LRCMux, LRC.red, LRCLIB and LyricsPlus directly from the browser. Results depend on network availability, CORS, provider terms and catalog coverage. Only enable lookups for material you are entitled to use. Check offsets for different edits. Imported lyrics take priority. Changes to a saved version require confirmation. Search metadata is user-selected and a given local file can be attached to a catalog entry via its menu.

## Hosting

For Cloudflare Pages Direct Upload run `node scripts/build.mjs` then `node scripts/pages.mjs` on macOS/Linux. Upload Sonarate-Pages.zip in the Pages dashboard. Create a fresh D1 database and bind it as DB in production, then redeploy the same ZIP to activate the binding. The worker initializes empty tables on first API access. Check /api/me and /api/state, then run a test account through registration, login and deletion. Source is served at /source.zip. The Worker + Static Assets alternative uses `npx wrangler@4 login` followed by `npm run deploy` in an authorized account with no conflicting sonarate worker. It uses wrangler.json and schema.sql. Use only one deployment route per environment.

The public contact form stores requests in the private D1 notices table. Set ADMIN_USER_ID to the verified account ID in production and redeploy. An unset value keeps moderation locked. Admins can review messages and reports under Settings → Moderation. Never use a username to grant privileges. No email delivery is configured. A public contact can be added via SONARATE_CONTACT at build time. Do not include secrets or database copies in distributable files.

## Limitations

This is an alpha with a small-community data model. The public feed loads up to 101 pages of 150 posts. The local API uses Node SQLite and tests use an in-memory adapter. D1 performance, the CPU cost of password hashing, mail handling and real browser support need validation before broad rollout. The RU/EN policy text is a draft. Review operator identification, retention and jurisdiction before opening registration at scale. No provider approvals have been obtained. No royalty or third-party rights are granted. The album view falls back to known tracks when release details are unavailable. Demo artwork is generated locally. See public/icons-license.txt for Lucide notices.

## Automated delivery

The Pages workflow tests pushes to main and pull requests using Node 24. Configure the GitHub Actions variable CLOUDFLARE_ACCOUNT_ID and repository secret CLOUDFLARE_API_TOKEN for publication to sonarate-app. Grant only Pages Edit on the target account. A push or manual workflow run on main deploys after tests pass. Fork operators should change the project name in the workflow before setting credentials. Bind D1 as DB in the target Pages project. Back up the database before schema changes. The workflow never writes tokens to the bundle.

See [changes](CHANGELOG.md), [roadmap](ROADMAP.md), [contributing](CONTRIBUTING.md) and [security](SECURITY.md).
