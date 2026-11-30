#!/usr/bin/env bash
set -euo pipefail
root=/var/www/okulist-web
stage=/home/ubuntu/kozim-audit-release-20261130
backup=/home/ubuntu/kozim-audit-backup-20261130.tar.gz
expected=fda90154e949a6ac1e5c180e51c0ec6f0b5d84715abff45fcefe7c95dcec7232

test "$(sha256sum "$root/index.html" | cut -d' ' -f1)" = "$expected"
test "$(sha256sum "$root/qanday-ishlaydi/index.html" | cut -d' ' -f1)" = "$expected"
test -s "$stage/index.html"
test -s "$stage/qanday-ishlaydi/index.html"
test -s "$stage/assets/index-BAZknVDd.css"
test -s "$stage/assets/index-C0S1FaN3.js"
grep -q 'index-C0S1FaN3.js' "$stage/index.html"
for name in 01_bosh_jarayon 02_saytda_testlar 03_qurilmada_qr_bot 04_natijadan_keyin 05_shifokor_uchun; do
  test -s "$stage/how-design/$name.webp"
done

sudo tar -C /var/www -czf "$backup" okulist-web
rollback() { echo 'Restoring backup' >&2; sudo tar -C /var/www -xzf "$backup"; }
trap rollback ERR

for name in 01_bosh_jarayon 02_saytda_testlar 03_qurilmada_qr_bot 04_natijadan_keyin 05_shifokor_uchun; do
  sudo install -m 0644 "$stage/how-design/$name.webp" "$root/how-design/$name.webp"
done
sudo install -m 0644 "$stage/assets/index-BAZknVDd.css" "$root/assets/index-BAZknVDd.css"
sudo install -m 0644 "$stage/assets/index-C0S1FaN3.js" "$root/assets/index-C0S1FaN3.js"
sudo install -m 0644 "$stage/qanday-ishlaydi/index.html" "$root/qanday-ishlaydi/index.html.new"
sudo mv "$root/qanday-ishlaydi/index.html.new" "$root/qanday-ishlaydi/index.html"
sudo install -m 0644 "$stage/index.html" "$root/index.html.new"
sudo mv "$root/index.html.new" "$root/index.html"

test "$(sha256sum "$root/index.html" | cut -d' ' -f1)" = "$(sha256sum "$stage/index.html" | cut -d' ' -f1)"
trap - ERR
echo 'Landing audit release deployed'
