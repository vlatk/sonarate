# Contributing

Use Node.js 24 and a local test database. Run `node scripts/build.mjs`, `node scripts/pages.mjs` and `npm test`. Launch with `npm start`. Edit source files under src, server, scripts and public. Include the generated schema.sql when changing the schema. Update the Pages migration marker for schema changes.

Keep Russian and English UI strings aligned. Use seconds for positions and integer scores from 0 to 10. Preserve gaps and explicitly confirm publication. Use original fixtures and mocked providers in tests. Avoid sending real media, credentials, personal information or database snapshots with a pull request.

Describe the user impact, tests and any migration in the pull request. Contributions follow AGPL-3.0-only.
