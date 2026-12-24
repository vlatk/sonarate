#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
node scripts/build.mjs
(open_url=http://127.0.0.1:4188; for i in {1..20}; do if curl --silent --fail "$open_url/api/me" >/dev/null; then open "$open_url"; break; fi; sleep .4; done) &
exec node server/local.mjs
