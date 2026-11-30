#!/usr/bin/env bash
set -euo pipefail

stage=/home/ubuntu/kozim-admin-web-fix-20261130
web=/var/www/okulist-web
expected=e881045f32b1267be972b20cdce1f35e314b6cd69053f82521311e3fe05402bd

test "$(sha256sum "$web/index.html" | cut -d' ' -f1)" = "$expected"
test "$(sha256sum "$web/qanday-ishlaydi/index.html" | cut -d' ' -f1)" = "$expected"
test -s "$stage/web/dist/assets/index-mGTiYNKq.js"
test -s "$stage/web/dist/index.html"
test -s "$stage/web/dist/qanday-ishlaydi/index.html"
grep -q 'index-mGTiYNKq.js' "$stage/web/dist/index.html"

sudo cp -p "$web/index.html" "$stage/index.before.html"
sudo cp -p "$web/qanday-ishlaydi/index.html" "$stage/how.before.html"
rollback() {
  sudo cp -p "$stage/index.before.html" "$web/index.html"
  sudo cp -p "$stage/how.before.html" "$web/qanday-ishlaydi/index.html"
}
trap rollback ERR
sudo install -m 0644 "$stage/web/dist/assets/index-mGTiYNKq.js" "$web/assets/index-mGTiYNKq.js"
sudo install -m 0644 "$stage/web/dist/qanday-ishlaydi/index.html" "$web/qanday-ishlaydi/index.html.new"
sudo mv "$web/qanday-ishlaydi/index.html.new" "$web/qanday-ishlaydi/index.html"
sudo install -m 0644 "$stage/web/dist/index.html" "$web/index.html.new"
sudo mv "$web/index.html.new" "$web/index.html"
test "$(sha256sum "$web/index.html" | cut -d' ' -f1)" = "$(sha256sum "$stage/web/dist/index.html" | cut -d' ' -f1)"
curl --fail --silent --max-time 12 https://okulist.ursu.uz/api/health >/dev/null
trap - ERR
echo 'Admin web chart fix deployed'
