#!/bin/bash
# One-time setup. Run it in your own Terminal: it asks for secrets, and they go straight to Cloudflare.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci

echo "1 of 3: sign in to Cloudflare (a browser window opens)"
npx wrangler whoami 2>/dev/null | grep -q "You are logged in" || npx wrangler login
npx wrangler deploy

echo
echo "2 of 3: choose your master password, at least 14 characters. Nothing shows as you type."
while true; do
  read -rsp "Master password: " password; echo
  read -rsp "Type it again: " again; echo
  [ "$password" = "$again" ] || { echo "Those didn't match."; continue; }
  [ "${#password}" -ge 14 ] || { echo "Use at least 14 characters. Four random words works well."; continue; }
  break
done
printf '%s' "$password" | npx wrangler secret put MASTER_PASSWORD
unset password again

echo
echo "3 of 3: paste the GitHub key for amevorv/date-planner-data. Nothing shows as you paste."
read -rsp "GitHub key: " token; echo
status=$(printf 'header = "Authorization: Bearer %s"\n' "$token" | curl -s -o /dev/null -w '%{http_code}' -K - https://api.github.com/repos/amevorv/date-planner-data)
[ "$status" = 200 ] || { echo "GitHub said $status, so that key can't open the data repo. Check it and run this again."; exit 1; }
printf '%s' "$token" | npx wrangler secret put GITHUB_TOKEN
unset token

echo
echo "Done. Tell Claude it's finished."
