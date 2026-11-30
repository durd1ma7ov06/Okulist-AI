#!/usr/bin/env bash
set -euo pipefail

root=/var/www/okulist-web
stage=/home/ubuntu/kozim-demo-release-20261130-02
expected=995341bfc6ed79744ad98af43bfd007d14aee1654ab5a067c317405c3e64f94b

test "$(sha256sum "$root/index.html" | cut -d' ' -f1)" = "$expected"
test "$(sha256sum "$root/qanday-ishlaydi/index.html" | cut -d' ' -f1)" = "$expected"
test -s "$stage/index.html"
test -s "$stage/qanday-ishlaydi/index.html"
test -s "$stage/assets/index-BKtDnrYr.css"
test -s "$stage/assets/index-C_vNg6Jl.js"
grep -q 'index-C_vNg6Jl.js' "$stage/index.html"
cmp "$stage/index.html" "$stage/qanday-ishlaydi/index.html"

sudo cp "$root/index.html" "$stage/index.before"
sudo cp "$root/qanday-ishlaydi/index.html" "$stage/qanday-ishlaydi/index.before"
rollback() {
  sudo cp "$stage/index.before" "$root/index.html"
  sudo cp "$stage/qanday-ishlaydi/index.before" "$root/qanday-ishlaydi/index.html"
}
trap rollback ERR

sudo install -m 0644 "$stage/assets/index-BKtDnrYr.css" "$root/assets/index-BKtDnrYr.css"
sudo install -m 0644 "$stage/assets/index-C_vNg6Jl.js" "$root/assets/index-C_vNg6Jl.js"
sudo install -m 0644 "$stage/qanday-ishlaydi/index.html" "$root/qanday-ishlaydi/index.html.new"
sudo mv "$root/qanday-ishlaydi/index.html.new" "$root/qanday-ishlaydi/index.html"
sudo install -m 0644 "$stage/index.html" "$root/index.html.new"
sudo mv "$root/index.html.new" "$root/index.html"

cmp "$root/index.html" "$stage/index.html"
cmp "$root/qanday-ishlaydi/index.html" "$stage/qanday-ishlaydi/index.html"
trap - ERR
echo 'Demo release deployed'
